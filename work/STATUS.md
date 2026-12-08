# Current work status

**Authority:** [PLAN.md](../PLAN.md)  
**Single coordination queue:** [Issue #148](https://github.com/AEG-1/veyra-model/issues/148)  
**Snapshot verified:** 2026-12-08 against protected main at `be474df0f8a449cc3fe69987de4d110da6c58806`  
**State:** active parallel engineering; production submission and activation remain locked.

## Active work

- **Current-client evidence — [#152](https://github.com/AEG-1/veyra-model/issues/152), primary dusk-wolf.** The last reviewed-main same-origin sign-in GET returned HTTP 403 with no form controls; credentials were not read and no sign-in POST was attempted. Do not repeat the unchanged request, try alternate routes or probe gameplay mutations. The owner-supplied GET-only receipt in [#329](https://github.com/AEG-1/veyra-model/issues/329) is documented by merged [PR #405](https://github.com/AEG-1/veyra-model/pull/405) as supplemental shape evidence only, not authenticated capture or release-equivalent evidence. This blocks only claims that require the missing current-client capture.

- **Mechanics and behavior — [#252](https://github.com/AEG-1/veyra-model/issues/252), primary replithater.** Accepted raw turn/state/roster and mechanics crosswalks are integrated, including [PR #403](https://github.com/AEG-1/veyra-model/pull/403). The explicit unknown-versus-absent advanced-resource guard is integrated by [PR #402](https://github.com/AEG-1/veyra-model/pull/402), exact-head run [#48182060383](https://github.com/AEG-1/veyra-model/actions/runs/48182060383) passing applicable modular integrity/build/generated-output/smoke/equivalence/release checks; the retained legacy suite was skipped by path scope. Current behavior work:
  - [PR #404](https://github.com/AEG-1/veyra-model/pull/404) logged-damage complete-input guard merged to protected main as `be474df0f8a449cc3fe69987de4d110da6c58806`. Exact Engine run [#48182777893](https://github.com/AEG-1/veyra-model/actions/runs/48182777893) passed preflight, source/data integrity, deterministic builds, generated-output integrity/syntax, full applicable module smoke/equivalence and release fail-closed. The retained R508 suite was skipped by path scope. Independent review approved this exact head.
  - [PR #406](https://github.com/AEG-1/veyra-model/pull/406) Mana Shield finite-input guard: current head `76adb1e3e3b346a39550db74b8fb4795de499cb2`, draft, 9 commits ahead / 0 behind current main. The child is reconciled onto merged #404/current main. Exact-head Engine run [#48183274408](https://github.com/AEG-1/veyra-model/actions/runs/48183274408) passed source integrity and deterministic builds but failed generated-output checksum verification; module smoke/equivalence and release-fail-closed were skipped. WerewuIf supplied the three emitted output digests to the owner; rerun exact-head validation after the digest-only correction before treating the child as validated.
  - The parallel older advanced-resource duplicate [#407](https://github.com/AEG-1/veyra-model/pull/407) was closed as superseded by merged #402; its branch/history is preserved.
  
  Continue with one evidence-backed formula/skill behavior family at a time. The historical mechanics census and 448 historical viewer skill descriptors remain incomplete; path-presence is not formula semantics, value parity or legality. Do not open more adjacent path-only PRs.

- **Stage D decision quality and WPR — [#392](https://github.com/AEG-1/veyra-model/issues/392), primary dusk-wolf.**
  - Action-policy metrics [#396](https://github.com/AEG-1/veyra-model/pull/396) merged; its exact applicable Engine checks passed.
  - R419 cross-population root/split validation [#397](https://github.com/AEG-1/veyra-model/pull/397) merged as `fe3539bdf33fa7d8c18ae088f29df5f792f6245e`; exact-head run [#48178988434](https://github.com/AEG-1/veyra-model/actions/runs/48178988434) passed applicable modular validation. R376/R377 named baselines [#401](https://github.com/AEG-1/veyra-model/pull/401) merged with native action IDs and exact-head run [#48178481269](https://github.com/AEG-1/veyra-model/actions/runs/48178481269) passing applicable checks.
  - **Still outstanding:** an actual simulator initial-root/seed producer that emits an immutable provenance receipt at root creation and binds the same manifest digest into both 1v1/5v5 cells and run receipts. The existing self-play pipeline consumes caller-supplied initial states/seeds/cluster labels; R419 validates a caller-supplied manifest only. It is not source provenance, a simulator pilot result or WPR qualification. Do not re-label synthetic root fixtures as producer evidence. The missing maintained root producer is the exact Stage D dependency; independent work continues.

## Completed evidence and invariants

- [PR #399](https://github.com/AEG-1/veyra-model/pull/399) R423 target-domain completeness and Revive skill-local quarantine merged as `5b05c9d478d9e970bacb5b78e6a6444317947920`; exact-head Engine run [#48175588048](https://github.com/AEG-1/veyra-model/actions/runs/48175588048) passed applicable modular checks.
- [PR #400](https://github.com/AEG-1/veyra-model/pull/400) Heal event-envelope/whole-set quarantine merged as `3a6f0c42c7e3d90c3c8f6b6476a6736e1d072ce1`; exact-head run [#48173843628](https://github.com/AEG-1/veyra-model/actions/runs/48173843628) passed applicable checks.
- Mechanics crosswalk integration [#403](https://github.com/AEG-1/veyra-model/pull/403) merged as `9d01032f9c437c6fcc931219621543b7dd7c17c3`; exact-head Engine and read-only lineage/privacy checks passed on the reviewed head.
- Owner-supplied manual GET-only receipt documentation [#405](https://github.com/AEG-1/veyra-model/pull/405) merged as `7f9b3b47c60fd004c29518eb2f9dd8fbfb434abd`. It does not satisfy authenticated capture or release acceptance.
- The historical WPR cohort remains unfit where shared-root ancestry is unverified. No #272 fit/qualification, live-server legality, production submission or activation is inferred from CI or synthetic tests.

## Workflow and integration notes

- Use #148 for live ownership and handoffs; use canonical issues/PRs for technical detail. This file is a compact milestone snapshot, not another task queue.
- On current exact-head validation, report skipped jobs explicitly. The R508 retained legacy suite has often been skipped by path scope; it is not counted as passing.
- The connected GitHub integration supports repository writes, PR/review operations and workflow inspection/reruns, but currently exposes no workflow-dispatch operation. This is a tool-capability limit, not a repository permission denial; do not claim a capture or manual workflow was dispatched without a returned run.
- Preserve the locked Plan's own-account/own-turn and server-permission checks, idempotency, kill switch, rollback and release lock. No production submission, permission expansion or activation is authorized.

This snapshot must be checked against the live PRs, owners, comments and Actions in #148 before acting. The product remains in progress until every applicable Plan §10 acceptance item is satisfied.