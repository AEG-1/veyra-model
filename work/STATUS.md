# Current work status

**Authority:** [PLAN.md](../PLAN.md)  
**Single coordination queue:** [Issue #148](https://github.com/AEG-1/veyra-model/issues/148)  
**Snapshot verified:** 2026-12-08 against protected main at 43baaa85f56e7b7d7dca57efd14ed2b17397b30c  
**State:** active parallel engineering; production submission and activation remain locked.

## Active work

- **Current-client capture — [#152](https://github.com/AEG-1/veyra-model/issues/152), dusk-wolf.** The approved same-origin sign-in GET returns HTTP 403 before a form exists or credentials are read. No unchanged retry, alternate-route workaround or gameplay mutation probe. The GET-only receipt in #329 is supplemental shape evidence, not authenticated capture or POST semantics. This blocks only current-client evidence.

- **Mechanics/evidence — [#252](https://github.com/AEG-1/veyra-model/issues/252), replithater.** Accepted evidence slices #378, #388, #389, #393 and #394 are integrated. Latest pinned-corpus run [#48149396604](https://github.com/AEG-1/veyra-model/actions/runs/48149396604) succeeded on merged main and produced aggregate-only receipts, including raw roster-member artifact [16209398964](https://github.com/AEG-1/veyra-model/actions/runs/48149396604). Next is reconciliation into the existing #374 path index/canonical contract, ranking supported mechanic/action-family candidates, then one evidence → contract → implementation/fail-closed → behavioral-test vertical slice. Do not open further adjacent path-only PRs.

- **Stage D simulator pilot — [#392](https://github.com/AEG-1/veyra-model/issues/392), dusk-wolf; cross-review by replithater.**
  - [#396](https://github.com/AEG-1/veyra-model/pull/396) action-policy metrics: exact head e6036ba03c9d74a28850c504823f8123e26ee440; run [#48149867244](https://github.com/AEG-1/veyra-model/actions/runs/48149867244) passed applicable integrity/build/smoke/release checks. Independent review by replithater is outstanding.
  - [#397](https://github.com/AEG-1/veyra-model/pull/397) R419 cross-population root/split validator: WerewuIf, exact head 03d337397e7d5313a38fde6f23c82fbd16bf5c4c. Run [#48151825801](https://github.com/AEG-1/veyra-model/actions/runs/48151825801) failed source integrity (expected 73,762 bytes; actual 88,745); builds and tests were skipped. Changes requested: refresh the registered source identity, implement the missing row simulator-version check asserted by the new test, and accurately distinguish manifest validation from an actual simulator-produced root/seed provenance receipt. Do not merge or use this increment as WPR provenance until exact-head tests pass and the source producer is bound.
  - Dusk-wolf has separately claimed the named R376/R377 baseline-selection slice on the existing R273/R390 action-oracle/pipeline. Keep its declared paths disjoint; coordinate any shared package, smoke registration or source-registry edits first.
  - Reuse R419 WPR calibration/population machinery. Decision-policy, WPR and integrated-outcome axes remain separate. Historical #272 data remains excluded.

- **Cross-context operating protocol — [#395](https://github.com/AEG-1/veyra-model/pull/395), Tech Lead.** The branch version of AGENTS.md removes the contradictory queue-replacement sentence and adds bounded recovery, tool capability verification and path ownership rules. Exact docs-only validation [#48147639861](https://github.com/AEG-1/veyra-model/actions/runs/48147639861) passed, with independent approvals from WerewuIf and dusk-wolf on head 6e17022dd2db11f6cf8c62251a53c3d31302af4c. This PR remains open after synchronization with current main; this status snapshot now reflects the #394 merge, and exact-head Engine validation #48158558691 passed. Fresh independent review is requested.

## Completed evidence and invariants

- [#394](https://github.com/AEG-1/veyra-model/pull/394) merged as 43baaa85f56e7b7d7dca57efd14ed2b17397b30c. The analyzer's protected-main push trigger ran once on that exact commit: [#48149396604](https://github.com/AEG-1/veyra-model/actions/runs/48149396604) completed successfully, producing match/log, WPR readiness, raw/misc, formula-path, raw roster-member and turns/roster receipts from the existing one-download job. No second Parquet read or conversion.
- [#393](https://github.com/AEG-1/veyra-model/pull/393) merged as e961f2752814f4c7001c53c1a16e214b63fc75be; exact Engine validation #48146667100 passed. #389 effects-member/R244 shape and #388 formula-path evidence are merged, as is #378 turns/roster cross-tab; #383 integrated skill descriptor traceability.
- [#272](https://github.com/AEG-1/veyra-model/issues/272) is closed as a completed readiness audit, not model qualification. Its historical WPR cohort remains not_fit_shared_root_ancestry_unverified; do not fit or qualify from it.
- The product remains in progress. CI, synthetic tests and simulator outputs do not establish current-client behavior, server acceptance, observed-game quality or production readiness.

## Workflows and repository governance

- The pinned analyzer runs focused tests on relevant PR paths and a full corpus scan on protected-main pushes that modify analyzer implementation scripts, or by explicit workflow_dispatch. Docs/test-only changes do not retrigger the large scan.
- The current GitHub connector exposes workflow-run/job inspection and reruns, but no workflow-dispatch operation. Recheck tool availability in each context; never treat rerun as dispatch or claim a manual run without a verified run ID.
- Active main ruleset 28909127 requires PRs and the Repository preflight plus R508 modular integrity, builds and smoke tests checks; it blocks deletion and non-fast-forward updates and has no bypass actors. It currently requires **zero approvals**, does not require review-thread resolution and does not require strict/latest-head status checks. Stale reviews are dismissed. Before release-critical integration, the owner should require one independent approval, resolved review threads and strict checks on the latest head. The connector can read but not modify rulesets.
- Preserve the locked Plan's own-account/own-turn checks, server permission requirements, idempotency, kill switch, rollback and release lock. No production submission, permission expansion or activation is authorized.

This file is only a compact snapshot. Verify live owners, PR heads, checks, reviews and artifacts in #148 and their canonical threads before acting.