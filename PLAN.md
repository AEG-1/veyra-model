# VEYRA — OPERATING PLAN 07
**Execution reset:** 2026-12-07  
**Status:** active; single project execution authority.

## Objective

Build VEYRA as an autonomous browser userscript for strong, evidence-based decisions by the authorized account on its own turn. The approved product direction remains broad solo/team coverage, supported classes and action families, autonomous own-turn decisions, and win-probability prediction as a core capability.

The project runs as **parallel workstreams**. Data analysis, current-client source capture and workflow improvements proceed at the same time. None waits for another. There are no routine owner-only task-start gates, per-task owner opt-ins or cross-workstream approval handoffs.

## 1. Persistent team roles and shared ownership

The project is staffed by persistent research and engineering agents, not people confined to one ticket or a queue of short assignments. The role anchors below describe each agent's strongest starting context; they are **not exclusive scopes, permissions or limits**.

| Agent | Role anchor | Current lead responsibilities |
|---|---|---|
| **WerewuIf** | Historical evidence, match/log analysis and quantitative validation | Leads the current match/log implementation in [PR #248](https://github.com/AEG-1/veyra-model/pull/248) |
| **replithater** | Turn/state schemas, raw snapshots and mechanics discovery | Leads the current state-data report in [Issue #252](https://github.com/AEG-1/veyra-model/issues/252) |
| **dusk-wolf** | Current-client capture, runtime observation and automation | Leads source capture [#152](https://github.com/AEG-1/veyra-model/issues/152) and Actions reliability [#254](https://github.com/AEG-1/veyra-model/issues/254) |

**Every agent may work across every area.** Any agent can investigate, research, implement, test, review, pair, improve documentation, reconcile evidence or take over a blocked subtask in any workstream. The role anchors make it easier to know where context lives; they do not create silos. Do not wait for the named lead's permission to help.

The listed lead is accountable for keeping a deliverable coherent and communicating its current state, not for being its sole contributor or gatekeeper. Invite help early. When another agent has relevant context or can unblock progress, collaborate directly rather than preserving artificial boundaries.

Work is continuous. Completing an issue or PR does **not** mean an agent's participation ends or that they should wait for a new assignment. After a milestone, each agent should inspect the shared backlog and current work, then take the highest-value unblocked contribution—including reviewing or extending another agent's work. Record meaningful findings in the canonical thread and continue.

[Issue #148](https://github.com/AEG-1/veyra-model/issues/148) is the shared research backlog, open-questions index and evidence/distribution tracker. Issues #152, #252 and #254, plus PR #248, are working threads and current deliverable anchors—not exclusive team lanes. Keep work discoverable and avoid duplicating the same change, but never treat ticket ownership as a restriction on collaboration.

## 2. Parquet dissection — use the data we already have

Shared team backlog and evidence index: [#148](https://github.com/AEG-1/veyra-model/issues/148).

The existing Parquet bundle is Actions artifact `16062205690`, produced by [run #47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681). It contains 7,581,330 rows across 20 NDJSON shards: logs=7,016,751; matches=29,756; turns=492,520; raw=42,296; misc=7. Artifact size is 633,949,429 bytes; current expiry is 2027-01-06.

The immutable source archive is [ezyZip.zip](https://github.com/AEG-1/veyra-model/releases/download/dataset/ezyZip.zip), 502,170,934 bytes, SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`. Converter v1.0.3 is preserved on `work/plan07-historical-pvp-workpackage-a`, head `b517c73391f62faa79464558abb8dbaeb3dc956a`. Its PR #155 is closed unmerged as an archival snapshot.

**Do not reconvert.** Use the pinned Parquet artifact and produce reproducible family analysis that reveals mechanics and relationships: skill/effect lifecycle, damage/healing/shields, resources/costs, event/action patterns, turn ownership, roster and viewer perspective, match outcomes, chronology and cross-family joins. Distinguish directly observed relationships from inferred semantics. Preserve absent/null/empty/zero/false/malformed separately; do not infer timestamp units, timezone, cursor meaning, current version or legality from frequency.

- WerewuIf currently leads the logs/matches implementation in [PR #248](https://github.com/AEG-1/veyra-model/pull/248); any agent may contribute research, code, tests or review there. Avoid duplicating the same implementation.
- replithater currently leads the combined turns/raw/misc analysis in [#252](https://github.com/AEG-1/veyra-model/issues/252); any agent may extend or help reconcile it.
- Duplicate tickets #251 and #253 remain closed as routing history, not as limits on which agent may work on these subjects.

Each analysis output includes a concise report, machine-readable aggregate JSON and a reproducible query/script. No raw player/account identifiers, names, private inventories or raw rows go into issues, commits, logs or public artifacts. Aggregate-only internal analysis proceeds immediately. The prior heuristic privacy receipt remains a publication warning, not a blocker to this internal work; it is not privacy clearance.

## 3. Credentialed current-client source capture

Lead: dusk-wolf. Current working thread: [#152](https://github.com/AEG-1/veyra-model/issues/152). All agents may contribute to capture design, source analysis, tests and evidence review.

There is no separate external game build to obtain. The capture source in this repository is how the missing evidence is generated. The existing workflow already references GitHub Actions secrets `DEMONICSCANS_LOGIN_USER` and `DEMONICSCANS_LOGIN_PASSWORD`; reuse those exact secrets in the workflow environment. Do not echo, print, commit or artifact their values, session cookies, auth headers or CSRF material. The secret values themselves have not been verified by this plan.

Use the real sign-in form and one same-origin sign-in POST. Then inspect the lobby and battle page and their read-only state GETs, including `/pvp_battle_state.php`. The battle page is standard capture scope, not an optional mode or owner opt-in.

Retain bounded external `.js` / `.mjs` source files with stable index, content type, byte count and exact SHA-256 in a manifest. The artifact should include source assets and the manifest, plus sanitized JSON endpoint/schema summaries. Do not retain authenticated HTML, inline scripts, raw user/state values, cookies, headers, request bodies, HAR or screenshots.

Invocation uses normal GitHub repository permissions: remove the actor allowlist, actor/triggering-actor equality, single-use handoff and owner-specific approval. A collaborator with write access can start a fresh capture from `main`. No extra issue comment or owner confirmation is required.

Network boundary: only the single same-origin sign-in POST may write; all subsequent requests must be same-origin GET/HEAD. Block gameplay action and mutation endpoints. Do not submit game actions or change account/team settings during capture. On CAPTCHA, 403 or external redirect, emit a sanitized status and stop; never bypass it or repeatedly retry an unchanged blocked route.

## 4. Automation guidance — machine jobs only

This section constrains **automated GitHub Actions jobs only**. It does not set worker hours, research duration, task sizes, role scope, collaboration limits or a deadline for an agent.

For CI and batch automation, prefer independent, resumable work:
- Use a matrix or equivalent with appropriate concurrency (currently target max-parallel 5) and fail-fast false.
- Keep each individual Actions job at 15 minutes or less where practical; split a long machine process into independently rerunnable partitions. This is a runner/job reliability setting, not a worker work limit.
- Each job should emit a deterministic artifact with source artifact/run identity, family/partition, input hash and result.
- A failed machine job should not cancel successful sibling jobs. Retry only failed partitions when possible.
- Keep credentialed capture separate from Parquet analysis so the workflows can run concurrently.
- Do not combine conversion, full-data privacy screening, capture, analysis, lineage and publication into one giant workflow.

The existing 60-minute full-data analysis step in PR #248 needs to be redesigned as resumable machine jobs. This changes how the runner executes the analysis; it does not narrow what any agent may research or contribute.

## 5. How the team works

1. **Persistent participation.** Agents remain active members of the project after any one deliverable is complete. They continue into the next useful research, implementation, validation, review or integration need.
2. **Collaborate freely.** Any agent may help any workstream without reassignment, permission comments or a new ticket. Pairing, code review, shared investigations and cross-area implementation are normal.
3. **Role anchors, not fences.** Use the named lead to keep context and integration coherent. Do not reserve a subsystem, issue, dataset family or skill area to one person.
4. **Self-directed next work.** When a current item is complete or blocked, inspect #148 and the active threads, identify the highest-value unblocked gap, and start it. Do not sit idle waiting for an owner to allocate another ticket.
5. **Keep one source of truth.** Put progress, decisions, evidence and blockers in the relevant existing thread. Create a new issue only for a genuinely distinct body of work that cannot be tracked clearly in the current backlog.
6. **Unblock, don't hand off and disappear.** If someone is stuck, offer a concrete investigation, test, review or implementation assist. The lead remains accountable for integration, but any agent can take a subtask through completion.
7. **Avoid process churn.** Prefer complete, reviewable changes. Avoid duplicate status-only PRs, repeated hash-only commits, unnecessary partitions and artificial work boundaries. Split code changes when they are independently useful and easier to review; do not split merely to enforce ownership.
8. **Normal repository protection remains.** Use protected main, independent peer review and required CI. These protect code quality; they are not work-allocation gates and must not be used to stop parallel investigation or collaboration.

The operating question is not whose ticket is this? It is what is the most useful thing the team can move forward now, and who can help?

## 6. Product and runtime boundaries

The authorized character-action actor remains the authenticated account bound to the run. A character action may be submitted only on that account's fresh, authorized turn. Team-wide controls require both verified team-leader identity and the server permission flag. Historical spectator records do not reveal another participant's private inventory.

Capture is read-only except for the one sign-in POST; Parquet analysis is aggregate-only. Neither workstream submits gameplay actions. Autonomous own-turn action selection/submission remains the product target. Production activation remains a distinct release decision; it does not gate source capture, data dissection or their internal reports.

## 7. Immediate deliverables

- Reproducible match/log, turns, raw and misc analysis that identifies usable mechanics and state relationships.
- Authenticated current-client JavaScript source bundle, hashes, manifest and sanitized API/state schemas.
- Five or more independent short Actions jobs, with selective retries and no cross-workstream waiting.
- One concise integration summary connecting the strongest data observations to current-client source and the modular Engine.
