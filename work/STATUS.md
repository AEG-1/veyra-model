# Current work status

**Updated:** 2026-12-07  
**Authority:** [PLAN.md](../PLAN.md)  
**Execution:** persistent collaborative agent team; parallel work by default, no exclusive ticket silos or routine owner-only task-start gates.

## Persistent team roles and collaboration

| Agent | Role anchor | Current lead focus |
|---|---|---|
| WerewuIf | Historical evidence and quantitative validation | Match/log analysis in [PR #248](https://github.com/AEG-1/veyra-model/pull/248) |
| replithater | Turn/state data and mechanics discovery | Research in [Issue #252](https://github.com/AEG-1/veyra-model/issues/252) |
| dusk-wolf | Current-client capture and automation | [Issue #152](https://github.com/AEG-1/veyra-model/issues/152) and [Issue #254](https://github.com/AEG-1/veyra-model/issues/254) |

Role anchors are not exclusive assignments. All agents can help in every workstream: research, implementation, tests, review, pairing, evidence reconciliation and integration. Leads coordinate outcomes; they do not gate contributions. Completing a ticket is a milestone, not the end of an agent's participation. Continue with the next valuable open gap in shared backlog [#148](https://github.com/AEG-1/veyra-model/issues/148) or assist another agent. No one waits for reassignment.

## Parquet source

- Immutable source: `ezyZip.zip`, 502,170,934 bytes, SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`.
- Existing Parquet artifact: `16062205690`, run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), 633,949,429 bytes, expires 2027-01-06.
- 7,581,330 rows: logs 7,016,751; matches 29,756; turns 492,520; raw 42,296; misc 7.
- All rows passed independent source-lineage verification in run [#47826188036](https://github.com/AEG-1/veyra-model/actions/runs/47826188036).
- Converter v1.0.3 is preserved at `work/plan07-historical-pvp-workpackage-a`, head `b517c73391f62faa79464558abb8dbaeb3dc956a`. Do not reconvert.

## Current-client source

Dusk-wolf owns credentialed source capture in #152. The existing workflow already references Actions secrets `DEMONICSCANS_LOGIN_USER` and `DEMONICSCANS_LOGIN_PASSWORD`; reuse those. There is no external game build. Standard capture is authenticated lobby + battle page, actual bounded external JavaScript source files + hashes/manifest, and sanitized read-only state/API schemas. Remove owner-only actor allowlists, actor equality, single-use opt-ins and battle-page input. One sign-in POST is allowed; afterwards same-origin GET/HEAD only; gameplay mutations remain blocked.

## Actions execution model

Automated Actions jobs (not agent work) use max-parallel 5, fail-fast false, practical <=15-minute timeouts, deterministic artifacts and selective retries. The timeout applies only to each machine job; it does not limit research, agents or collaboration. PR #248's 60-minute machine step must be redesigned into resumable chunks.

## Data privacy and distribution

The canonical automatic privacy scan [#47885025626](https://github.com/AEG-1/veyra-model/actions/runs/47885025626) emitted sanitized receipt `16092340933`. It reports personal-data-like and participant/identifier-field patterns and does not authorize publication of raw Parquet. It does not block aggregate-only internal analysis. No privacy clearance or public Parquet release is claimed.

## PR and issue cleanup

- Active PRs: #255 (execution reset), #248 (match/log analysis).
- Closed unmerged: #155 (archived converter), #247 (no-auth capture experiment), #249 (stale capture-plan sync), #250 (redundant privacy status sync).
- #251 closed and redirected to PR #248; #253 closed and folded into #252.
- #118 and #164 closed as historical/superseded work.
- Historical branches are preserved; do not reopen or add commits to superseded branches.
- Ordinary protected-main peer review and required checks remain. There is no additional owner-only task gate.
