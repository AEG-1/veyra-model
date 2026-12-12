# VEYRA contributor operating contract

This file defines how contributors work in this repository. `PLAN.md` is the product, evidence and release authority; issue [#492](https://github.com/AEG-1/veyra-model/issues/492) is the compact live priority/ownership index; the canonical task issue/PR contains implementation detail. Do not use private chat history as repository authority.

## Start with the smallest useful context

1. Read this file.
2. Read the **body only** of [#492](https://github.com/AEG-1/veyra-model/issues/492).
3. Open the canonical issue/PR for the deliverable and verify its current branch, head and applicable feedback.
4. Read only the relevant `PLAN.md` sections and exact source/test/workflow ranges needed to act.

Do not bulk-load `docs/`, the full Plan, issue/PR comment histories, repository trees or generated audit inventories. `docs/` is an evidence/reference archive, not a worker-start reading list. Search first; open only the few files/ranges that answer a concrete implementation question. Reuse durable findings from the canonical PR instead of rereading or reposting them. `work/STATUS.md` is a compatibility pointer, not a status source.

## Deliver product progress

- Prefer maintained-path implementation, meaningful regression tests, evidence-backed mechanic coverage, integration or removal of a proven dependency. Analysis must end in code, executable evidence, an integrated decision, or a precise external/evidence boundary plus the next independent action.
- Do not substitute status updates, checklists, repeated inventories, branch/hash syncs, cosmetic churn or workflow reruns for progress.
- Keep work parallel where paths and dependencies are independent. One coherent deliverable has one accountable owner and one canonical issue/PR. A pending review, absent contributor or running job blocks only the exact dependent action; continue independent work and take over from published GitHub state.
- The Tech Lead is hands-on and coordinates **and implements**. Routine engineering choices and independent work do not wait for a lead or owner. Owner input is reserved for product-direction amendments and final production/release authorization explicitly assigned by `PLAN.md`.
- Validate the exact final PR head with the checks that its changed paths require. Reuse unchanged successful checks/artifacts. A skipped job is not a pass; report `NOT_APPLICABLE`, `NOT_RUN` or `BLOCKED` accurately. Retry only a failed job after understanding its cause.

## Evidence and live-action boundaries

- Bind every live decision to the authenticated owner account, same-response match/actor/target, fresh own turn, supported candidate legality and the required server permission. Never act for a teammate/opponent or start matchmaking unattended.
- Fail closed on stale, malformed, ambiguous, mismatched or unknown state. Preserve absent, null, empty, zero and false as distinct observations. Reconcile an ambiguous outcome with fresh state before any retry.
- Hypotheses are a first-class live and offline analysis capability. They may score the **same independently verified candidate set** across labelled worlds and inform a conditional choice among those candidates. They may not create/certify candidates or infer legality, costs/readiness, actor/target identity, permission, transport semantics or write authorization.
- Keep observed, corroborated, inferred-hypothesis, simulator-assumption and unresolved evidence distinct. Scenario counts are not probabilities. Actual terminal outcomes may enter a separate value-learning stream only with decision-time and outcome provenance; human actions/winners are not optimal-action labels.
- Production submission and activation remain disabled until every `PLAN.md` §10 gate is satisfied and the owner authorizes the exact release.

## Architecture and repository changes

- Keep one implementation per responsibility. Extend the existing contract/provider/Engine path; do not create parallel catalogs or duplicate resolvers. Preserve real boundaries: browser transport vs. mechanics, runtime vs. research, and player bundle vs. training pipeline.
- Use descriptive names for new active files. Do not add issue/PR/date/research-number suffixes to new implementation names. Migrate legacy names only with consumer, test, documentation and workflow updates.
- Inspect consumers before moving/deleting. Keep useful provenance/history; remove only files proven unused. Versioned evidence, manifests and seed inputs are not disposable because they are old or large.
- Use the maintained generators for module registries, checksums and bundles. Never hand-edit generated artifacts; run focused tests and verify the generated outputs after source changes.
- Keep raw player/account data, credentials, cookies, authorization/CSRF values, raw Parquet rows and private inventory out of committed or public artifacts. See `PLAN.md` §2 and the relevant evidence contract only when the task needs them.

## Context and handoff

Keep worker context on the current implementation, model/mechanics, focused tests and real blockers—not per-file narration or historical review chatter. Do not post routine progress pings or per-file updates to #492. Update its body only for durable priority, ownership, dependency or product-state changes; do not append routine comments. The scheduled retention workflow prunes only eligible old comments on #492.

A PR description must leave the work recoverable: product outcome, canonical task, changed behavior/paths, exact head, relevant checks (including skips/failures), limitations and one concrete next step. Do not create another status document or duplicate the PR history.
