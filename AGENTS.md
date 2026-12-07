# VEYRA agent instructions

Start here whenever you begin or resume repository work.

## Where the truth lives

- [PLAN.md](PLAN.md): product goal, priorities, evidence rules, safety and completion criteria.
- [Issue #148](https://github.com/AEG-1/veyra-model/issues/148): who is doing what and the next unowned work.
- The relevant issue or PR: task detail, evidence, branch and review.
- [work/STATUS.md](work/STATUS.md): occasional milestone snapshot, not another task queue.

Read the Plan sections relevant to your task; do not reread the whole repository at every start. Do not treat old comments, archived branches or an unmerged plan as current instructions.

## How to work

1. Continue your existing primary task first. Check its thread and relevant open PRs/changed paths; do not do a repo-wide branch-history audit every time you start.
2. If you have no clear task, take the highest-value unowned item from #148. Leave a short claim comment before editing. Do not wait for AEG-1 to assign it.
3. Each deliverable has one primary owner and one canonical branch/PR. Helpers are welcome; agree on a distinct output before editing the same files. Context anchors are not silos.
4. If blocked, keep working on an independent task. If someone is unavailable, continue independent work or take over from their last published commit/artifact; preserve their branch and leave a short note. Never wait for private or uncommitted context.
5. AEG-1 is Tech Lead and helps coordinate, review, integrate and implement. The lead is not an approval gate. The team keeps moving when the lead is away; when anyone returns, they resume from #148 and the actual repository state.
6. Deliver working code/tests or reproducible evidence/analysis. Do not substitute status comments, plans, TODOs or a report for the requested implementation.
7. Batch related changes into one coherent commit/push after local checks. Avoid micro-commits and duplicate CI runs; do not bundle unrelated work to save a run.

Use only credentials, data, account permissions and live-action capabilities explicitly allowed by PLAN.md.