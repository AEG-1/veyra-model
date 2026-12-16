# VEYRA contributor guide

This is the contributor start point. PLAN.md defines product acceptance and release authority; #492 is the stable priority/ownership index; canonical issues hold workstream scope and acceptance. GitHub branches, PR checks and reviews are the live implementation record.

## Start with the relevant work

1. Read this guide and the #492 dispatch index.
2. Open the canonical issue and implementation PR for the work you are taking on. Check the current branch, latest review and required checks.
3. Read only the relevant PLAN.md sections, source files, tests, data and consumers.

Do not preload full issue histories, docs/, repository trees or generated audits. Search for the exact mechanic, symbol or acceptance gap. docs/ is an evidence library, not a reading assignment. #492 owns current priorities. work/ stores only machine-consumed engine/release state; do not add a second human status snapshot there.

## Product method: infer, implement, compare

- The game has mechanics whether or not the client exposes every rule as a named field. Use logs, before/after state, event sequences, formulas, historical patterns, actor/target/skill context and matching actor-specific profile/loadout evidence to build the best model.
- Separate observations, deterministic derivations, hypotheses and unknowns. Never substitute another actor's values, a global default or zero for missing evidence.
- When explanations remain plausible, implement bounded alternatives and compare them on the same starting state and verified own-action set. Report conditional results or robust rankings when probabilities are not calibrated; scenario counts are not probabilities.
- Missing server proof for an inferred mechanic is not a reason to stop research, Engine work, simulation, forecasts or conditional rankings. Integrate useful mechanics into the maintained Engine and real consumers rather than leaving them in docs or offline experiments.
- An operation is blocked only by a prerequisite that the Plan or canonical issue makes mandatory. Apply a hold only to the dependent operation; keep independent work moving.

## Work at capability scale

- There are no fixed role silos. Research, mechanics, Engine, runtime, browser, tests, integration and reviews are open to every contributor.
- Choose the next useful task from product leverage, urgency, dependencies, evidence and capacity. Do not wait for a new assignment or optional acknowledgement when an independent task is actionable.
- **Priority and escalation:** #492 is the single cross-workstream priority order and dependency map. The canonical issue owns workstream scope, accountable owner and acceptance; a PR priority label mirrors implementation/review urgency and is not a separate queue or source of product authority. When priorities, owners or dependencies materially change, update #492's existing marked snapshot comment in place.
- Use only `priority: critical` for an immediate product bottleneck or core capability whose delay materially blocks other work. The PR-label workflow reads the `<!-- veyra-priority: critical -->` marker and reconciles the visible label; keep them aligned. Do not use the legacy plain `critical` label, `[CRITICAL]` title prefixes or competing priority tags. Remove the marker when the bottleneck clears. Critical priority claims first review/debug/integration capacity, but never bypass parent-first integration, tests, independent review, Plan boundaries or merge controls.
- Critical work does not idle unrelated contributors. Continue independent tasks from their canonical issues; swarm the bottleneck only on disjoint slices with one owner per shared file/deliverable. Raise a real cross-workstream blocker through the existing handoff/snapshot comments rather than creating another status thread.
- Group related behavior, contracts, data and tests into a coherent end-to-end change. Avoid artificial one-file, one-field, one-skill or checklist PRs. Use one accountable owner and one canonical PR per deliverable; split only for independent work, distinct ownership or a material safety/review boundary.
- Use the `priority: critical` PR label sparingly for an immediate product bottleneck or core capability whose delay materially blocks other work. A critical PR gets first claim on available review, debugging and integration capacity; contributors should swarm around independent slices without duplicating edits or violating file ownership. Remove the label when the bottleneck is gone. It is a priority signal, never an approval or permission gate.
- Never create a [VALIDATION ONLY] carrier PR just to run CI. Required checks must run on the implementation PR's exact head; fix workflow triggers when necessary.
- Never create a [RESTACK ONLY] PR just to merge a parent into a child. Refresh the child branch directly with an ancestry-preserving Git operation, then validate the implementation PR. A genuine source conflict may justify a small integration change, not a source-less PR.
- PR descriptions state purpose, coherent scope, important design choices, validation approach and remaining dependency. Do not copy the commit diary, file inventory, head SHA or repeated CI run list into the description. GitHub shows the current head and checks.
- Keep comments for material findings, decisions, review requests and handoffs. Do not post per-push, per-commit or per-green-run updates. Update an existing summary in place rather than appending a new status report.
- Issue bodies are stable contracts: scope, accountable owner, acceptance and durable decisions. Do not append chronology or rewrite the body for routine progress. Each active canonical issue has one `Current handoff` link to a single `<!-- veyra-handoff -->` comment; update that comment in place when the next action or material blocker changes. The body link and scope remain stable. Routine implementation progress belongs in commits and PR checks.
- **Handoff ownership:** the worker accountable for the active workstream owns keeping its linked handoff comment accurate. When the next action, material blocker, decision or completed deliverable changes, edit that same comment in place. Do not post a replacement update comment, create a succession of status comments, or delete an older handoff and repost it. Do not manually delete prior technical/review history to make a thread look clean. The existing automatic retention policy may prune only ordinary, unlinked issue comments under its stated limits; linked handoffs and review/evidence are protected.
- **Tech Lead responsibility:** at dispatch, review and handoff checkpoints, verify each active canonical issue has exactly one working handoff link and that the linked comment reflects the current next action and blocker. Hold the accountable worker to updating it; correct the same comment in place when maintaining the handoff directly. Do not create a second Tech Lead status comment alongside the worker's handoff.
- **PR descriptions and discussions:** keep the PR body as a concise, stable implementation summary (purpose, coherent change, material design/validation boundary and real dependency). Do not apply issue-body chronology or rolling status treatment to every PR. Use GitHub Checks for CI state. Do not prune or clean up PR conversation comments, formal reviews or inline review threads. If a PR is itself the canonical workstream record, its one linked handoff comment follows the same in-place rule, but remains untouched by automatic retention.
- **Internal handoff content:** do not redact, anonymize or remove useful technical details from ordinary internal engineering comments on generic privacy grounds. This is a noise/coordination rule, not a privacy-sanitization task. Keep the separate source, account, security and external-publication constraints that genuinely apply to their respective data/actions.
- #492 is a stable dispatch map, not a scratchpad. Its single marked status comment is updated in place only when cross-workstream priorities, ownership, dependencies or release state materially change—not for every code push, head SHA or CI result.

