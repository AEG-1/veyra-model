# VEYRA working agreement

## Authority and vocabulary

- `PLAN.md` is the single product, evidence, safety and acceptance authority. It defines the finished browser userscript, own-account/own-turn behaviour, evidence classes, hard live-action boundary and release criteria.
- Issue [#492](https://github.com/AEG-1/veyra-model/issues/492) is the single live work queue. Its body identifies priorities and ownership; the relevant issue/PR thread contains technical decisions and handoff evidence.
- This file defines how contributors work. Technical references in `docs/` explain a specific contract; they do not create another product plan, priority list or approval gate.
- The Tech Lead coordinates, implements, reviews and integrates. The role is an active engineering responsibility, not a human dependency or a reason to wait for routine decisions.

Use the same evidence terms everywhere:

| Term | Meaning |
|---|---|
| **Observed** | Directly present in an identified source, response or controlled run. Preserve source identity and exact field state. |
| **Corroborated** | Independently represented evidence agrees with the observation. |
| **Inferred hypothesis** | A contextual explanation proposed because direct evidence is incomplete. |
| **Simulator assumption** | An explicit input used only in an isolated offline world. |
| **Unresolved** | Available evidence does not distinguish the alternatives. |

Do not use “verified”, “legal”, “current”, “accepted” or “authorized” as synonyms for a successful test or plausible hypothesis. A check can validate code without validating a game mechanic.

## Start, resume and integrate

1. Read this file and the body of #492.
2. Inspect only the task's canonical issue/PR, owner, latest head, current-main base, review requests, comments, checks and reusable artifacts. Read the relevant Plan section and technical reference.
3. Continue from the latest published branch, commit or artifact. Do not recreate already completed work or repeat an unchanged scan merely to obtain a new run ID.
4. Claim work in the canonical issue before editing. If it is already owned, coordinate a takeover or choose a genuinely separate requirement; never overwrite another contributor's branch.
5. Keep one coherent deliverable under one canonical issue and one integration PR. Do not create parallel micro-PRs for individual files, fields, hashes, workflow runs or status changes. Finish, review and integrate the active PR before opening another integration PR. Related fixes belong together.
6. A review, run or missing fact blocks only the exact integration or claim that depends on it. Continue independent implementation and research, but do not multiply PRs to disguise waiting.
7. Validate the exact pushed head. Reuse checks when their source, inputs and permissions are unchanged. A skipped check is not a pass.
8. Make commits that change product capability, evidence quality, maintainability, tests or security. Do not publish status-only commits, status-only PRs or duplicate handoff documents.

The Tech Lead should remove concrete blockers and contribute implementation. Do not make contributors wait for a person, a full census, an unrelated review or a workflow that is not needed for their task.

## Historical evidence and offline hypotheses

**A missing field is a research uncertainty, not a stop-work condition.** Missing, null, empty, zero, false, malformed and stale are distinct source states. Never normalize one into another without an explicit, tested rule.

When a mechanic or field is not directly observed:

- Continue useful analysis of the available pinned corpus or a deterministic, declared partition. State denominators, source identity, joins, exclusions and unclassified cases.
- Use event kind, actor/target relationships, turn/sequence, roster state, resources/effects, before/after outcomes, related fields, maintained Engine behaviour and contradictory examples to form explicit alternatives.
- Preserve the baseline unchanged. Run each alternative in a separate cloned world; record source references, mapping, assumptions, alternatives, counterexamples and confidence.
- Include an unresolved/unknown alternative. Mark an incomplete hypothesis space as incomplete; still report invariant findings, rankings/ranges and sensitivity. Do not infer probabilities or scenario weights from raw frequency or scenario counts.
- Keep hypotheses and simulator assumptions out of source evidence. Never describe a hypothesis as an observed game rule.

This is the safe intent of the earlier #586 proposal: analysis continues when direct fields are missing. It does **not** authorize hypotheses in live legality, candidate coverage, production recommendations or qualification metrics. Promotion requires the applicable independent evidence/corroboration and Plan acceptance path; a generic approval is not evidence.

Internal aggregate research may continue while privacy or publication review is open. Keep raw player/account identifiers, names, private inventory, raw Parquet rows, session material, cookies, authorization/CSRF values and credentials out of committed files, logs and public artifacts. Use sanitized aggregate receipts.

## Live action and release

The live path remains fail-closed. Before any character action, bind the authenticated owner account and fresh match/turn/side/actor/target from the same response; establish candidate legality and the relevant server permission; use request identity/idempotency; reconcile ambiguous outcomes before retry; retain the kill switch and rollback path. Never act for a teammate or opponent, start matchmaking unattended, or substitute a simulator value for current authority.

A live unknown blocks only the action that depends on it. Continue the source, evidence and implementation work that could resolve it; never bypass the live predicate.

Routine CI, tests and evidence verification must be automatic and repeatable. Do not use manual dispatch as a general progress mechanism. The sole retained manual dispatch is the explicitly authorized, irreversible dataset publisher; it requires the exact acceptance receipt token and all Plan release checks. Never dispatch it to test progress or to create a status artifact.

## Repository structure and naming

- Put code in its semantic domain: `src/core`, `src/actions`, `src/strategy`, `runtime/adapters`, `ui/src`, `research`, `training`, `data`, `scripts`.
- Use descriptive file names based on responsibility and public functions based on behaviour. Do not add R-number, research-number, issue-number, plan-stage or contributor prefixes/suffixes to new file names or exported function names.
- Keep experiment/run/issue/version identity in structured metadata, evidence references and versioned schemas where compatibility requires it—not in the module's everyday name. Do not change a published schema or compatibility identifier as a cosmetic rename.
- Use camelCase for JavaScript functions, snake_case for Python functions/modules, and kebab-case for workflows. Test names describe the behaviour and boundary being tested.
- A rename is a graph migration: update every import, registry entry, generator/builder target, test list, workflow path, documentation link and manifest in the same change. Use the maintained source/build generator. Never hand-edit generated bundles, registries or checksums.
- Keep one source of truth for product authority (`PLAN.md`), contributor procedure (`AGENTS.md`) and live priorities (#492). Do not reintroduce root onboarding/status documents that repeat them.

## Handoff

Update the canonical issue/PR with the implemented outcome, owner, branch and exact head; changed paths; tests and actual pass/skip states; relevant artifact/source identities; remaining limitations; and one next action. A handoff reports useful evidence—it is not a substitute for the implementation.
