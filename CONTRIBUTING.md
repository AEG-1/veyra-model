# Contributing to VEYRA

## Authority and orientation

[PLAN.md](PLAN.md) is the only authority for product outcomes, priorities, evidence boundaries, safety and acceptance. [work/STATUS.md](work/STATUS.md) is a concise milestone snapshot, subordinate to the Plan. [Issue #148](https://github.com/AEG-1/veyra-model/issues/148) is the single live dispatch queue and handoff record.

Start with [AGENTS.md](AGENTS.md), then follow [work/TEAM_COORDINATION.md](work/TEAM_COORDINATION.md). Do not create a separate project board, worker ledger, status file or competing roadmap. The predecessor phase-oriented Plan 07 and Plan 06 are historical only.

## Persistent, cross-functional team

WerewuIf's strongest context is historical evidence and quantitative validation; replithater's is turn/state data and mechanics discovery; dusk-wolf's is current-client capture and automation. These are context anchors, not silos or exclusive permissions. Every agent may contribute code, research, tests, review, integration or a bounded subtask anywhere.

Every deliverable has one accountable primary and one canonical issue/PR/branch. Helpers agree on a non-overlapping output slice with the primary before editing. The GitHub assignee shows accountability; mentions show collaboration. A worker blocked on one deliverable redirects to independent work rather than waiting. After a milestone, the worker takes the next highest-value task or helps another stream.

## Coordination

- Claim an unowned task in #148 before editing. State the intended output, canonical thread and file/path scope. Check relevant open PRs and branches to avoid duplicate work.
- Keep technical detail in the canonical issue/PR or reproducible artifact. Use #148 only for assignment, READY/BLOCKED/COMPLETE handoffs and next-task dispatch.
- `READY` means ready for independent review/integration. `BLOCKED` names the exact dependency, sanitized result, affected scope and alternate work. `COMPLETE` means accepted and integrated—not just pushed.
- Coordinate edits to shared plans, status/manifests, registries, contracts and workflows. One designated editor/integrator owns overlapping paths at a time.
- Create a new issue only for a genuinely separate deliverable with its own acceptance result. Use the repository work-item form; otherwise extend an existing canonical thread.
- Do not create competing branches or duplicate providers, contracts, workflows, registries or reports. Prove imports/consumers and generated-source relationships before cleanup.
- The detailed claim, ownership, review, handoff and coordinator procedures are in [work/TEAM_COORDINATION.md](work/TEAM_COORDINATION.md).

## Engineering and CI

- Make changes against the actual implementation and verified evidence. Extend existing providers and contracts unless a concrete consumer/behavior gap proves a new one is needed.
- Add focused positive, negative, boundary, interaction and regression tests for behavior changes.
- Iterate locally, then batch all related code, tests, docs and generated-source updates into one coherent commit/push for the deliverable. Avoid micro-commits, cosmetic follow-ups and repeated CI runs. Do not bundle unrelated deliverables.
- Use change-aware Actions, reuse immutable artifacts and successful receipts, and retry only failed partitions. A machine-job timeout is not a worker or research time limit.
- Validate the exact pushed head. State which checks passed, failed or were skipped; never present a skip as a pass.
- Keep generated outputs reproducible and update them through their generator. Do not hand-edit generated bundles.
- Preserve immutable source/artifact identity, parser/schema version, query/command, denominators, evidence class and unresolved gaps in handoffs.

## Evidence and data discipline

- Current controlled-actor state, server outcomes, spectator observations, historical records, Engine reconstructions and synthetic assumptions are separate evidence classes.
- A player-side `me.skills` response describes only that authenticated actor. Empty spectator `me.skills` does not establish that participants lack skills.
- Correlate a client request with its server response and resulting state/log transition. A visible control or modeled adapter is not proof of server acceptance.
- Historical frequency is not legality or probability; historical human choices and winners are not optimal-action labels.
- Preserve absent, null, empty, zero, false, stale, malformed and not-emitted as distinct states. Leave unknown timestamps, timezones, cursors, ownership and mechanics unresolved until evidence establishes them.

## Safety and data handling

- Use only credentials and capture capabilities explicitly authorized in the current governing Plan and approved workflow. Never infer access or permission from an issue assignment, and never expose credentials, cookies, authorization headers or CSRF material.
- Do not retain authenticated HTML, inline scripts, raw private-state values, player/account identifiers, HAR or screenshots in public artifacts. Follow the Plan's capture allowlist, retention and sanitization requirements.
- Do not submit live gameplay actions or change account/team settings during capture or analysis. Preserve own-account, own-turn, permission, idempotency, kill-switch and rollback boundaries.
- Raw historical data publication remains subject to the explicit privacy and release gates in PLAN.md. Aggregate-only internal analysis does not imply publication authorization.

## Pull request acceptance

- [ ] One canonical work thread and one accountable primary are identified.
- [ ] The concrete output, inputs/provenance, consumers and acceptance evidence are stated.
- [ ] File/path overlap and integration ownership are resolved.
- [ ] Relevant tests run against the exact pushed commit; failures/skips are explicit.
- [ ] Credentials and raw private/account data are not emitted.
- [ ] Unknowns remain explicit; synthetic evidence is not claimed as live evidence.
- [ ] No duplicate or unnecessary source of truth, provider, workflow, registry or status artifact is added.
- [ ] Required independent review and protected-main checks pass.
