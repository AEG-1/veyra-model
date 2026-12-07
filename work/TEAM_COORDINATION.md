# VEYRA team coordination

This document defines how the team works together. It does not create product priorities or change scope; [PLAN.md](../PLAN.md) remains authoritative. The live owner/assignment/next-task ledger is [Issue #148](https://github.com/AEG-1/veyra-model/issues/148). Do not create a second board, worker ledger or status file.

## Team shape

The team is persistent and cross-functional. Context anchors help route work and reviews; they are not silos or exclusive permissions.

| Contributor | Strongest current context | Useful cross-team contribution |
|---|---|---|
| **WerewuIf** | Historical match/log evidence, quantitative analysis and validation | Review state/mechanics claims, reconcile source families, test evidence-to-implementation traceability |
| **replithater** | Turn/state data, mechanics discovery and coverage | Cross-check match/log interpretation, connect evidence to Engine contracts and tests |
| **dusk-wolf** | Current-client capture, Actions and automation reliability | Support evidence analysis, source interpretation, workflow tests and integration |
| **AEG-1 — coordinator / Tech Lead** | Priority enforcement, assignment, integration and delivery quality | Resolve ownership/path conflicts, review acceptance, redirect stalled work and keep the full product moving |

Any contributor may investigate, code, test, analyze, review, pair or take over a subtask in any stream. Do not use a context anchor to refuse useful work or to duplicate another agent's active output.

## Ownership model

**Every deliverable has exactly one accountable primary.** The primary is visible through the GitHub assignee or the PR's named owner and is responsible for the finished acceptance result, integration and handoff. Other agents are collaborators, not competing owners.

A task can have multiple contributors only when their output slices are explicit and non-overlapping, or when one is the primary integrating their work. Before a helper edits, the primary agrees on the specific output, files and destination. A reviewer must not approve their own work.

The coordinator assigns:
- one primary contributor;
- one canonical issue/PR/thread;
- a concrete output, including paths or artifact location;
- acceptance evidence and relevant checks;
- real dependencies, not speculative prerequisites;
- an integration destination and independent reviewer;
- the next task the worker should pick up when this one is handed off.

Give each worker one clear focus by default. A second primary deliverable is acceptable only when the coordinator explicitly records it as a follow-on or when the first is genuinely blocked and independent work is needed. Do not mark every agent as assignee on every issue. GitHub assignees show accountability; mentions show collaboration.

## Work lifecycle and handoffs

The dispatch issue records assignment changes and material handoffs only. The task's issue/PR contains implementation detail, evidence and discussion.

| State | Meaning | Required action |
|---|---|---|
| **CLAIMED / ACTIVE** | One primary has accepted the task and is working in its canonical thread/branch | Record the owner, output and path scope before editing |
| **READY** | The promised output exists and is ready for independent review or integration | Provide exact branch/head, changed paths or artifact, reproducible command/query, relevant checks and known gaps |
| **BLOCKED** | A specific dependency prevents the next defined output | State the exact attempted operation and sanitized result, missing dependency, affected scope and a permitted alternate task; then move to independent work |
| **COMPLETE** | The acceptance result has been reviewed and integrated, not merely drafted or pushed | Record the merged/integrated result, exact evidence and the next available task |

Use this handoff in #148:

```text
STATE: CLAIMED | READY | BLOCKED | COMPLETE
WORK THREAD: issue or PR link
PRIMARY: GitHub handle
BRANCH / HEAD: branch and exact commit (omit before a branch exists)
OUTPUT: changed paths, artifact/report, or exact implementation result
VALIDATION: reproducible command/query and exact check results; list skips honestly
BLOCKER / ALTERNATIVE: exact dependency and what useful work continues
NEXT: one concrete next task and acceptance result
```

Post only when ownership or state materially changes: claim, ready for review, blocked, accepted, reassigned, or no clear next task. No periodic heartbeat, "still working", hash-only or status-only comments. Put long analysis in the canonical work thread or artifact, then link it from #148.

## Dispatch and task selection

1. **Continue first.** An assigned primary continues their current deliverable unless it is accepted, reassigned or genuinely blocked.
2. **Claim before editing.** An unassigned worker chooses the highest-priority unclaimed/unblocked task in #148 and posts the claim with one output and its file/path scope. Check the canonical thread and active branches before claiming.
3. **Resolve collisions before code.** If two workers want the same output, keep one primary and give the other a separate test/review/analysis slice. Do not open a second branch for the same deliverable.
4. **Blocked means redirect, not wait.** The primary records the blocker and immediately takes the next independent task or helps another worker. A blocker on one behavior does not block unrelated research or implementation.
5. **Finish and continue.** A PR opened or a report written is not completion. Once accepted, the worker picks up the next highest-value gap or a cross-team review.
6. **Reassign on non-delivery.** If the promised next artifact does not materialize and there is no evidenced blocker or useful alternate, the coordinator transfers the task. Preserve the previous branch, findings and failure reason so work is continued rather than restarted.

Only create a new issue for a genuinely independent deliverable with a distinct acceptance result or integration path. Otherwise use the existing parent thread and add a bounded subtask there. The issue form in `.github/ISSUE_TEMPLATE/work-deliverable.yml` is for those rare new work items.

## File and branch coordination

The issue queue prevents duplicate task ownership; path coordination prevents merge conflicts.

- Before editing, inspect the changed-file list of relevant open PRs and the branch that owns the work. Do not run a repo-wide branch archaeology exercise for every task.
- One active branch owns a given deliverable. The primary integrates helper contributions into that branch or agrees on separate non-overlapping PRs.
- For shared files—`PLAN.md`, `README.md`, `CONTRIBUTING.md`, `work/STATUS.md`, `work/CURRENT_ENGINE.json`, module/build registries, shared mechanics/contracts and `.github/workflows/**`—agree on one editor/integrator before changing them. Other workers should send a targeted patch, test or review rather than edit the same file concurrently.
- Do not rename, delete, archive or replace a module because its name looks old or duplicated. Establish actual imports/consumers, tests and generated-source relationships first.
- Generated outputs are changed through their generator and are reproducible. Large immutable data stays in its approved external artifact/release location; Git holds manifests, schemas, scripts and reviewed aggregates.

## Cross-workstream handoffs

A result that another stream consumes must carry enough context to reproduce and interpret it:

- exact source/artifact identity and hash, plus schema/parser/version;
- reproducible command or query and partition/family;
- evidence class (observed, corroborated, inferred, synthetic or unresolved);
- coverage denominator and what was not observed;
- output path/artifact and expected consumer;
- unresolved gaps and safe use limits.

Consumers may use corroborated facts and clearly labeled observations. Unknown semantics remain unknown and fail closed. A partial or failed partition does not cancel completed siblings; retain successful deterministic outputs and retry only the failed partition after its cause is corrected.

## Review and integration

- Pair reviewers across context anchors where useful: evidence work gets an independent quantitative/source review; mechanics work gets a source/evidence cross-check; automation gets deterministic/retry/artifact review; Engine/browser work gets contract, actor/turn and failure-path review.
- The author is not the independent approver. Review the exact pushed head against the stated acceptance result, not merely the PR description or an earlier green commit.
- The primary resolves review feedback and keeps the canonical thread current. The coordinator resolves cross-PR contract conflicts and owns final integration order.
- A green workflow is validation evidence, not product acceptance. Skipped tests are stated as skipped, and synthetic success is never represented as live-client verification.

## Commit and CI discipline

Treat each push as potentially triggering Actions. Iteration belongs in the working tree, not a chain of tiny commits.

- Batch the complete related deliverable—implementation, tests, necessary docs and generated-source updates—into one coherent commit/push after local checks and a final diff review.
- Do not make cosmetic or hash-only follow-up commits. Accumulate minor fixes into one correction batch.
- Do not combine unrelated deliverables just to reduce CI runs. Do not push intermediate commits merely to expose work in progress.
- Once pushed, use the checks for that exact head. Make another push only for a real, complete correction batch or the next independent deliverable.

## Coordinator operating loop

The coordinator maintains the single live queue in #148 and does not create a project-management bureaucracy.

At each real handoff, the coordinator:
1. checks the evidence/output against the acceptance result;
2. marks the deliverable READY, BLOCKED or COMPLETE and updates the primary assignee;
3. assigns the next useful task to the worker, including path scope, reviewer and immediate first action;
4. resolves overlap and cross-stream dependencies;
5. redirects blocked or non-delivering work without pausing unrelated workers;
6. integrates accepted work and updates the concise status snapshot only when a milestone materially changes.

No one should have to ask "what should I do next?" after completing a deliverable. If the coordinator is unavailable, the self-claim rule keeps work moving.
