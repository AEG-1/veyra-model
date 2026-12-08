# Current work status

**Authority:** [PLAN.md](../PLAN.md)  
**Team dispatch:** [Issue #148](https://github.com/AEG-1/veyra-model/issues/148)  
**Snapshot:** verified against protected `main` and active GitHub work on 2026-12-08  
**State:** project in progress; production submission and activation remain locked.

## Current milestone

- **R244 effect-member diagnostic follow-up — merged:** [PR #389](https://github.com/AEG-1/veyra-model/pull/389), exact head `abad8765e8a304f228bfbeb17da63ccac0717b36`, exact-head Engine run [#48144155846](https://github.com/AEG-1/veyra-model/actions/runs/48144155846) passed. Historical extra effect member remains redacted/unmapped; diagnostic metadata is not forwarded to native Engine input.
- **Skill descriptor contract integration — merged:** [PR #383](https://github.com/AEG-1/veyra-model/pull/383), independent review approved by dusk-wolf and exact-head Engine run [#48144470957](https://github.com/AEG-1/veyra-model/actions/runs/48144470957) passed.
- **Analysis workflow efficiency — merged:** [PR #391](https://github.com/AEG-1/veyra-model/pull/391) makes focused sanitized tests automatic and the expensive pinned-Parquet scan an explicit `workflow_dispatch`. It did not amend `PLAN.md`; proposed mechanics-prioritization/WPR wording was not merged.
- **Raw embedded event actor/target/skill crosswalk — merged:** [PR #393](https://github.com/AEG-1/veyra-model/pull/393), merge commit `e961f2752814f4c7001c53c1a16e214b63fc75be`, exact-head Engine run [#48146667100](https://github.com/AEG-1/veyra-model/actions/runs/48146667100) passed. The updated independent review verified separate parent-row/nested-occurrence denominators and the R246 attack-only projection boundary; no historical actor/target identity join or legality inference.
- **Raw team roster member crosswalk — open:** [PR #394](https://github.com/AEG-1/veyra-model/pull/394), primary WerewuIf. It consumes the accepted sanitized raw/misc receipt, distinguishes parent rows and nested roster occurrences, and leaves unmapped fields explicit. Needs its independent review and exact-head validation. Any full-corpus receipt requirement must be met only through a real authorized manual dispatch, not claimed from a skipped PR job.
- **Mechanics coverage/implementation — active:** [#252](https://github.com/AEG-1/veyra-model/issues/252), primary replithater. Reuse #368/#378/#388, #374's path index and the existing raw crosswalks. After the currently claimed evidence PRs settle, prioritize a supported mechanic/action-family vertical slice rather than opening more isolated path inventories.
- **Stage D simulator pilot — active:** [#392](https://github.com/AEG-1/veyra-model/issues/392), primary dusk-wolf; replithater cross-review. Current first slice extends the existing action-policy evaluator with NDCG@k, normalized-regret distribution and legal-candidate completeness/illegal-selection accounting. WPR calibration/splits and integrated outcomes remain separate tasks/axes.
- **Current-client source — externally blocked:** [#152](https://github.com/AEG-1/veyra-model/issues/152), last unchanged approved capture attempt stopped at same-origin sign-in GET 403/no-form. Do not repeat unchanged attempts, route around the denial or probe gameplay mutation endpoints. Independent Engine, mechanics and simulator work continues.
- **Historical WPR readiness — audit complete, cohort not fit:** [#272](https://github.com/AEG-1/veyra-model/issues/272) is closed as a completed readiness audit, not model qualification. Result remains `not_fit_shared_root_ancestry_unverified`; candidate `sessionId` is not verified shared-root ancestry and the actor split has no untouched confirmation partition. Do not fit/qualify historical WPR from this cohort.

## Actions and cross-context notes

- The full pinned-Parquet analyzer runs only on explicit `workflow_dispatch`; the PR analysis workflow exposes automatic focused tests but does not start the full scan on synchronize/open events.
- **Tool limitation, recheck each context:** the GitHub connector inspected for this snapshot exposes workflow-run inspection and rerun operations but no workflow-dispatch operation. Do not claim a manual dispatch occurred from this connector. A required full-corpus run is `NOT_DISPATCHED_TOOL_UNAVAILABLE` until an authorized operator launches it through GitHub's UI/API and a run ID is verified.
- `AGENTS.md` defines the bounded cross-context recovery and worker-coordination procedure. #148 is the only queue; this file is a short milestone snapshot, not a second queue.
