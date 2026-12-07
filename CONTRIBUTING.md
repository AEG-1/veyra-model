# Contributing to VEYRA

## One execution authority

[PLAN.md](PLAN.md) is the current project plan. [work/STATUS.md](work/STATUS.md) is a short status snapshot; issues and PRs identify the actual owner and deliverable. The prior plan text is archived in `history/PLAN_07_PRE_RESET_2026-12-07.md`; Plan 06 remains historical.

## Work model

VEYRA work is parallel by default. Data analysis, credentialed source capture and workflow improvement can run concurrently. No task waits for another workstream, a phase handoff, or an owner-only opt-in.

Current named responsibilities:
- **WerewuIf:** match/log analysis in [PR #248](https://github.com/AEG-1/veyra-model/pull/248).
- **replithater:** turns/raw/misc dissection in [Issue #252](https://github.com/AEG-1/veyra-model/issues/252).
- **dusk-wolf:** credentialed source capture [#152](https://github.com/AEG-1/veyra-model/issues/152) and parallel Actions jobs [#254](https://github.com/AEG-1/veyra-model/issues/254).

The assignee owns the outcome, tests, artifact and handoff. Start immediately. If the issue already has a canonical PR or report, continue there; do not create a duplicate branch/ticket. Close and redirect duplicate work as soon as it is found.

## Execution rules

- Keep Actions jobs at 15 minutes or less. Split large work into independent family/partition jobs. Use `max-parallel`, `fail-fast: false` and selective retries so one failure cannot stop unrelated work.
- Keep source capture separate from Parquet work. Neither depends on the other's completion.
- Do not reconvert the existing Parquet corpus for analysis.
- Avoid two-hour serial workflows, giant mixed-purpose jobs, status-only commit chains, stacked documentation snapshots and repeated hash-only PRs.
- Group a complete deliverable—code, tests and concise docs—into one coherent PR. Request one independent peer review at exact head, then merge when the normal required checks pass.
- Use issue/PR comments for milestones and blockers, not permission requests. Do not ask the owner to reconfirm instructions already given.
- When a fact is uncertain, mark it unknown and continue independent work. Escalate only for genuinely missing credentials/source access, a new product-scope decision or a concrete safety issue.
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
