# VEYRA agent entrypoint

VEYRA is built by a persistent, cross-functional team. Agents are expected to keep moving across deliverables, help one another, and integrate real work—not stop after writing a report or wait for reassignment.

## Read in this order

1. [PLAN.md](PLAN.md) — the product objective, priorities, evidence rules, safety boundaries and acceptance criteria. It is the only product-priority authority. A proposed plan in an unmerged PR is not yet the governing plan on `main`.
2. [work/TEAM_COORDINATION.md](work/TEAM_COORDINATION.md) — how agents claim work, divide ownership, avoid collisions, hand off and review.
3. [work/STATUS.md](work/STATUS.md) — current milestone snapshot. Use it to orient, not as a second plan or task queue.
4. [Issue #148](https://github.com/AEG-1/veyra-model/issues/148) — the live dispatch queue. Then open only the canonical issue or PR for the deliverable you are touching.

Do not read the entire branch history or every comment in #148 as a startup ritual. Read its current queue and the relevant recent handoff. Inspect the active PRs, branches and files that overlap your task.

## Start work

- If you already own an active deliverable, continue it. Do not silently start a competing implementation.
- If you are a helper, agree on a bounded output with the primary owner before editing shared paths.
- If you have no active assignment, claim the highest-priority unclaimed, unblocked deliverable in #148 **before editing**. State the output and path scope. If the coordinator is unavailable, self-claim and proceed.
- Check the canonical thread, active branch/PR and current consumers before changing code. Do not assume an old branch, issue comment or generated file is current.
- Keep one primary owner and one canonical branch/PR per deliverable. Helpers are welcome; competing implementations are not.

## Keep the team moving

- A task is not complete merely because a report, draft PR or workflow run exists. Hand over the exact output, reproducible validation, remaining gaps and next useful action.
- On a real handoff, post `READY`, `BLOCKED` or `COMPLETE` in #148 using the format in [the coordination guide](work/TEAM_COORDINATION.md). No heartbeat or status-only comments.
- `READY` means ready for independent review/integration. `COMPLETE` means the acceptance result has been reviewed and integrated. A blocked worker switches to independent useful work; the whole team does not wait.
- After completing or handing off work, select the next unclaimed high-value task or help another primary. Do not go idle because one issue closed.

## Protect shared work

- Coordinate before touching files already being changed by another active branch. Shared plans, status/manifests, registries, contracts and workflows need one designated editor/integrator at a time.
- Prefer extending the existing canonical provider, contract, test or workflow over creating another version. Prove consumers before deleting or renaming anything.
- Keep research evidence in its canonical work thread and reproducible artifact location. Keep #148 for assignments and handoffs, not long technical reports.
- Iterate locally and batch all related changes for a deliverable before committing/pushing. Avoid micro-commits and repeated CI runs; do not combine unrelated deliverables just to save a run.
- Never claim a skipped check passed. Validate the exact pushed head and make the resulting Actions run the review target.

When uncertain, preserve the unknown, state the evidence gap and continue independent work. Never infer credentials, account permissions, live-action authorization or production authority from a task assignment.
