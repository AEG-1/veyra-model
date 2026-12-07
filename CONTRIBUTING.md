# Contributing to VEYRA

## One execution authority

[PLAN.md](PLAN.md) is the locked finish-oriented execution authority. [work/STATUS.md](work/STATUS.md) is a short milestone snapshot; [Issue #148](https://github.com/AEG-1/veyra-model/issues/148) is the shared backlog and evidence index. The predecessor phase-oriented Plan 07 text is archived in `history/PLAN_07_PRE_RESET_2026-12-07.md`; Plan 06 remains historical.

## Persistent team model

The project uses persistent research/engineering agents, not task-bounded workers. Current role anchors are WerewuIf (historical evidence and quantitative validation), replithater (turn/state data and mechanics discovery), and dusk-wolf (client capture and automation). These are strengths and context anchors—not exclusive areas or permissions.

Every agent may investigate, implement, test, review, pair, document, or take over a useful subtask in any area. The named lead keeps a deliverable coherent but is not its sole contributor or an approval gate. Agents remain active after a PR or issue is complete.

### Idle-worker dispatch
Issue [#148](https://github.com/AEG-1/veyra-model/issues/148) is the single dispatch point. On completion, blockage, or lack of a clear next task, post an event-driven `READY`, `BLOCKED`, or `COMPLETE` handoff there with the current issue/branch/head, actual artifact or changed paths, reproducible validation, blocker/alternative, and one proposed next result. Do not send periodic heartbeat/status-only comments.

The lead must answer with a specific assignment: one accountable primary agent, parent thread, concrete deliverable/output, acceptance tests/evidence, immediate first action, and integration destination. Record it in the canonical thread and make the GitHub assignee reflect accountability. Other agents remain free to contribute. One task has one primary owner; avoid assigning all agents to all issues.

If the lead is unavailable, a ready agent claims the highest-priority unclaimed, unblocked task in #148, announces the claim before editing and proceeds. A blocker on one task never means waiting: the lead redirects that agent to independent work, or the agent self-claims it. Do not create duplicate tasks or parallel implementations; coordinate overlapping claims into distinct outputs or review.



PR #248 and Issues #152, #252 and #254 are current working threads, not silos. Keep one canonical place for each result and coordinate directly across threads. No reassignment or owner permission is needed to help another agent.

## Execution rules

- Use change-aware CI: docs-only changes run the lightweight required preflight; Engine tests run only for Engine/source/data/build/test changes; privacy/lineage tests run only when their code/workflow/tests change. Reuse successful receipts and retry failed jobs only.
- Individual automated Actions jobs should be short and independently rerunnable where practical. Any 15-minute machine-job target is a runner reliability setting only; it does not timebox an agent, research effort, collaboration or overall deliverable.
- Hashes are for immutable inputs, module integrity and release artifacts. Do not hash Plan/status text or create hash-only commits.
- Keep source capture separate from Parquet work. Neither depends on the other's completion.
- Do not reconvert the existing Parquet corpus for analysis.
- Avoid two-hour serial workflows, giant mixed-purpose jobs, status-only commit chains, stacked documentation snapshots, unnecessary Action runs and repeated hash-only PRs.
- Keep changes reviewable and coherent. A lead integrates the result, while any agent may contribute. Use one PR when changes belong together; split when independent review genuinely benefits, not to enforce worker silos. Request independent peer review at exact head, then merge when normal required checks pass.
- Use issue/PR comments for milestones and blockers, not permission requests. Do not ask the owner to reconfirm instructions already given.
- When a fact is uncertain, mark it unknown and continue useful work. If one agent is blocked, another should investigate or help wherever possible. Escalate only for genuinely missing credentials/source access, a new product-scope decision or a concrete safety issue.
- Completion of an assigned deliverable is a milestone, not the end of an agent's role. Continue with the next high-value task, review, integration or research gap.
- Keep `PLAN.md`, README and status synchronized in one coherent change when execution direction changes. Do not create parallel plan/status PRs.

## Evidence and data discipline

- A player-side `me.skills` response applies only to that authenticated actor. A spectator's empty `me.skills` does not prove a combatant lacks skills.
- A spectator cannot set autoplay. The attacking-side team leader may do so through the client. Existing AI-defense/timeout-cycle handling is a current capability to preserve and baseline.
- Correlate requests with server responses and resulting state/log transitions; a visible button or modeled adapter is not proof of acceptance.
- Historical logs reveal observed events and candidate edge cases, not current rules, legal actions or optimal actions. Frequency is not legality or probability.
- Preserve absent, null, empty, zero, false, stale, malformed and not-emitted as distinct states. Do not invent timestamp units, timezones, cursor semantics or actor perspective.
- Separate current controlled-actor state, server outcomes, spectator observations, historical records, model reconstructions and synthetic assumptions.

## Credentials and runtime safety

- Use only the existing Actions secrets `DEMONICSCANS_LOGIN_USER` and `DEMONICSCANS_LOGIN_PASSWORD` for the approved source capture. Never expose secret values, cookies, authorization headers or CSRF material.
- One same-origin sign-in POST is allowed for capture; subsequent capture requests are same-origin GET/HEAD. Gameplay mutation endpoints remain blocked.
- Do not store authenticated HTML, inline scripts, raw state values, user records, HAR or screenshots in artifacts. Retain bounded external JavaScript source assets with hashes and a manifest plus sanitized schemas.
- Do not submit game actions or change account/team settings in a source-capture or data-analysis job.
- Live action submission and production activation remain separate runtime/release decisions; they do not block internal source and data analysis.

## Pull request checklist

- [ ] One canonical issue/PR owns this deliverable; no duplicate task or branch.
- [ ] Worker, outcome, exact input and artifact/report are identified.
- [ ] Actions jobs are <=15 minutes and independently rerunnable.
- [ ] Tests run against this exact commit; missing/skipped checks are stated honestly.
- [ ] Credentials and sensitive player/account values are not emitted.
- [ ] Unknowns remain explicit; no unsupported inference is promoted.
- [ ] No owner-only task-start gate or cross-workstream dependency was added.
- [ ] Standard protected-main review and required CI checks pass.
