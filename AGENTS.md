# VEYRA agent landing page

This is the contributor start point. `PLAN.md` defines the product finish line and release authority; issue [#492](https://github.com/AEG-1/veyra-model/issues/492) is the live priority/ownership index; each substantive workstream uses its existing canonical issue and PR. GitHub is the shared project memory, not private chat history.

## Start with the live work

1. Read this file and the body of [#492](https://github.com/AEG-1/veyra-model/issues/492).
2. Open the current canonical issue/PR for the work you are taking on. Check its body, current branch/head, latest meaningful review and relevant CI/artifacts; do not preload its entire comment history.
3. Read the relevant product requirements in `PLAN.md`, then inspect the actual source, tests, data and consumers needed to make progress.

Do not bulk-load the full Plan, `docs/`, old issue threads, repository trees or generated audits. Search for the exact mechanic, symbol, file or acceptance gap and open only the useful ranges. `docs/` is an evidence/reference library, not a worker reading assignment. `work/STATUS.md` is a compatibility pointer; #492 owns current priorities.

## Every contributor researches and implements

- There are no exclusive silos or fixed role boundaries. Every contributor may investigate game behavior, analyze historical/current evidence, infer mechanics, design models, change the Engine/runtime/training/browser product, write tests, integrate work and review others' results. The initial issue or assigned slice is a starting point, not a limit.
- Contribute at the right scale for the work. A coherent contribution may be a small bug fix, test, documentation clarification, cleanup or unblocker; it may also be a major product capability or multi-area integration. There is no minimum task size, and no contributor is confined to a narrow assignment. Product priorities describe the larger outcomes; task scope describes the concrete slice a contributor chooses to move one of them. A worker may take ownership of an unowned major gap and drive it end-to-end, or choose a smaller task when that is the most useful contribution. Do not over-split major work into artificial microtickets, and do not dismiss small work simply because it is not itself a major product outcome. Connect research to implementation: use results to change the maintained mechanic/model, its real consumer, regression tests and required data/contract/build integration where that is the right next step.
- When a slice is complete, choose the next useful work using urgency, product leverage, dependencies, available evidence, risk and capacity. That may be a major capability gap, a modest engineering task, cleanup, an unblocker or a separate integration slice. Continue into adjacent work when it is unowned and actionable. The live dispatch communicates product priorities and ownership, not a minimum task size, a fixed role or a restriction to small assignments. A merged PR, closed issue, completed role or one successful test does not mean the product lane is finished.
- Do not wait for the Tech Lead, owner, reviewer, another agent or a new assignment to make routine engineering progress. Make ordinary technical decisions within the Plan, publish the work and ask only for a genuine product-direction or release-authorization decision.
- A blocker affects only the exact dependent behavior. While waiting for an input or review, implement independent mechanics, alternate models, tests, adapters, analysis or integration. Work from a published upstream branch/commit when useful; keep overlapping edits separated, then integrate. Do not let one blocked branch freeze the rest of the product.
- An absent or inactive contributor is not a dependency. Use their last published branch, commit, artifact and issue state; make one clear handoff request when useful, then take over the needed work without waiting for acknowledgement. Preserve their branch and work, state the takeover in the canonical thread, and keep moving. Returning contributors resume from current shared state.

## Deliver complete, coherent slices

- Distinguish the product workstream from the contribution slice. Major outcomes should remain visible and can be owned across multiple areas by one contributor or a coordinated group; they should not be reduced to a stream of one-file tickets. Small maintenance and quality tasks remain valid work when they fix a real issue or unblock a larger outcome.
- Group related code, mechanics, data/contracts and tests into a capability-level change. Prefer a complete end-to-end increment over one PR per file, field, skill, helper or checklist item. A PR may touch many files and should be as broad as needed to finish its coherent behavior; split only for genuinely independent work, separate ownership or a material review/safety boundary.
- Keep one accountable owner and one canonical PR for each coherent deliverable. Parallelize across non-overlapping responsibilities; coordinate before editing the same implementation surface. A PR is an integration boundary, not a quota or a reason to make work artificially small.
- Keep PR descriptions short and useful: explain the capability/result, important design decision, validation and remaining dependency. Do not write a file-by-file diary, reproduce every commit or describe every small edit. The code, tests and commit history contain implementation detail; the PR body is a handoff summary, not a substitute for doing the work.
- Use issue bodies for durable scope, acceptance, ownership and current product state. Add comments for substantive evidence, design decisions, reviews or handoffs—not repetitive progress pings. Update an existing summary instead of appending another status log.

## Model the game, then integrate the model

The game has rules whether or not the client exposes every rule as a named field. Inferring those rules is core product work, not a side exercise. Use observed behavior, event sequences, before/after state, formulas, repeated patterns, class/skill context, historical data and existing Engine mechanics to build the best explanatory game model. Implement useful inferred mechanics in the maintained mechanics/simulation path and make strategy, forecasts and action evaluation consume them; do not leave useful hypotheses stranded in docs or offline-only experiments.

When several explanations remain plausible, implement comparable alternatives, evaluate them against the same scenarios and use the stable conclusions plus conditional rankings in decisions. Keep the evidence basis and assumptions visible in research/evaluation results, but do not treat an inferred mechanic as inherently untrusted or block ordinary model development just because the server does not explicitly publish it. Scenario counts are not probabilities.

Keep the specific live-action requirements in `PLAN.md` intact: owner-account binding, own fresh turn, required team permission, supported candidate/target/eligibility rules, request identity, reconciliation, kill switch and release authorization. A mechanics hypothesis is model content; it does not itself grant account identity, server permission or action-submission authority. Apply a hold only to the exact live action whose required eligibility/authorization cannot be established, not to unrelated forecasting, simulation or strategic progress.

## Verify execution surfaces and connector capabilities

- Before making automation, integration or a handoff depend on an external operation, verify that the responsible worker's actual tool/connector exposes that operation and has the required permission. Repository access or read access to an API resource does not imply that the connector can invoke every write/action endpoint; for example, a GitHub connector may inspect Actions runs without exposing manual workflow dispatch.
- Do not create a hidden dependency on an unavailable connector operation or build a speculative workaround around an unverified capability. Prefer an existing, verified execution path; otherwise record the exact missing operation, required tool/permission and owner handoff, then continue independent work.
- Treat connector limits as execution-surface constraints, not product or architecture limits. Do not reject useful product capabilities solely because one connector cannot exercise them; verify another authorized path before claiming end-to-end completion.

## Architecture, names and day-to-day engineering

- Extend the maintained implementation and shared contracts. Avoid parallel providers, duplicated rule definitions and new framework/registry layers without a demonstrated need.
- Name active modules by their responsibility, not the research run, ticket, Plan or implementation sequence that introduced them. Remove `rNNN`, `researchNNN` and `plan07` from ordinary active source filenames when the number is only provenance. Keep version IDs where they identify an immutable model, protocol, dataset, seed manifest, benchmark or historical evidence artifact. Retain those IDs in metadata and test provenance where needed.
- When a source module is renamed or consolidated, update every real import/path consumer, test, workflow, documentation reference, module registry and checksum through the maintained generator. Do not leave compatibility aliases or dead fragments merely to preserve old filenames.
- Keep comments that explain invariants, non-obvious behavior or important game mechanics. Remove stale chronology, duplicated instructions and comments that merely narrate the next line.
- Keep credentials/session tokens out of source and logs, and follow the existing approval rule for external publication of historical datasets. Ordinary internal research, aggregate analysis and mechanics implementation continue within the current permissions; data-handling checks are not a generic reason to stop unrelated work.
- Use the maintained source/build generators; do not hand-edit generated bundles. Run focused regression tests and the relevant exact-head checks after the coherent change settles. Reuse successful checks for unchanged inputs. A skipped job is not a pass; report it as not applicable, not run or blocked as appropriate.

## Context and handoff

Keep shared context focused on the current mechanic/model, implementation, useful evidence, decisions and genuine blockers. Do not dump per-file narration or comment history into #492. The hourly retention job trims repetitive history on active work threads while preserving current and explicitly linked information. Add `<!-- veyra-dispatch-keep -->` to a durable decision/evidence comment that must remain preserved even when it is not linked from an issue body. Update the canonical issue body when durable scope, ownership, dependency or product state changes.

The product remains in progress until the full `PLAN.md` acceptance criteria are met. Keep moving across research, mechanics, Engine, training, runtime and browser integration until no independent actionable work remains; never call a narrow work package the finish line.
