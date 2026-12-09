# Current work status

**Authority:** [PLAN.md](../PLAN.md)  
**Single coordination queue:** [Issue #148](https://github.com/AEG-1/veyra-model/issues/148)  
**Snapshot verified:** 2026-12-09 against protected `main` at `641c6ef87f07e41109695f63c87dc7d2eccdcf30`  
**State:** active parallel engineering. The complete userscript product, WPR/decision-quality qualification and safe live action lifecycle are not complete. Production submission and activation remain locked.

## Active work and blockers

### Current-client evidence — [#152](https://github.com/AEG-1/veyra-model/issues/152)

The last credentialed same-origin sign-in attempt, [run #48402495220](https://github.com/AEG-1/veyra-model/actions/runs/48402495220), stopped at `sign_in_http_403` before a validated form was available. No sign-in POST or credential read occurred. [PR #464](https://github.com/AEG-1/veyra-model/pull/464) moved the credentialed capture job to manual dispatch on reviewed `main`, with required default-false `route_authorization_updated=true`; ordinary push/PR events perform credential-free safety checks only. Post-merge [run #48403961986](https://github.com/AEG-1/veyra-model/actions/runs/48403961986) passed safety and correctly skipped credentialed capture. This is workflow-safety evidence, not new client evidence.

Do not retry the unchanged route, guess alternate paths/headers/payloads, bypass the 403 or probe gameplay mutations. The available GitHub connector has no workflow-dispatch action; no manual capture was initiated. The #329 manual GET-only receipt remains supplemental shape evidence, not authenticated capture or POST/server acceptance evidence.

### Historical evidence and mechanics — [#252](https://github.com/AEG-1/veyra-model/issues/252)

The existing pinned Parquet artifact [16062205690](https://github.com/AEG-1/veyra-model/actions/runs/47816824681) is reused without reconversion. The protected-main run from the turn-progression integration, [#48427536476](https://github.com/AEG-1/veyra-model/actions/runs/48427536476), is **in progress** on head `a0928ea490bfa46159a4239ce3b98cbb313c21db`: the single artifact download, raw effect-object signature census and match/log analysis have passed; WPR readiness is running. Its sanitized test job passed. One aggregate artifact is already published ([#16344779322](https://github.com/AEG-1/veyra-model/actions/runs/48427536476/artifacts/16344779322)); no remaining corpus receipts or final run conclusion are yet claimed.

[PR #476](https://github.com/AEG-1/veyra-model/pull/476) then added the counter/splash same-object census to the same one-download workflow and merged as `641c6ef87f07e41109695f63c87dc7d2eccdcf30`. Its new protected-main run [#48428216233](https://github.com/AEG-1/veyra-model/actions/runs/48428216233) is queued behind #48427536476 by the workflow's non-cancelling concurrency group. It will reuse the same pinned artifact and publish the five-field formula presence/value-state receipt; no second download or conversion is introduced. **No real-data counter/splash co-occurrence totals are claimed until that run completes.**

Completed structural evidence remains bounded:
- Corrected turns/raw same-match group coverage v2, from [#48397025128](https://github.com/AEG-1/veyra-model/actions/runs/48397025128), is documented by [artifact #16331237600](https://github.com/AEG-1/veyra-model/actions/runs/48397025128/artifacts/16331237600): 12,028 shared exact-typed `d.matchId` groups, 18,172 raw-only groups and zero turns-only groups. Shared groups are 14 player-context-only and 12,014 spectator-context-only. The 56 player / 42,240 spectator raw viewer flags use the accepted same-row `d.state.viewer.is_spectator` path. These are group co-occurrences, not row-to-row identity or turns perspective; the earlier v1 viewer breakout remains quarantined.
- Historical WPR readiness [artifact #16333192262](https://github.com/AEG-1/veyra-model/actions/runs/48397025128/artifacts/16333192262) remains `not_fit_shared_root_ancestry_unverified`: prediction time/horizon and summary-to-raw winner mapping are not established; no shared-root key is validated; the actor-component grouping has six components with the largest containing 99.9249% of eligible matches. The historical cohort remains excluded from WPR fitting and qualification.
- Raw snapshot/log matching remains candidate linkage only: 442,178 unique embedded `new_logs[].id` rows matched by exact typed same-`matchId` plus `logs.d.logId`, 13,055 had no candidate and zero were ambiguous. It does not establish event identity, cursor semantics, chronology or actor ownership.
- [PR #459](https://github.com/AEG-1/veyra-model/pull/459) reconciled effect-object member names/types only. [PR #461](https://github.com/AEG-1/veyra-model/pull/461) documented the corrected turns/raw v2 receipt. [PR #473](https://github.com/AEG-1/veyra-model/pull/473) delivered the aggregate turn/actor-state source-row progression analyzer; its metric is adjacent stored rows within a match group in Parquet iterator order, not chronology. [PR #475](https://github.com/AEG-1/veyra-model/pull/475) delivered the five-field counter/splash co-occurrence analyzer and six synthetic tests; [#476](https://github.com/AEG-1/veyra-model/pull/476) wired it into the existing pinned-data workflow. Those real-data runs are still pending as stated above.

### Stage D WPR and decision quality — [#392](https://github.com/AEG-1/veyra-model/issues/392)

The R557 v2 source is integrated: 48 distinct pinned source roots, 12 per training/model-selection/calibration/final-test split, shared by identity across all six population/mode cells. The immutable R557 v1 32-root API remains the default; v2 is explicitly versioned. Root capacity is not match evidence, per-cell sample sufficiency, model quality or qualification.

[PR #470](https://github.com/AEG-1/veyra-model/pull/470) integrated side-relative public-state WPR features and repaired R369/R273 provider continuity. The registered provider is resolved through R273's exact allow-listed export/version/config/file identity and the same export is used at training and held-out evaluation; generic research callbacks remain un-attested and validated. Exact-head Engine [#48426354301](https://github.com/AEG-1/veyra-model/actions/runs/48426354301) passed applicable integrity/build/smoke/equivalence/release-fail-closed checks; the retained R508 syntax/legacy lane was skipped by path scope, not passed. No simulator matches, rollouts, WPR fit/calibration or final-test read were performed.

The preregistration remains `DRAFT_NOT_PREREGISTERED`. Before any confirmation run, Stage D still needs frozen action-selection references and margins, integrated win/draw/loss baselines and practical improvement/non-inferiority margins, per-cell WPR scope/thresholds, split roles and evaluation procedure. Keep action-selection quality, WPR predictive quality, Strategic Move Elo and integrated match outcomes separate. Do not inspect final-test outcomes or run matches/fit/calibration ahead of an approved protocol.

### Browser product and release

[PR #414](https://github.com/AEG-1/veyra-model/pull/414) provides shadow-session teardown safety; [PR #437](https://github.com/AEG-1/veyra-model/pull/437) provides strict terminal-outcome rejection and an independent elimination-only final-roster utility check; [PR #472](https://github.com/AEG-1/veyra-model/pull/472) registers synthetic terminal-boundary tests; [PR #474](https://github.com/AEG-1/veyra-model/pull/474) documents the bounded R173 terminal runner. [PR #471](https://github.com/AEG-1/veyra-model/pull/471) protects the R244 parent map-key/native-slot boundary. These do not establish live-client/server behavior or production action authorization.

Stage E remains unfinished: installable target-page userscript, full real-client adapter mapping, explicit-start autonomous loop, fresh-state/own-turn/account/server-permission enforcement, request idempotency and ambiguous-outcome reconciliation, diagnostics, responsive isolation and supported-mode end-to-end validation are still required. Keep the release lock, kill switch and rollback controls intact.

## Recently integrated work

- [#459](https://github.com/AEG-1/veyra-model/pull/459), [#460](https://github.com/AEG-1/veyra-model/pull/460), [#461](https://github.com/AEG-1/veyra-model/pull/461): effect field-shape reconciliation, historical WPR exclusion and corrected turns/raw group receipt documentation.
- [#468](https://github.com/AEG-1/veyra-model/pull/468), [#470](https://github.com/AEG-1/veyra-model/pull/470): R557 v2 root provenance and R369/R273 public-state WPR provider integration.
- [#471](https://github.com/AEG-1/veyra-model/pull/471), [#472](https://github.com/AEG-1/veyra-model/pull/472), [#473](https://github.com/AEG-1/veyra-model/pull/473), [#474](https://github.com/AEG-1/veyra-model/pull/474): roster map-key regression, terminal contract tests, turn source-row progression census and bounded terminal-runner documentation.
- [#475](https://github.com/AEG-1/veyra-model/pull/475), [#476](https://github.com/AEG-1/veyra-model/pull/476): counter/splash formula co-occurrence analyzer and its protected-main one-download workflow step.

## Invariants

A skipped job is not a pass; a PR synthetic test is not a full-corpus result. Structural co-occurrence is not semantic parity, source chronology, actor identity or permission. Historical cohort exclusion remains in force. Preserve own-account/own-turn checks, server-side permissions, request idempotency, ambiguous-outcome reconciliation, kill switch, rollback and release lock. No PR merge, test, receipt or simulator-root count implies final-test authorization, qualification, pilot, production submission or activation. Product completion is measured only against applicable [PLAN.md §10 acceptance items](../PLAN.md).
