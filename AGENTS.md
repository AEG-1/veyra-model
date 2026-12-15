# VEYRA contributor guide

This is the contributor start point. PLAN.md defines product acceptance and release authority; #492 is the stable priority/ownership index; canonical issues hold workstream scope and acceptance. GitHub branches, PR checks and reviews are the live implementation record.

## Start with the relevant work

1. Read this guide and the #492 dispatch index.
2. Open the canonical issue and implementation PR for the work you are taking on. Check the current branch, latest review and required checks.
3. Read only the relevant PLAN.md sections, source files, tests, data and consumers.

Do not preload full issue histories, docs/, repository trees or generated audits. Search for the exact mechanic, symbol or acceptance gap. docs/ is an evidence library, not a reading assignment. work/STATUS.md is a compatibility pointer; #492 owns current priorities.

## Product method: infer, implement, compare

- The game has mechanics whether or not the client exposes every rule as a named field. Use logs, before/after state, event sequences, formulas, historical patterns, actor/target/skill context and matching actor-specific profile/loadout evidence to build the best model.
- Separate observations, deterministic derivations, hypotheses and unknowns. Never substitute another actor's values, a global default or zero for missing evidence.
- When explanations remain plausible, implement bounded alternatives and compare them on the same starting state and verified own-action set. Report conditional results or robust rankings when probabilities are not calibrated; scenario counts are not probabilities.
- Missing server proof for an inferred mechanic is not a reason to stop research, Engine work, simulation, forecasts or conditional rankings. Integrate useful mechanics into the maintained Engine and real consumers rather than leaving them in docs or offline experiments.
- An operation is blocked only by a prerequisite that the Plan or canonical issue makes mandatory. Apply a hold only to the dependent operation; keep independent work moving.

## Work at capability scale

- There are no fixed role silos. Research, mechanics, Engine, runtime, browser, tests, integration and reviews are open to every contributor.
- Choose the next useful task from product leverage, urgency, dependencies, evidence and capacity. Do not wait for a new assignment or optional acknowledgement when an independent task is actionable.
- Group related behavior, contracts, data and tests into a coherent end-to-end change. Avoid artificial one-file, one-field, one-skill or checklist PRs. Use one accountable owner and one canonical PR per deliverable; split only for independent work, distinct ownership or a material safety/review boundary.
- Never create a [VALIDATION ONLY] carrier PR just to run CI. Required checks must run on the implementation PR's exact head; fix workflow triggers when necessary.
- Never create a [RESTACK ONLY] PR just to merge a parent into a child. Refresh the child branch directly with an ancestry-preserving Git operation, then validate the implementation PR. A genuine source conflict may justify a small integration change, not a source-less PR.
- PR descriptions state purpose, coherent scope, important design choices, validation approach and remaining dependency. Do not copy the commit diary, file inventory, head SHA or repeated CI run list into the description. GitHub shows the current head and checks.
- Keep comments for material findings, decisions, review requests and handoffs. Do not post per-push, per-commit or per-green-run updates. Update an existing summary in place rather than appending a new status report.
- Issue bodies are stable contracts: scope, owner, acceptance, durable decisions and the one current material blocker. Do not append chronology. Change them only when one of those facts materially changes; routine implementation progress belongs in commits and PR checks.
- #492 is a stable dispatch map, not a scratchpad. Its single marked status comment is updated in place only when cross-workstream priorities, ownership, dependencies or release state materially change—not for every code push, head SHA or CI result.

## Live-action, privacy and release boundaries

- A model hypothesis does not create a legal candidate, target, account identity, permission or action-submission authority. Opponent actions exist only inside cloned simulations.
- Before a live write, independently establish the authenticated owner account, fresh own turn, candidate and target eligibility, permission, request identity, safe transport and outcome reconciliation. Missing proof holds only that write, not offline modeling.
- Never use unauthorized private-state access to populate an opponent profile. Preserve observed-versus-inferred provenance and decision-time cutoffs.
- Keep Gate 0, protected training data/runs, model selection/calibration, production submission, activation and release behind their explicit owner approvals. A diagnostic pass or synthetic result is not an accepted receipt or authorization.

## Engineering discipline

- Extend maintained modules and shared contracts. Avoid parallel providers, duplicated registries and new frameworks without demonstrated need.
- Name modules for responsibility, not the ticket or sequence that introduced them. Retain version identifiers only where they identify immutable models, protocols, datasets, manifests or historical evidence.
- When sources move, update real consumers, tests and workflows through the maintained generators. Never hand-edit generated bundles or generated provenance.
- config/engine-module-inventory.json is the durable Engine module-path inventory. Registries, checksums, output sizes/hashes and dist/ artifacts are generated views; refresh through npm run build:refresh or exact-head CI. Do not create routine hash-sync commits.
- Preserve comments that explain invariants or non-obvious mechanics; remove stale chronology and narration. Keep credentials and session tokens out of source and logs.
- Verify actual connector permissions before making a workflow depend on an external write/action. A read-capable connector may not expose dispatch, deletion or other mutations. Treat connector limits as execution constraints, not product architecture limits.
- Run focused regressions and the relevant exact-head checks after the coherent change settles. Reuse successful checks for unchanged inputs. A skipped check is not a pass.

## Comment retention

The scheduled workflow discovers **all open repository issues and PRs dynamically**; do not add or maintain an issue-number allowlist. Closed threads remain archives. It keeps at most six ordinary comments per active thread and at most two per contributor, while preserving comments linked from any open issue/PR body, records with unknown authors or unparseable timestamps, and the single #492 snapshot carrying both <!-- veyra-current-state --> and <!-- veyra-dispatch-keep -->. Do not use those markers on ordinary task comments.

The product remains in progress until the full PLAN.md acceptance criteria are met. A merged PR, closed issue, completed slice or passing test is not the finish line.
