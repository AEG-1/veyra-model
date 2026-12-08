# VEYRA agent instructions

Start or resume here. The repository is the durable project context; private chat history is not.

## Authority and live context

- `PLAN.md` is the sole authority for the product objective, required outcomes, acceptance criteria, evidence boundaries and safety. Do not revive archived or superseded plans.
- [Issue #148](https://github.com/AEG-1/veyra-model/issues/148) is the single live dispatch queue. The canonical issue/PR for a deliverable holds its implementation detail. `work/STATUS.md` is a milestone snapshot, not another queue.
- Current ownership, contributor availability and task focus are live GitHub state. Derive them from #148 and the relevant current issue/PR, branch head and published artifacts. Do not rely on a username-to-job mapping, a previous chat, or a stale assignment in a prompt.
- At startup, read this file and the governing Plan, then inspect the current dispatch entry and only the task's relevant files, changed paths, checks and outputs. Avoid rereading unrelated comment history or auditing every branch on every continuation.

- Tech lead can start a new dispatch queue to replace 148 if previous becomes too cluttered.

## Roles and collaboration

- The Tech Lead coordinates priorities/interfaces, removes bottlenecks, reviews and integrates, and may implement directly. The lead is a force multiplier—not a task-start, assignment, context-recovery or per-commit approval gate.
- Every contributor may research, implement, test, review, pair, integrate or take over work anywhere in the repository. Starting focus areas and issue assignments establish accountability, not exclusive roles or permanent jobs.
- Routine work and independent streams proceed without waiting for the Tech Lead. If the lead is unavailable, any available contributor may perform the temporary coordination needed to keep #148 current and work moving, while respecting the Plan's reserved owner decisions and safety boundaries.
- Keep one accountable primary and one canonical branch/PR per deliverable. Helpers may take distinct slices after agreeing on output and paths; do not create competing implementations or edit the same paths concurrently.

## Absence and takeover — no person is a project dependency

- A person's absence must never block independent work. Continue every task that does not require that person's unpublished work, permission or decision.
- When a primary contributor is known to be offline, another available contributor may take over the needed deliverable immediately from its last published commit, branch or artifact. When availability is uncertain and the task is genuinely waiting on that person, make one clear handoff request; do not wait indefinitely for a reply or invent a timer/heartbeat requirement.
- Announce a takeover in #148 and the canonical task thread, identify the exact published head/artifact, and update the live assignee/primary owner where useful. Preserve the previous branch and its history. Never assume private notes or uncommitted changes are available.
- If the Tech Lead is unavailable, contributors self-dispatch from #148; no one waits for a replacement lead. Any available contributor can coordinate handoffs until the lead returns.
- Returning contributors resume from the current issue/PR, branch and artifacts. They do not reclaim a deliverable automatically or overwrite the replacement's work; coordinate a distinct slice or review.

## Claim, handoff and completion

- Continue an actionable in-progress deliverable first. Otherwise claim the highest-impact requirement that is unfulfilled, unowned and actionable under `PLAN.md`. Announce the primary, canonical thread, intended output/paths and acceptance check in #148 before editing.
- A blocked item blocks only its exact dependency. Record one concise sanitized reproduction, the missing fact and the next permitted alternative, then continue independent work or take another unblocked requirement. Do not repeat an unchanged blocked capture or analysis attempt.
- Post handoffs only on real transitions—claim, ready for review/integration, blocked, accepted completion, reassignment or no clear next task. No timed heartbeat, status-only commit or duplicate status ledger.
- A handoff states the canonical thread, branch and exact head, changed paths or artifact, reproducible command/query, relevant checks (including skips), limitations and one concrete next action.
- A code deliverable is shipped only when its intended behavior is implemented in the maintained path, relevant tests/checks pass, limitations are recorded and the PR is merged. A data deliverable needs reproducible output from the real pinned input with provenance, denominators and privacy-safe aggregates. A workflow run, draft PR, report or closed issue alone is not completion.
- Finishing a task or starting assignment is not finishing the project. Continue through the full `PLAN.md` acceptance checklist; project completion is defined only by its final acceptance section.

## Engineering and verification discipline

- Extend the existing source of truth and modular architecture. Inspect consumers and contracts before changing behavior; do not add a duplicate provider, registry, checker, framework or board without a demonstrated gap.
- Batch related changes into coherent commits. Run focused local checks and the relevant workflow once after the batch settles. Expand verification only when changed behavior, failure history or genuine risk warrants it; do not re-run everything for every intermediate edit.
- Before an expensive or live Actions run, know what new proof it should produce and what relevant input/code changed. Reuse successful artifacts for unchanged inputs. A skipped job is not a pass or a real-data result.
- Respect protected-branch rules and use PRs for protected `main`. Follow the live ruleset and the Plan's actual independent-review requirements; do not invent per-commit approval gates.
- Keep evidence classes distinct. Preserve missing, null, empty, zero, false, stale and malformed states; label observation, inference, synthetic assumptions and unknowns honestly.
- Safety and authorization rules are **product invariants, not a prohibition on engineering changes**. Freely inspect, repair, refactor, strengthen and test the code, workflows and controls that enforce them; improve reliability and make failures safer within the already-approved scope.
- Preserve credential secrecy, data minimization, the approved capture scope, own-account/own-turn checks, server permissions, idempotency, kill switch and rollback. Never bypass a control, expose credentials/private data, widen actor/page/permission scope, submit a live action or activate production by inference.
- Only owner-controlled decisions—product objective/required outcomes, controlled actor or permission boundary, expansion of live authorization, and production activation—require explicit owner direction. When implementation evidence suggests one of these boundaries should change, explain the evidence and propose the smallest justified change; do not silently cross it. Do not treat ordinary technical improvements as owner-only decisions.
- On resume, check relevant issue/PR comments and outstanding review requests, including requests for your review; address substantive feedback while independent work continues.
- Treat a missing tool operation as an engineering constraint, not an automatic permission blocker: use another supported API/interface, local Git/CLI route, existing workflow, or a small automation improvement within current authority. Escalate only when the service returns a real access denial or the next step crosses an owner-controlled boundary; identify the exact missing permission and request the smallest needed change. Preserve security controls and protected-main integration.
- A running Actions job is not a wait state. Launch it only for needed new proof, then keep building, researching, testing, reviewing or helping on every independent task. Do not repeatedly poll/re-dispatch or rerun unchanged input/head; inspect the result when it completes or reports a real failure, and retry only corrected failed work.
