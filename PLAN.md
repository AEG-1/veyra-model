# VEYRA — OPERATING PLAN 07
**Execution reset:** 2026-12-07  
**Status:** active; single project execution authority.

## Objective

Build VEYRA as an autonomous browser userscript for strong, evidence-based decisions by the authorized account on its own turn. The approved product direction remains broad solo/team coverage, supported classes and action families, autonomous own-turn decisions, and win-probability prediction as a core capability.

The project runs as **parallel workstreams**. Data analysis, current-client source capture and workflow improvements proceed at the same time. None waits for another. There are no routine owner-only task-start gates, per-task owner opt-ins or cross-workstream approval handoffs.

## 1. Workstreams and named ownership

| Worker | Role | Canonical work |
|---|---|---|
| **WerewuIf** | Historical match/log analyst | Existing analysis [PR #248](https://github.com/AEG-1/veyra-model/pull/248). [Issue #148](https://github.com/AEG-1/veyra-model/issues/148) is the parent evidence/distribution tracker only, not a second work queue. |
| **replithater** | Turn/state data analyst | [Issue #252](https://github.com/AEG-1/veyra-model/issues/252): turns + raw snapshots + misc |
| **dusk-wolf** | Capture and Actions automation engineer | [Issue #152](https://github.com/AEG-1/veyra-model/issues/152): credentialed game-client capture; [Issue #254](https://github.com/AEG-1/veyra-model/issues/254): parallel bounded jobs |

Each worker owns the stated output end-to-end: implementation/query, tests, artifact, report and handoff. Status comments communicate progress; they are not permission requests. If a fact is unknown, label it unknown and continue independent work. Ask for intervention only when a genuinely missing external fact, unavailable credential, product-scope change or real safety problem prevents the assigned task.

## 2. Parquet dissection — use the data we already have

Parent tracker: [#148](https://github.com/AEG-1/veyra-model/issues/148).

The existing Parquet bundle is Actions artifact `16062205690`, produced by [run #47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681). It contains 7,581,330 rows across 20 NDJSON shards: logs=7,016,751; matches=29,756; turns=492,520; raw=42,296; misc=7. Artifact size is 633,949,429 bytes; current expiry is 2027-01-06.

The immutable source archive is [ezyZip.zip](https://github.com/AEG-1/veyra-model/releases/download/dataset/ezyZip.zip), 502,170,934 bytes, SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`. Converter v1.0.3 is preserved on `work/plan07-historical-pvp-workpackage-a`, head `b517c73391f62faa79464558abb8dbaeb3dc956a`. Its PR #155 is closed unmerged as an archival snapshot.

**Do not reconvert.** Use the pinned Parquet artifact and produce reproducible family analysis that reveals mechanics and relationships: skill/effect lifecycle, damage/healing/shields, resources/costs, event/action patterns, turn ownership, roster and viewer perspective, match outcomes, chronology and cross-family joins. Distinguish directly observed relationships from inferred semantics. Preserve absent/null/empty/zero/false/malformed separately; do not infer timestamp units, timezone, cursor meaning, current version or legality from frequency.

- WerewuIf's existing logs/matches work continues only in [PR #248](https://github.com/AEG-1/veyra-model/pull/248). Do not open another logs/matches ticket or branch.
- replithater's one combined turns/raw/misc deliverable is [#252](https://github.com/AEG-1/veyra-model/issues/252). Duplicate ticket #253 is closed and folded into #252.
- Duplicate ticket #251 is closed and redirected to PR #248.

Each analysis output includes a concise report, machine-readable aggregate JSON and a reproducible query/script. No raw player/account identifiers, names, private inventories or raw rows go into issues, commits, logs or public artifacts. Aggregate-only internal analysis proceeds immediately. The prior heuristic privacy receipt remains a publication warning, not a blocker to this internal work; it is not privacy clearance.

## 3. Credentialed current-client source capture

Owner: dusk-wolf. Canonical issue: [#152](https://github.com/AEG-1/veyra-model/issues/152).

There is no separate external game build to obtain. The capture source in this repository is how the missing evidence is generated. The existing workflow already references GitHub Actions secrets `DEMONICSCANS_LOGIN_USER` and `DEMONICSCANS_LOGIN_PASSWORD`; reuse those exact secrets in the workflow environment. Do not echo, print, commit or artifact their values, session cookies, auth headers or CSRF material. The secret values themselves have not been verified by this plan.

Use the real sign-in form and one same-origin sign-in POST. Then inspect the lobby and battle page and their read-only state GETs, including `/pvp_battle_state.php`. The battle page is standard capture scope, not an optional mode or owner opt-in.

Retain bounded external `.js` / `.mjs` source files with stable index, content type, byte count and exact SHA-256 in a manifest. The artifact should include source assets and the manifest, plus sanitized JSON endpoint/schema summaries. Do not retain authenticated HTML, inline scripts, raw user/state values, cookies, headers, request bodies, HAR or screenshots.

Invocation uses normal GitHub repository permissions: remove the actor allowlist, actor/triggering-actor equality, single-use handoff and owner-specific approval. A collaborator with write access can start a fresh capture from `main`. No extra issue comment or owner confirmation is required.

Network boundary: only the single same-origin sign-in POST may write; all subsequent requests must be same-origin GET/HEAD. Block gameplay action and mutation endpoints. Do not submit game actions or change account/team settings during capture. On CAPTCHA, 403 or external redirect, emit a sanitized status and stop; never bypass it or repeatedly retry an unchanged blocked route.

## 4. Parallel worker jobs — no two-hour monoliths

Owner: dusk-wolf. Canonical issue: [#254](https://github.com/AEG-1/veyra-model/issues/254).

Run Parquet analyses as independent family/partition jobs using the existing artifact:
- `max-parallel: 5`, `fail-fast: false`.
- Every job has `timeout-minutes: 15` or less. Split any family that cannot reliably finish within the limit.
- Each job has a deterministic, independent artifact containing the input artifact/run identity, family/partition, input hash and result.
- A failure in one job never cancels successful siblings. Retry only the failed job/partition.
- Credentialed source capture is a separate workflow and can run at the same time.
- Do not serialize analysis behind capture, privacy disposition or another worker's acceptance.
- Do not combine conversion, full-data privacy screening, capture, analysis, lineage and publication into one job.

PR #248's current full-data workflow uses a 60-minute timeout; it must be split to satisfy the same 15-minute rule before its full-data analysis is considered complete.

## 5. How work is coordinated

1. **No routine owner gates.** Workers start assigned work immediately. No owner-only actor allowlist, task opt-in, one-time token, per-task approval comment or cross-workstream dependency is allowed unless a genuinely new permission or safety boundary is involved.
2. **One canonical destination per deliverable.** Check existing issues/PRs before creating anything. Update the existing task. If work duplicates another item, close it and redirect it to the canonical issue/PR immediately.
3. **Parallel by default.** A blocked or failed task does not hold unrelated tasks. Missing external evidence is reported precisely; it is not used as a blanket stop on independent work.
4. **Small jobs.** Keep each Actions job at 15 minutes or less. Split by family, partition or deliverable; never leave a worker waiting behind a two-hour run.
5. **One coherent PR per deliverable.** Group related code, tests and docs. Avoid serial hash-only/status-only commits, stacked snapshot PRs and redundant branches. Update the canonical status once per substantive milestone.
6. **Worker ownership.** The assignee is responsible for the implementation, reproducible output, exact-head checks and concise handoff. Peer reviewers review the exact head; the project owner is not a routine approval queue.
7. **Normal repository protection remains.** Use protected `main`, a PR, one peer approval and the two required checks. This is normal code integrity, not an owner-only permission gate and not a reason to serialize worker tasks.

## 6. Product and runtime boundaries

The authorized character-action actor remains the authenticated account bound to the run. A character action may be submitted only on that account's fresh, authorized turn. Team-wide controls require both verified team-leader identity and the server permission flag. Historical spectator records do not reveal another participant's private inventory.

Capture is read-only except for the one sign-in POST; Parquet analysis is aggregate-only. Neither workstream submits gameplay actions. Autonomous own-turn action selection/submission remains the product target. Production activation remains a distinct release decision; it does not gate source capture, data dissection or their internal reports.

## 7. Immediate deliverables

- Reproducible match/log, turns, raw and misc analysis that identifies usable mechanics and state relationships.
- Authenticated current-client JavaScript source bundle, hashes, manifest and sanitized API/state schemas.
- Five or more independent short Actions jobs, with selective retries and no cross-workstream waiting.
- One concise integration summary connecting the strongest data observations to current-client source and the modular Engine.
