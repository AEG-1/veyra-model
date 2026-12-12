# VEYRA agent instructions

This is the contributor operating contract. Work from the current repository and governing product plan, not private chat history.

## Start and orient

1. Read this file.
2. Read the **body only** of [issue #492](https://github.com/AEG-1/veyra-model/issues/492). It is the live coordination index, not a serial checklist.
3. Open the canonical issue or PR for the work you will touch. Check current ownership, exact branch/head and feedback that applies to that head.

Do not preload or bulk-read `docs/`. It is a supplemental evidence/reference archive, not another authority layer or worker-start reading list. Read one narrowly relevant section only when `PLAN.md`, the implementation and tests leave a concrete question unanswered; prefer exact source, focused test and current runtime receipt. Never paste an entire issue history, comment stream, repository tree or large evidence file into the working context. Fetch only the relevant issue body and latest actionable feedback; search first, then open the few exact files/line ranges needed. Summarize durable findings in the canonical PR and reuse them rather than re-reading/reposting them.

`PLAN.md` is the product authority. Read only the sections relevant to the work. Open the chosen task and its actual dependencies; do not scan every issue, PR, comment or document. Choose an actionable slice in #492, or take an independent slice adjacent to owned work. Keep one canonical issue/PR and one accountable owner per coherent deliverable; use separate PRs for independent parallel deliverables. `work/STATUS.md` is a compatibility pointer, not a status source. Do not create another queue, start page or status source.

## Keep delivering toward the product

The finish line is the complete product in `PLAN.md`: an installable, reliable browser userscript backed by the maintained decision Engine, evidence-backed action coverage, strong decision/WPR quality, safe own-account/own-turn execution, observability, recovery and controlled release.

- Choose work that makes tangible progress: implement behavior, resolve evidence gaps, add meaningful regression coverage, integrate a deliverable or remove a real dependency. Do not stop at a status update, checklist, branch sync or blocker report.
- Work in parallel on independent deliverables. #492 is a compact priority/ownership index, not a one-at-a-time queue, manual-dispatch gate or activity feed. One coherent deliverable has one accountable owner and one PR; independent, non-overlapping deliverables should proceed in parallel PRs. An assignment establishes accountability, not exclusive ownership of an entire area.
- A small uncertainty or dependency may block only the exact action that needs it. Record the limitation once, then move directly to the next useful independent implementation, research, test, review or integration task. Do not repeatedly investigate, restate or debate a minor blocker while useful work is available. Never let one unresolved detail become a project-wide stop.
- Do not wait for an absent contributor, pending review or running workflow before doing independent work. Address substantive feedback on the exact current head; an approval on an older head is not current approval. While a review is pending, keep progressing elsewhere.
- Avoid activity without product progress: status/hash/manifest/wording-only PRs, duplicate tickets, serial sync commits, redundant workflow runs and repeated copies of the same status. Reuse successful results when inputs are unchanged. Do not post routine progress pings or per-file updates to #492; update the index only when durable ownership, priority, a real dependency or product state changes. Put implementation details in the canonical issue/PR and report only milestone outcomes, actionable blockers or handoffs.
- Use protected-branch PRs and validate the final exact head with relevant path-scoped checks. A skipped check is not a pass. Retry only a failed job once its cause is understood.

## Tech Lead is a hands-on engineering role

The Tech Lead coordinates **and implements throughout**: set priorities/interfaces, split independent work into parallel deliverables, review and integrate PRs, take over stalled work, remove real bottlenecks, and personally continue code, test and evidence implementation. Do not become a dispatcher or status monitor. Do not wait for assigned contributors or pending reviews before starting the next independent slice.

Every contributor may research, implement, test, review, pair, integrate or take over work anywhere within the Plan. Coordinate ownership to prevent conflicting edits, not to create permission gates. Analysis is not a stopping point: close each investigation with a code change, executable test/artifact, integrated decision, or a precise irreducible evidence boundary plus the next independent implementation slice. Include source references, alternatives and counterexamples; do not ship shallow path inventories or repeated status summaries as progress. Do not reserve independent PR creation for the Tech Lead—parallel PRs are expected when changes do not overlap.

Make routine engineering decisions autonomously. Owner input is reserved for decisions the Plan explicitly assigns to the owner: product direction/Plan changes and final release/production activation authorization. Do not ask the owner to decide ordinary naming, refactoring, testing, integration, sequencing or recovery choices.

## Evidence, live hypotheses and learning

Missing or unobserved mechanics do not stop offline research or live decision analysis. Preserve absent, null, empty, zero, false, malformed and stale as distinct observed states; never mutate source evidence. Build alternatives from historical data and current same-response live logs with actor/target/skill/turn/cursor/before-after context, record assumptions and counterexamples, and run each alternative in a separate cloned world. Report invariant findings and what changes across worlds. In a live decision, evaluate the same independently established candidate set in every world and surface conditional scores/rankings/ranges; hypotheses may inform strategic selection among those candidates immediately. They may not invent legality, actor/target identity, cost eligibility, permissions or write authorization. A candidate whose own legality depends on an unproven mechanic stays withheld.

Use subsequent ordered logs, current-state snapshots and actual terminal results to support or refute hypotheses. Retain exact cursor/provenance and privacy-minimize the learning record. Actual outcomes may train a separate outcome-value stream when decision-time features and terminal-label provenance are complete; human actions/winners are never optimal-action labels. Keep observed, corroborated, inferred-hypothesis, simulator-assumption and unresolved claims distinct; scenario counts/frequency are not probabilities. Hypothesis-only rows never count as corroborated coverage/qualification. Promotion to a corroborated mechanic requires the evidence → semantic contract → single maintained Engine path → positive/negative/boundary/interaction tests chain; a generic approval alone changes no evidence class. Follow `PLAN.md` §2 and `docs/EVIDENCE_AND_QUALIFICATION.md`.

## Live action and release safety

The locked `PLAN.md` boundary is mandatory. Before a live write, bind the authenticated owner account, same-response match/actor/target, fresh own turn, confirmed legal candidate and required server permission. Fail closed on stale, malformed, mismatched, ambiguous or unknown live state. Reconcile uncertain outcomes before retry. Never submit for a teammate/opponent or promote an offline hypothesis into live authority.

An unresolved live-write fact blocks only that write or claim. Continue independent product and offline evidence work. Production submission/activation remain disabled until every Plan §10 release criterion is met and the owner authorizes release.

## Names and structure

Use descriptive domain names for active files, exported functions and classes. Do not add issue, PR, date, R-number or research-number prefixes/suffixes to new implementation names. Keep provenance in evidence IDs, schema versions, immutable receipts and tests.

Keep one implementation per responsibility. Merge successive fragments/private helpers when the complete consumer and test migration is clean. Keep real boundaries separate, such as browser transport vs Engine mechanics and training vs runtime. Inspect consumers before moving code; update imports, tests, source references and workflows together. Use maintained generators for registries, checksums and bundles. Never mass-rename or delete by pattern or filename alone.

## Handoff and context budget

Leave the canonical issue/PR recoverable with the result, exact branch/head, changed behavior, relevant checks/skips, remaining limitation and one useful next step. Keep it factual; do not create another status document. The live dispatch body is the current summary; do not append routine updates beneath it. Periodically prune obsolete dispatch comments while preserving the latest compact status and durable links in the body. Keep contributor context on implementation, model mechanics and tests—not per-file narration, review history retained by GitHub, minor wording or repeated inventories.