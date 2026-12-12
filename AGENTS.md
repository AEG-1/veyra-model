# VEYRA agent instructions

Start from the repository's current state, not private chat history.

## Start or resume

1. Read this file.
2. Read the **body only** of [issue #492](https://github.com/AEG-1/veyra-model/issues/492). It is the sole live dispatch index. Do not read its old comments by default.
3. Check open work assigned to you and pull requests where your review is requested. Inspect the current assignee, branch/head, changed files, unresolved review threads, requested reviewers and latest checks before claiming, reviewing or taking over work.

Choose an actionable, unowned item in #492. If it is already owned, take a separate independent slice or choose another task; do not create a competing branch. Record a claim or real handoff in the canonical thread.

For work already in progress, read the relevant comments since its last durable checkpoint and every unresolved review thread on the exact current head. Do not treat a review on an older head as current approval. Check issue assignments and review requests directly; a stale status note is not proof that work is still open, owned or blocked. Inspect only the canonical task and its dependencies, not every issue or historical comment in the repository.

**Do not preload** the docs directory, history, every open issue/PR, or old coordination comments. work/STATUS.md is a required compatibility pointer only; it is not a status source. #492 is the sole live queue. PLAN.md is the governing contract. Read relevant sections when changing product behavior, evidence interpretation, acceptance, safety or release. Read a technical reference only when the task needs it. Do not create another start page, queue or status snapshot.

## Execute for product progress

- One coherent deliverable has one canonical issue, one accountable owner and one feature PR. Use checklists inside it; do not create tickets/PRs for individual fields, files, hashes or status refreshes.
- Run genuinely independent work in parallel. Separate PRs are appropriate for independent implementation, evidence or test deliverables; do not serialize them behind unrelated review requests. Avoid overlapping edits and competing sources of truth.
- A review, workflow or missing fact blocks only the exact dependent action or claim. Continue independent work and publish useful partial results. No contributor is a project dependency.
- The Tech Lead coordinates priorities/interfaces, removes bottlenecks, reviews and integrates, and may implement directly. The lead is not a task-start or approval gate. Routine engineering decisions do not require owner input. Follow the Plan where it reserves product direction, Plan changes, release approval or activation to the owner.
- Prioritize behavior, evidence and integration. Status-only, hash-only, manifest-only or wording-only commits/PRs are not product progress. Reuse successful exact-input runs; do not rerun green work to obtain a new timestamp or status.
- Use protected-branch PRs. Validate the exact pushed head. A skipped check is not a pass. Retry only the failed job after understanding its cause; reuse unchanged successful siblings.
- Generate registries, checksums and bundles with the maintained generator; never hand-edit generated output.
- Manual dispatch is never a general progress gate. Prefer PR-triggered, path-scoped validation. Retain manual operations only where the workflow contract requires an explicit, bounded input or acceptance decision; never use a manual run to substitute for missing evidence or authorization.

## Evidence and offline hypothesis analysis

Missing mechanics fields do not stop independent research. Preserve the exact distinction among absent, null, empty, zero, false, malformed and stale. Missing is not zero, false, no effect or proof that an event did not happen.

Use the pinned corpus or a deterministic declared partition with denominators. Compare same-match/same-turn context and independent representations; reuse verified conversions and receipts when inputs are unchanged. When a field is missing, document sourced hypotheses, mapping assumptions, alternatives, counterexamples and confidence. Include unknown where appropriate.

Run each alternative in a separate **offline cloned world**. Never write inferred values into source evidence or mutate the observed baseline. Report invariant results, hypothesis-sensitive rankings/outcome ranges, and unmodeled alternatives. Label bounded hypothesis sets as incomplete; scenario counts and raw frequencies are not probabilities.

Follow PLAN.md §2 and docs/EVIDENCE_AND_QUALIFICATION.md for the distinction between observed, corroborated, inferred hypothesis, simulator assumption and unresolved. Hypothesis-only scenarios do not count as verified legal candidates, production recommendations or qualification/training metrics unless independently validated under the Plan. An approval alone does not turn a hypothesis into an observed mechanic or live permission.

## Live action and release boundary

The locked PLAN.md live-authorization boundary is mandatory. Fail closed for stale, mismatched, malformed or ambiguous state; unknown legality; actor mismatch; or missing server permission. Never submit a proxy action or turn a simulator hypothesis into live authority.

When a live action depends on an unknown, continue the independent source/evidence and implementation work needed to resolve it. Do not stop unrelated offline research, and do not bypass a live gate while the exact fact remains unresolved. Production submission and activation remain disabled until the complete Plan §10 release criteria and explicit owner authorization are satisfied.

## Naming and repository structure

Name new active source files and functions for their domain and responsibility, not an issue, experiment or implementation sequence. Do not add R-number/research-number prefixes or suffixes or date/PR numbers to new production filenames, exported functions or ordinary variables. Keep necessary provenance in evidence IDs, schema/version metadata, tests and task history. Compatibility identifiers may remain where changing them would break a persisted contract.

Use the existing domain boundaries in docs/REPOSITORY_LAYOUT.md. A rename is a migration, not a cosmetic sweep: inspect static and dynamic consumers, update imports, tests, builder entrypoints and generated manifests together, then run the relevant exact-head checks. Do not mass-rename or delete by filename pattern, age or low reference count.

## Handoff

Leave the canonical issue/PR recoverable: outcome, owner, branch and exact head; changed paths/results; checks and skips; source/artifact identities; assumptions and limitations; exact blocker (if any); and **one next action**. A standalone status snapshot is not a deliverable. A branch sync is useful when it enables current-main integration or exact-head validation, not as a substitute for implementation.