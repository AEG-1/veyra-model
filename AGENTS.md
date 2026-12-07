# VEYRA agent instructions

Start or resume here.

- `PLAN.md` controls product objective, priorities, evidence and safety. [Issue #148](https://github.com/AEG-1/veyra-model/issues/148) is the only shared dispatch queue; the relevant issue/PR holds task detail. `work/STATUS.md` is a milestone snapshot, not another queue.
- Continue your current deliverable first. Check its current issue/PR body and relevant changed paths; do not reread the entire comment history or audit every branch at each start.
- Primary focuses are not silos. Help another lane or take the next unblocked item from #148. No worker waits for AEG-1 to assign routine work, and no one depends on private or uncommitted context.
- A blocker affects only the exact dependent claim. Do not keep changing one line and rerunning an unchanged live capture route. Record an unchanged 403/no-form result once, then switch to independent Parquet, Engine, WPR, browser or reliability work.
- Reuse Parquet artifact `16062205690` from run `47816824681` for aggregate-only internal analysis. The privacy receipt blocks public raw-data release, not minimized internal aggregates. #248 owns matches/logs; #252 owns turns/raw/misc. Do not reconvert unchanged data. Synthetic tests alone do not complete a real-data deliverable.
- Before Actions, state the new proof/artifact expected, run local checks, and batch related changes into one coherent push. A skipped job is `NOT_APPLICABLE` only for unchanged inputs; it is not a pass or completion.
- Keep one primary owner and canonical branch per deliverable. Coordinate distinct helper outputs; take over only from published commits/artifacts and preserve the original branch.
- Deliver working code/tests or reproducible results from the actual approved evidence, not status-only reports. Reuse existing modules/contracts; add a new registry, workflow or framework only for a demonstrated gap.
- Use only credentials, data, capture scope and live-action capabilities explicitly authorized by `PLAN.md` and the current protected workflow. Do not expand actor/page permissions, submit live actions or activate production by inference.
