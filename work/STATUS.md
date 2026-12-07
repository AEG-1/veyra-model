# Current work status

**Authority:** [Locked Operating Plan 07](../PLAN.md)  
**Model:** persistent collaborative team; role anchors are not exclusive assignments.  
**State:** project in progress; no production activation is claimed.

## Team and shared work

- **WerewuIf:** historical evidence and quantitative validation; current match/log work in [PR #248](https://github.com/AEG-1/veyra-model/pull/248).
- **replithater:** turn/state and mechanics discovery; current research in [Issue #252](https://github.com/AEG-1/veyra-model/issues/252).
- **dusk-wolf:** current-client capture and automation; current work in [Issue #152](https://github.com/AEG-1/veyra-model/issues/152) and [Issue #254](https://github.com/AEG-1/veyra-model/issues/254).

All agents may contribute across every area. Each task has one accountable primary assignee; contribution remains open. At completion/blockage/no clear next task, report READY/BLOCKED/COMPLETE to the single dispatch point [#148](https://github.com/AEG-1/veyra-model/issues/148). The lead assigns the next acceptance-based deliverable; if unavailable, the worker claims the highest-priority unclaimed task and announces it before editing.

## Current evidence baseline

- Existing Parquet: artifact `16062205690`, run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681); 7,581,330 rows. Reuse it; do not reconvert unchanged data.
- Every Parquet row passed source-lineage verification in [#47826188036](https://github.com/AEG-1/veyra-model/actions/runs/47826188036).
- The authenticated current game-client source has **not yet been captured**. Prior 403/no-form receipts are pre-auth diagnostics only, not source evidence.
- The sanitized privacy receipt blocks public raw-Parquet release. It does not stop aggregate-only internal analysis.

## Current execution priorities

1. Capture authenticated lobby + battle source assets and sanitized state/API shapes (#152).
2. Finish reproducible match/log and turn/state/raw/misc research (#248, #252).
3. Make Actions change-aware and selectively rerunnable (#254 and validation workflows).
4. Translate findings into the canonical mechanics contract and modular Engine.
5. Deliver and evaluate WPR, then complete browser integration and release readiness.

## Repository efficiency

- No Plan SHA, status-only PR, hash-only commit or duplicate status snapshot.
- Docs-only changes run the required lightweight preflight; expensive Engine/privacy/data workflows skip.
- Relevant code changes run only relevant checks. Reuse successful exact-input receipts; retry failed jobs only.
- The 15-minute target is for individual automated jobs only, never for agents or research.
