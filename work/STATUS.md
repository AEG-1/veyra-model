# Current work status

**Authority:** [PLAN.md](../PLAN.md)  
**Single live dispatch:** [Issue #492](https://github.com/AEG-1/veyra-model/issues/492)  
**Snapshot verified:** 2026-12-10 against protected `main` at `649e5ec555d4484dc751b5a8c83053e399488e5e`  
**Product state:** in progress. Production submission and activation remain locked.

## Current delivery focus

- **Repository structure:** [#484](https://github.com/AEG-1/veyra-model/issues/484) is the cleanup parent. The tracked tree contains 285 files. The older manual cleanup review is stale and must be refreshed. Source taxonomy is [#485](https://github.com/AEG-1/veyra-model/issues/485); build/CI/test organization is [#486](https://github.com/AEG-1/veyra-model/issues/486). No mass rename or deletion is approved without a complete consumer review.
- **Stage D model:** [#487](https://github.com/AEG-1/veyra-model/issues/487) owns training-root R557 v2 → R273 self-play → R369 initial action/WPR fits. [#488](https://github.com/AEG-1/veyra-model/issues/488) owns the staged protocol; [#489](https://github.com/AEG-1/veyra-model/issues/489) owns complete legal-action/mechanics implementation; [#494](https://github.com/AEG-1/veyra-model/issues/494) is the one-shot model-selection stage; [#495](https://github.com/AEG-1/veyra-model/issues/495) is cross-fitted WPR calibration; [#496](https://github.com/AEG-1/veyra-model/issues/496) is the future one-shot untouched confirmation and remains blocked until every protocol/review gate passes. No Stage D simulator matches, model fit or calibration have yet been run on the R557 v2 development roots. The historical PvP cohort remains excluded as `not_fit_shared_root_ancestry_unverified`. Final-test roots remain untouched.
- **Current client:** [#490](https://github.com/AEG-1/veyra-model/issues/490) carries the approved capture path. The last credentialed attempt stopped at `sign_in_http_403` before a usable form; no credential read or sign-in POST occurred. Do not retry unchanged conditions or probe alternate routes.
- **Stage E browser product:** [#491](https://github.com/AEG-1/veyra-model/issues/491) carries the installable userscript and safe own-turn runtime. [PR #482](https://github.com/AEG-1/veyra-model/pull/482) adds Stop-generation invalidation; exact-head Engine run [#48450996603](https://github.com/AEG-1/veyra-model/actions/runs/48450996603) passed applicable checks. Independent review by WerewuIf remains pending.

## Open PR disposition

- [#482](https://github.com/AEG-1/veyra-model/pull/482): substantive Stop lifecycle fix; awaiting independent review.
- [#480](https://github.com/AEG-1/veyra-model/pull/480): synthetic planning sensitivity only; Tech Lead requested changes. Parked, not Stage D model progress.
- [#483](https://github.com/AEG-1/veyra-model/pull/483): final-test outcome reporting consumer with synthetic tests only; Tech Lead requested changes. Parked until actual run outputs and approved protocol exist.

## Separate legacy release gate

Issue [#148](https://github.com/AEG-1/veyra-model/issues/148) remains open only as the WP-A historical dataset public-release acceptance gate, because the guarded publisher workflow validates that exact issue ID. It is not a dispatch queue, contains no acceptance token, and does not authorize public release.

## Non-negotiable boundaries

Skipped checks are not passes. Structural observations are not mechanics semantics, chronology, actor identity or permission. Development-root model fitting is not qualification. No final-test access before the confirmation lock. Preserve own-account/own-turn, team server-permission, idempotency, ambiguous-outcome reconciliation, kill switch, rollback and fail-closed release behavior. Owner authorization is required for production activation.
