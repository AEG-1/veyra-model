# VEYRA agent instructions

Start or resume from repository state, not private chat history.

## Authority and entry points

- `PLAN.md` is the sole authority for product objective, required outcomes, acceptance criteria, evidence boundaries and safety. Do not revive archived or superseded plans.
- [Issue #492](https://github.com/AEG-1/veyra-model/issues/492) is the single live dispatch queue. The canonical issue/PR for a deliverable holds its technical detail. `work/STATUS.md` is a milestone snapshot, not another queue.
- Current ownership, availability and work focus are live GitHub state. Derive them from #492 and the relevant issue/PR, branch head and published artifacts; never infer permanent jobs from usernames or stale prompts.
- Use [CONTRIBUTING.md](CONTRIBUTING.md) for repository conventions, [docs/REPOSITORY_LAYOUT.md](docs/REPOSITORY_LAYOUT.md) for current folder responsibilities/consumer-audit practice, and [docs/ENGINE_AND_SOURCE_CONTRACT.md](docs/ENGINE_AND_SOURCE_CONTRACT.md) for the shared Engine/source contract.

## Start or resume work

1. Read this file and the current `PLAN.md`.
2. Read the latest #492 body and recent coordination comments. Treat `work/STATUS.md` as a potentially stale snapshot; verify relevant claims against main, the canonical issue/PR and Actions.
3. Continue an actionable in-progress deliverable first. Otherwise select the highest-impact unfulfilled, unowned and actionable Plan requirement.
4. Before editing, inspect the canonical issue/PR, current owner/claim, base/head, changed paths, latest comments, review requests, exact-head checks and existing artifacts. Do not repeat unrelated archaeology or compete over claimed files; take a distinct slice or coordinate a takeover.
5. Record only a real state transition in #492 and the canonical work thread. Continue every independent task while a review or workflow is pending.

## Work and state model

- Keep one accountable primary owner, one canonical issue and one feature branch/PR per coherent deliverable. Helpers may contribute distinct outputs or file sets.
- Create a child issue only when it has an independent owner, output, consumer, data-access boundary or acceptance condition. Use checklists for steps within a deliverable; do not create an issue or PR per field, file, hash, status refresh or one-line test.
- Each canonical issue should make its state recoverable: outcome and acceptance; owner; parent/dependencies; exact source/artifact and branch/head; completed and remaining work; blocker and its next permitted alternative; next action; prohibited scope.
- Use explicit states: `NOT_STARTED`, `IN_PROGRESS`, `BLOCKED` (only the exact dependency), `AWAITING_REVIEW`, `READY_TO_INTEGRATE`, and `ACCEPTED`. For evidence work, distinguish `NOT_RUN` and `NOT_QUALIFIED`. Change state only when evidence or ownership actually changes.
- Every handoff identifies the canonical thread, owner, branch and exact head, changed paths/output, inputs and artifact identities, checks (including skips), limitations, acceptance check and one next action.
- A code deliverable is complete only when intended behavior is in the maintained path, relevant checks pass, limitations are recorded and the PR is merged. A data deliverable needs reproducible results from the real pinned input, provenance, denominators and privacy-safe aggregates. An issue closure, report or green synthetic test alone is not completion.
- When an active work issue reaches 100 comments—or earlier when it mixes deliverables or current state is hard to recover—assess a clean continuation. Use the [work-package continuation template](https://github.com/AEG-1/veyra-model/issues/new?template=work-package-continuation.md). If justified, migrate only active work into one canonical issue: objective/acceptance, owner, exact branch/head, artifact/source identities, completed/open work, decisions, blockers/dependencies, next action and out-of-scope boundaries. Verify the new issue, update #492 and relevant links, then close the old discussion with a pointer. Treat 100 comments as a review trigger, not an issue-creation quota. Never close an issue whose ID/state is consumed by a workflow, release gate or other external control; preserve that record and migrate only its technical discussion.
- Do not create a parallel dispatch queue. If #492 itself ever needs replacement, migrate its contents and links as one coordinated change and leave exactly one canonical live queue.

## Collaboration and continuity

- The Tech Lead coordinates priorities/interfaces, removes bottlenecks, reviews and integrates, and may implement directly. The lead is a force multiplier, not a gate; routine technical decisions and independent work do not wait for the lead.
- Every contributor may research, implement, test, review, pair, integrate or take over work anywhere in the repository. Assignments establish accountability, not exclusive roles.
- No person is a project dependency. When someone is absent, continue independent work. Take over from their last published branch, commit or artifact; announce the takeover in #492 and the canonical thread, update ownership where useful, and preserve the original branch. Returning contributors resume from current published state and coordinate rather than overwrite.
- A pending review or running Actions job blocks only the integration or claim that depends on it. Do not wait idly; do independent work and reuse successful artifacts for unchanged inputs.

## Evidence analysis and hypothesis simulation

- **Do not stop research because one field is missing.** A missing `target`, applier, duration, multiplier, cursor or effect-ledger field means the source did not provide that field in that record. It does not mean zero, false, no effect, impossible, or “skip the match.” Preserve the exact missing/null/empty/zero/false/malformed distinction in the evidence table.
- Read and analyze the whole pinned artifact or a deterministic, declared partition with its denominator. Do not use a tiny handful of rows as the basis for a mechanics conclusion. Profile relevant event families and slices first, then trace same-match/same-turn context and compare independent representations. Reuse the pinned Parquet artifact; do not reconvert unchanged input.
- When direct fields are absent, derive **hypothesis inputs** only from identified observations and context: event kind, actor/target relations, turn/sequence context, roster state, resource/effect markers, before/after outcomes and the maintained Engine's known behavior. State the mapping and assumptions. Use multiple plausible alternatives (including “field remains unknown”) rather than silently choosing one default.
- Run each alternative as a separate offline scenario/world. Report which results are invariant, which depend on the hypothesis, and the range of possible outcomes. Apply hypothetical patches only to cloned simulator state. Do not mutate original evidence or turn raw frequency into a probability.
- Missing evidence is a **local research uncertainty**, not a project-wide blocker. Continue unrelated mechanics and produce partial, correctly scoped analyses. Mark a bounded hypothesis space incomplete but still publish its comparative results.
- Keep four paths distinct: (1) observed/corroborated evidence, (2) inferred hypothesis scenarios, (3) simulator implementation, and (4) live legal-action/transport authorization. Hypothesis candidates may inform offline development and sensitivity analysis; they never enter a verified R489 candidate receipt, live action list, production recommendation or qualification score unless independently promoted by the governing Plan.
- The phrase **fail closed** applies to live action authorization and irreversible/security-sensitive operations: owner account, fresh own turn, same-response identity, candidate legality, target/permission, idempotency, ambiguous-outcome reconciliation, kill switch, rollback and release/activation. Do not apply it as a blanket rule to historical analysis or offline simulation. If a live action depends on an unknown, withhold that action—not the whole analysis or unrelated supported actions.

## Repository root file roles

These root files are separate entry points with different consumers; do not combine them into a mega-file:
- `AGENTS.md` is the operating and evidence-work protocol used to resume engineering work.
- `CONTRIBUTING.md` is GitHub's human contributor entry point and links to the detailed operating rules here.
- `SECURITY.md` is GitHub's conventional security-reporting policy path; keep it at the repository root.
- `README.md` is the product overview and navigation page.
- `PLAN.md` is the governing product contract.
- `package.json` defines npm scripts/dependencies; `package-lock.json` is the separately generated, exact dependency-resolution graph used by `npm ci`. They cannot be merged into one JSON file.

## Engineering and verification

- Extend the existing source of truth and modular architecture. Inspect consumers and contracts before changing behavior; do not add a duplicate provider, registry, checker, framework or board without a demonstrated gap.
- Batch related changes into coherent commits. Run focused local checks and the relevant workflow once the batch settles; expand verification only for changed behavior or genuine risk.
- Validate the exact pushed head. A skipped job is not a pass. Before an expensive/live run, know what new proof it should produce; reuse successful results for unchanged code and data. Do not rerun or redispatch unchanged inputs.
- Respect protected-branch rules and use PRs for protected `main`. Generated outputs and manifests must come from the project's generator, never hand-edited.
- Keep evidence classes distinct: controlled-actor state, server outcomes, spectator observations, historical records, Engine reconstructions and synthetic assumptions are not interchangeable. Preserve missing, null, empty, zero, false, stale and malformed states. Label observation, corroboration, inference, synthetic-only and unresolved claims honestly.

## Security, authorization and tool limits

- Preserve credential secrecy, data minimization, the approved capture scope, own-account/own-turn checks, server permissions, idempotency, kill switch and rollback. Never bypass a control, expose private data, widen actor/page/permission scope, submit a live action or activate production by inference.
- Only owner-controlled decisions—product objective/required outcomes, controlled actor or permission boundaries, expansion of live authorization and production activation—require explicit owner direction. Ordinary technical improvements within approved scope do not.
- A missing GitHub operation is a capability limit, not a permission denial. Recheck the exposed tools in each context; never invent an operation, misuse rerun as dispatch, or claim a workflow ran without a returned run ID and verified result.
- **Manual dispatch is never a general progress gate.** If the connector cannot invoke `workflow_dispatch`, do not wait for it, mark the project blocked, or stop independent implementation, review, tests, documentation or other work. Continue every task and validation that can proceed through supported operations or workflow events. Record `NOT_DISPATCHED_TOOL_UNAVAILABLE` only against the exact run that cannot be started, including its workflow, ref and required inputs; that limitation does not block unrelated work.
- Keep a workflow manual-only when its existing security or authorization design requires a human trigger, especially for credentialed or live capture. Do not add automatic `push`/`pull_request` triggers, widen permissions, or weaken safety controls merely to work around a missing connector operation. When a materially changed and owner-authorized condition permits that capture, an authorized maintainer may use the approved trigger. Only that exact evidence run awaits its trigger; the workstream and all independent deliverables continue. A rerun operation can retry an eligible existing run but is never a substitute for `workflow_dispatch`.
- Project completion is defined only by the full `PLAN.md` final acceptance section.
