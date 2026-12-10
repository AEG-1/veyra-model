# Contributing to VEYRA

Start with [AGENTS.md](AGENTS.md) for the team's working arrangement and [PLAN.md](PLAN.md) for product scope, priorities, evidence and safety. Use [docs/REPOSITORY_LAYOUT.md](docs/REPOSITORY_LAYOUT.md) for the current domain/folder responsibilities and naming conventions; use the generated consumer audit before moving or removing paths. [Issue #492](https://github.com/AEG-1/veyra-model/issues/492) is the only shared dispatch queue. Keep technical detail in the relevant issue or PR.

## Engineering

- Inspect the current implementation, consumers and relevant open PRs before changing behavior. Extend the existing source of truth; do not add duplicate providers or registries without a demonstrated need.
- Add focused tests for changed behavior, including negative and boundary cases. Validate the exact pushed head; a skipped job is not a pass. Data-analysis deliverables require an actual pinned-artifact result, not only synthetic tests.
- For research/data work, provide a reproducible script or query, source/artifact identity, useful denominators and sanitized outputs. Preserve unknowns instead of guessing.
- Generate build outputs through the project's generator. Do not hand-edit generated files or rerun expensive jobs for unchanged inputs.
- Make related changes together and push one coherent deliverable to its canonical feature branch when permissions allow; never push directly to protected `main`.
- The current main ruleset requires a PR and two status checks but zero approving reviews. Do not create an approval gate for every feature-branch commit; request meaningful review at the coherent deliverable boundary. Re-check the live ruleset if GitHub reports a real rejection or policy change.
- A ticket is complete only against its scoped Plan requirements and concrete evidence. After it is accepted, continue to the next unfulfilled, unowned requirement; do not stop at the initial role ticket.

## Evidence and safety

- Separate current controlled-actor state, server outcomes, spectator observations, historical data, Engine reconstructions and synthetic fixtures.
- Do not treat historical frequency as legality or probability, or human choices as optimal-action labels.
- Preserve absent, null, empty, zero, false, stale and malformed as different states. Unknown timestamps, cursors, permissions and mechanic semantics remain unknown until evidenced.
- Never expose credentials, cookies, authorization/CSRF material, raw private-state values or unnecessary player/account identifiers.
- Preserve own-account, own-turn, server-permission, idempotency, kill-switch and rollback boundaries. Do not submit live actions or activate production outside the explicit Plan/release authorization.

A PR should state its outcome, canonical work thread, important changes, exact validation and remaining limitations.
