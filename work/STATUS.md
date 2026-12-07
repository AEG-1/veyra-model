# Current work status

**Updated:** 2026-12-07  
**Authority:** [PLAN.md](../PLAN.md)  
**Execution:** parallel workers; no routine owner-only task-start gates or cross-workstream dependencies.

## Worker roles and canonical destinations

| Worker | Role | Active work |
|---|---|---|
| WerewuIf | Match/log analyst | Existing [PR #248](https://github.com/AEG-1/veyra-model/pull/248); parent tracker [#148](https://github.com/AEG-1/veyra-model/issues/148) is not a separate assignment |
| replithater | Turns/raw/misc analyst | [Issue #252](https://github.com/AEG-1/veyra-model/issues/252) |
| dusk-wolf | Capture + Actions automation engineer | [Issue #152](https://github.com/AEG-1/veyra-model/issues/152), [Issue #254](https://github.com/AEG-1/veyra-model/issues/254) |

The assignee owns the result, exact-head tests, artifact/report and handoff. Comments report milestones, not permissions. No unrelated task waits for another.

## Parquet source

- Immutable source: `ezyZip.zip`, 502,170,934 bytes, SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`.
- Existing Parquet artifact: `16062205690`, run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), 633,949,429 bytes, expires 2027-01-06.
- 7,581,330 rows: logs 7,016,751; matches 29,756; turns 492,520; raw 42,296; misc 7.
- All rows passed independent source-lineage verification in run [#47826188036](https://github.com/AEG-1/veyra-model/actions/runs/47826188036).
- Converter v1.0.3 is preserved at `work/plan07-historical-pvp-workpackage-a`, head `b517c73391f62faa79464558abb8dbaeb3dc956a`. Do not reconvert.

## Current-client source

Dusk-wolf owns credentialed source capture in #152. The existing workflow already references Actions secrets `DEMONICSCANS_LOGIN_USER` and `DEMONICSCANS_LOGIN_PASSWORD`; reuse those. There is no external game build. Standard capture is authenticated lobby + battle page, actual bounded external JavaScript source files + hashes/manifest, and sanitized read-only state/API schemas. Remove owner-only actor allowlists, actor equality, single-use opt-ins and battle-page input. One sign-in POST is allowed; afterwards same-origin GET/HEAD only; gameplay mutations remain blocked.

## Actions execution model

Dusk-wolf owns #254. Parquet analysis is split into independent family/partition jobs with `max-parallel: 5`, `fail-fast: false`, timeouts <=15 minutes, deterministic artifacts and selective retries. Capture is a separate workflow and runs concurrently. PR #248's full-data analysis currently uses a 60-minute job and must be split into <=15-minute independently rerunnable jobs.

## Data privacy and distribution

The canonical automatic privacy scan [#47885025626](https://github.com/AEG-1/veyra-model/actions/runs/47885025626) emitted sanitized receipt `16092340933`. It reports personal-data-like and participant/identifier-field patterns and does not authorize publication of raw Parquet. It does not block aggregate-only internal analysis. No privacy clearance or public Parquet release is claimed.

## PR and issue cleanup

- Active PRs: #255 (execution reset), #248 (match/log analysis).
- Closed unmerged: #155 (archived converter), #247 (no-auth capture experiment), #249 (stale capture-plan sync), #250 (redundant privacy status sync).
- #251 closed and redirected to PR #248; #253 closed and folded into #252.
- #118 and #164 closed as historical/superseded work.
- Historical branches are preserved; do not reopen or add commits to superseded branches.
- Ordinary protected-main peer review and required checks remain. There is no additional owner-only task gate.
