# Current work status

**Authority:** [PLAN.md](../PLAN.md)  
**Single live dispatch:** [Issue #492](https://github.com/AEG-1/veyra-model/issues/492)  
**Snapshot verified:** 2026-12-10 against protected `main` at `5399e1b6e98a525e3a29fe6b28d8f65780cfc99f`  
**Product state:** in progress. Production submission and activation remain locked.

## Current delivery focus

- **Repository structure:** [#484](https://github.com/AEG-1/veyra-model/issues/484) is the cleanup parent. The tracked tree contains 285 files. The older manual cleanup review is stale and must be refreshed. Source taxonomy is [#485](https://github.com/AEG-1/veyra-model/issues/485); build/CI/test organization is [#486](https://github.com/AEG-1/veyra-model/issues/486). No mass rename or deletion is approved without a complete consumer review.
- **Stage D model:** [#487](https://github.com/AEG-1/veyra-model/issues/487) owns training-root R557 v2 → R273 self-play → R369 initial action/WPR fits. [#488](https://github.com/AEG-1/veyra-model/issues/488) owns the staged protocol; [#489](https://github.com/AEG-1/veyra-model/issues/489) owns complete legal-action/mechanics implementation; [#494](https://github.com/AEG-1/veyra-model/issues/494) is the one-shot model-selection stage; [#495](https://github.com/AEG-1/veyra-model/issues/495) is cross-fitted WPR calibration; [#496](https://github.com/AEG-1/veyra-model/issues/496) is the future one-shot untouched confirmation and remains blocked until every protocol/review gate passes. No Stage D simulator matches, model fit or calibration have yet been run on the R557 v2 development roots. The historical PvP cohort remains excluded as `not_fit_shared_root_ancestry_unverified`. Final-test roots remain untouched.
- **Current client:** The Plan 07 §10 item 1 page/script/state-shape source requirement is accepted through the owner-approved, logged-in GET-only DevTools receipt versioned at [`docs/evidence/current-client/manual-devtools-2026-12-08.json`](../docs/evidence/current-client/manual-devtools-2026-12-08.json), SHA-256 `5092060c26ed362aba617894bd3528b1aba3aebcd83c28d5b6b5e3b547b5fc0a`. [#490](https://github.com/AEG-1/veyra-model/issues/490) is closed as accepted via [PR #503](https://github.com/AEG-1/veyra-model/pull/503). Credentialed live capture, Cloudflare route diagnostics and duplicate capture safety workflow are retired; the sole remaining workflow is credential-free offline contract testing. Action POST/CSRF/server-acceptance, post-action transition, party-leader and unallowlisted skill semantics remain unknown and fail closed.
- **Stage E browser product:** [#491](https://github.com/AEG-1/veyra-model/issues/491) carries the installable userscript and safe own-turn runtime. [PR #482](https://github.com/AEG-1/veyra-model/pull/482) adds Stop-generation invalidation; exact-head Engine run [#48450996603](https://github.com/AEG-1/veyra-model/actions/runs/48450996603) passed applicable checks. Independent review by WerewuIf remains pending.

## Open PR disposition

- [PR #503](https://github.com/AEG-1/veyra-model/pull/503): merged owner-approved current-client GET-only alternative and retirement of credentialed live capture. Exact-head offline capture-contract run [#48469572177](https://github.com/AEG-1/veyra-model/actions/runs/48469572177) passed; Engine run [#48469572139](https://github.com/AEG-1/veyra-model/actions/runs/48469572139) passed preflight, modular integrity/build/smoke/equivalence and release-fail-closed. The retained syntax/legacy lane was skipped by path scope, not passed.
- [#482](https://github.com/AEG-1/veyra-model/pull/482): substantive Stop lifecycle fix; awaiting independent review.
- [#480](https://github.com/AEG-1/veyra-model/pull/480): synthetic planning sensitivity only; Tech Lead requested changes. Parked, not Stage D model progress.
- [#483](https://github.com/AEG-1/veyra-model/pull/483): final-test outcome reporting consumer with synthetic tests only; Tech Lead requested changes. Parked until actual run outputs and approved protocol exist.

## Separate legacy release gate

Issue [#148](https://github.com/AEG-1/veyra-model/issues/148) remains open only as the WP-A historical dataset public-release acceptance gate, because the guarded publisher workflow validates that exact issue ID. It is not a dispatch queue, contains no acceptance token, and does not authorize public release.

## Non-negotiable boundaries

Skipped checks are not passes. Structural observations are not mechanics semantics, chronology, actor identity or permission. Development-root model fitting is not qualification. No final-test access before the confirmation lock. Preserve own-account/own-turn, team server-permission, idempotency, ambiguous-outcome reconciliation, kill switch, rollback and fail-closed release behavior. Owner authorization is required for production activation.