## Live-action, privacy and release boundaries

- A model hypothesis does not create a legal candidate, target, account identity, permission or action-submission authority. Opponent actions exist only inside cloned simulations.
- Before a live write, independently establish the authenticated owner account, fresh own turn, candidate and target eligibility, permission, request identity, safe transport and outcome reconciliation. Missing proof holds only that write, not offline modeling.
- Never use unauthorized private-state access to populate an opponent profile. Preserve observed-versus-inferred provenance and decision-time cutoffs.
- Do not require owner approval for research, implementation, Engine integration, training runs, model selection, calibration, untouched confirmation, qualification checks or release preparation. Freeze each data split and protocol automatically from versioned inputs and exact digests; enforce one-way data access and report unsupported/under-sampled cells as NOT_QUALIFIED or NOT_RUN rather than inventing evidence. The sole owner decision is at the end: ACCEPT the exact qualified model/package for release, or RETURN it for more training and evaluation. No separate activation approval follows acceptance.
- Account identity, same-response own-turn state, server permissions, legal candidates, transport safety, privacy and kill-switch checks remain mandatory machine-enforced conditions. These are not discretionary owner gates. A model hypothesis cannot create a candidate or permission.

## Engineering discipline

- Extend maintained modules and shared contracts. Avoid parallel providers, duplicated registries and new frameworks without demonstrated need.
- Name modules for responsibility, not the ticket or sequence that introduced them. Retain version identifiers only where they identify immutable models, protocols, datasets, manifests or historical evidence.
- When sources move, update real consumers, tests and workflows through the maintained generators. Never hand-edit generated bundles or generated provenance.
- config/engine-module-inventory.json is the durable Engine module-path inventory. Registries, checksums, output sizes/hashes and dist/ artifacts are generated views; refresh through npm run build:refresh or exact-head CI. Do not create routine hash-sync commits.
- Preserve comments that explain invariants or non-obvious mechanics; remove stale chronology and narration. Keep credentials and session tokens out of source and logs.
- Verify actual connector permissions before making a workflow depend on an external write/action. A read-capable connector may not expose dispatch, deletion or other mutations. Treat connector limits as execution constraints, not product architecture limits.
- Run focused regressions and the relevant exact-head checks after the coherent change settles. Reuse successful checks for unchanged inputs. A skipped check is not a pass.

## Comment retention

The scheduled workflow discovers **all open repository issues and PRs dynamically**; do not add or maintain an issue-number allowlist. It prunes ordinary issue comments (six per open issue, two per contributor) while preserving comments linked from any open issue or PR body, records with unknown authors or unparseable timestamps, and the marked canonical handoff/status comments. It does **not** prune PR conversation comments, formal reviews or inline review threads; PR discussions remain intact for the lifetime of the PR and become a closed archive afterward. This avoids deleting live review context. The #492 snapshot alone uses both <!-- veyra-current-state --> and <!-- veyra-dispatch-keep -->; ordinary handoffs use <!-- veyra-handoff --> and are protected by their canonical body link.

The product remains in progress until the full PLAN.md acceptance criteria are met. A merged PR, closed issue, completed slice or passing test is not the finish line.
