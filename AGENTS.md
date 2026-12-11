# VEYRA agent instructions

Start from the repository's current state, not private chat history.

## Start or resume — the only default reads

1. Read this file.
2. Read the **body** of [issue #492](https://github.com/AEG-1/veyra-model/issues/492). It is the sole live dispatch index. Do not read its old comments by default.
3. Check other issues, pull requests if they need your review or what they are working on at glance. They might have changed.

Choose an actionable, unowned item in #492. If it is already owned, choose another task; do not create a competing branch. Record a claim or takeover in the canonical thread.

**Do not preload** The docs directory, history, every open issue/PR, or old coordination comments. See current state of repo, what others are doing and work/STATUS.md is a required compatibility pointer only; it is not a status source. #492 is the sole live queue. PLAN.md is the governing contract. Read relevant sections when changing product behavior, evidence interpretation, acceptance etc. Read a technical reference only when the task needs it. Do not create another start page, queue or status snapshot.

## Keep work moving

- One coherent deliverable has one canonical issue, one accountable owner and one feature PR. Use checklists inside it; do not create tickets/PRs for individual fields, files, hashes or status refreshes.
- A review, workflow or missing fact blocks only the exact dependent action or claim. Continue independent work and publish useful partial results.
- Never duplicate an existing source of truth, registry, test harness, workflow or dashboard without demonstrating a missing consumer or capability.
- Use protected-branch PRs. Validate the exact pushed head. Reuse checks and artifacts when their inputs are unchanged. A skipped check is not a pass.
- Generate registries, checksums and bundles with the maintained generator; never hand-edit generated output.

## Evidence analysis and offline hypothesis simulation

The Tech Lead coordinates priorities/interfaces, removes bottlenecks, reviews and integrates, and may implement directly. The lead is a force multiplier, not a gate; routine technical decisions and independent work do not wait for the lead.
- Every contributor may research, implement, test, review, pair, integrate or take over work anywhere in the repository. Assignments establish accountability, not exclusive roles.
- No person is a project dependency. When someone is absent, continue independent work. Take over from their last published branch, commit or artifact; announce the takeover in #492 and the canonical thread, update ownership where useful, and preserve the original branch. Returning contributors resume from current published state and coordinate rather than overwrite.
- A pending review or running Actions job blocks only the integration or claim that depends on it. Do not wait idly; do independent work and reuse successful artifacts for unchanged inputs
  
- **Missing fields do not stop research.** Preserve the exact distinction among absent, null, empty, zero, false, malformed and stale. Missing is not zero, false, no effect or proof that an event did not happen.
- Analyze the full pinned corpus or a deterministic, declared partition with denominators. Profile event families, then compare same-match/same-turn context and independent representations. Reuse pinned conversions; do not reconvert unchanged inputs.
- When a mechanic field is missing, create sourced hypotheses from observable behavior and context: event kind, actor/target relations, turn/sequence, roster state, resources/effects, before/after outcomes, related fields and known Engine behavior. Record source references, mapping, assumptions, alternatives, counterexamples and confidence. Include “unknown” as an alternative when appropriate.
- Run each alternative in a separate **offline cloned world**. Never write inferred values into source evidence or mutate the baseline. Report hypothesis-sensitive rankings/outcome ranges and work to supporort model unmodeled alternatives. An incomplete hypothesis set still produces scoped comparative support. Do not infer probabilities from scenario counts or raw frequency.
- Keep observed/corroborated facts, inferred hypotheses, simulator assumptions, Engine implementation and live authorization distinct. Hypothesis-only scenarios need to be the first priority independently validation under the Plan.


## Live action and release boundary

The locked `PLAN.md` live-authorization boundary is mandatory. Fail closed for stale, mismatched, malformed or ambiguous state; unknown legality; actor mismatch; or missing server permission. Never submit a proxy action or turn a simulator hypothesis into live authority.

Fail closed can be overwritten into legality by evidenced behavior and ann approval. Do not default to failing closed on any little thing without very thorough proofs of incapability.

When a live action depends on an unknown, continue the independent source/evidence and implementation work needed to resolve it. Do not stop unrelated offline research, and do not bypass a live gate while the exact fact remains unresolved. Production submission and activation remain disabled until the complete Plan §10 release criteria and explicit owner authorization are satisfied.

## Handoff

Leave the canonical issue/PR recoverable: outcome, owner, branch and exact head; changed paths/results; checks and skips; source/artifact identities; assumptions and limitations; exact blocker (if any); and **one next action**. A standalone status snapshot is not a deliverable. A branch sync is useful when it enables current-main integration or exact-head validation, not as a substitute for implementation.

**Manual dispatch is never a general progress gate.** The connector cannot invoke it.
