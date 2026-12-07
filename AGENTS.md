# VEYRA agent instructions

Start or resume here.

- `PLAN.md` controls the product finish line, acceptance criteria, priorities, evidence and safety. [Issue #148](https://github.com/AEG-1/veyra-model/issues/148) is the one live dispatch queue; the relevant issue/PR contains deliverable detail. `work/STATUS.md` is a milestone snapshot, not another queue.
- Use [`AGENT_PROMPTS.md`](AGENT_PROMPTS.md): one first-use prompt and one reusable continuation prompt per role. After the first prompt, keep using that role's same continuation prompt; it rebuilds context from GitHub after a chat reset.
- The three role tickets are starting points, not permanent silos or the whole backlog. When one is accepted, follow the next-work loop in `PLAN.md` §5 and take the next unfulfilled, unowned requirement. Do not stop at the first ticket.
- At startup, inspect the current task body/head, relevant changed paths and exact checks/artifacts. Do not reread all old comments, audit every branch or repeat unrelated verification.
- AEG-1 is a Tech Lead and force multiplier, not a task-start, context, assignment or per-commit approval gate. Workers self-dispatch within the Plan and continue independently.
- A blocker affects only the exact dependent claim. Record an unchanged 403/no-form capture once; switch to independent Parquet, Engine, WPR, browser, tests or reliability work.
- Reuse Parquet artifact `16062205690` from run `47816824681` for aggregate-only internal analysis. The privacy receipt blocks public raw-data release, not minimized internal aggregates. Do not reconvert unchanged data; synthetic tests alone do not complete real-data claims.
- Batch related work, run focused checks after the batch settles and avoid repeated proof for every intermediate edit. Skipped, failed and not-applicable jobs are not interchangeable.
- Push coherent commits to the canonical feature branch when permissions allow; never push directly to protected `main`. The current main ruleset requires a PR and two status checks but zero approving reviews; do not invent an approval gate for every commit. Obtain substantive review at the appropriate deliverable boundary.
- Keep one primary owner and canonical branch per deliverable. Coordinate distinct helper slices; hand off from published commits/artifacts and preserve an unavailable worker's branch.
- Use only credentials, data, capture scope and live-action capabilities explicitly authorized by `PLAN.md` and the current protected workflow. Do not expand actor/page permissions, submit live actions or activate production by inference.
