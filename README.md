# VEYRA — decision engine and game-client tooling

VEYRA is a browser userscript for autonomous, evidence-based decisions by the authorized account on its own turn. The product objective and release criteria are in [PLAN.md](PLAN.md). The current source responsibilities, folder conventions and consumer-audit command are summarized in [Repository layout](docs/REPOSITORY_LAYOUT.md).

## Team and execution

The operating model has a coordinating Tech Lead and a variable number of cross-functional contributors. The lead is not a required project dependency; any available contributor can coordinate temporarily when the lead is absent. Identities, availability, current ownership and task focus come from live GitHub state—not a fixed team size, permanent roles or reusable prompts. [AGENTS.md](AGENTS.md) explains how to start, resume, claim and hand off work.

[Issue #492](https://github.com/AEG-1/veyra-model/issues/492) is the single live dispatch queue. Current assignments and next work are maintained there and in their canonical issues/PRs. The Tech Lead coordinates and integrates but is not a task-start or approval gate. Contributors may work across areas, and any available contributor may take over a needed deliverable from its last published state when someone is unavailable. No workstream depends on one person.

Independent work proceeds in parallel where useful, without forcing every possible stream to start at once. A blocker delays only the exact behavior or claim that depends on it. No external game build or Parquet reconversion is required.

## Existing data

The pinned source is release asset `ezyZip.zip` (SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3be0053`). Its existing Parquet conversion contains 7,581,330 rows across logs, matches, turns, raw snapshots and misc. Use Actions artifact `16062205690` from run `47816824681`; it is temporary and currently expires 2027-01-06. The corrected run has all-row source-lineage verification in #47826188036.

The owner-supplied VEYRA userscript snapshot (2.9.28-dev.8) is integration evidence, not the game's current client source. Reuse the pinned conversion and sanitized receipts for aggregate analysis; do not reconvert unchanged inputs.

## Current-client source evidence

The Plan 07 §10 page/script/state-shape requirement is accepted through the owner-approved, logged-in browser DevTools receipt versioned at [`docs/evidence/current-client/manual-devtools-2026-12-08.json`](docs/evidence/current-client/manual-devtools-2026-12-08.json). This is bounded GET-only evidence, not a live capture workflow. The credentialed Actions capture, Cloudflare route-diagnostic and duplicate capture workflows are retired. Do not dispatch or recreate them, route through proxies, guess endpoints/headers, or probe gameplay action writes.

The accepted receipt does **not** establish action POST payloads/headers, CSRF handling, action response or server acceptance, post-action state transition, party-leader semantics, or unallowlisted/advanced skill metadata. These facts remain unknown and must fail closed wherever required. See [PLAN.md](PLAN.md) and [the Engine/source contract](docs/ENGINE_AND_SOURCE_CONTRACT.md) for the governing evidence boundaries.

## Machine automation

Automated Actions work uses separate jobs, parallelism and selective retries where useful. Prefer short jobs when a correct natural split is efficient; a longer run is fine when partitioning adds overhead or risks breaking joins. A running job never pauses independent agent work. Reuse successful artifacts and rerun only work affected by changed code or data. No credentialed current-client capture workflow is active.

## Repository root entry points

The root files are intentionally separate because tools and contributors consume them differently:

| File | Purpose |
|---|---|
| `AGENTS.md` | Shared operating, evidence-analysis and hypothesis-simulation instructions. |
| `CONTRIBUTING.md` | GitHub's short human contributor entry point; links to the shared rules. |
| `SECURITY.md` | GitHub's standard security-reporting policy location. |
| `PLAN.md` | Governing product outcomes, evidence rules and acceptance criteria. |
| `package.json` | npm scripts and dependency manifest. |
| `package-lock.json` | Exact generated dependency graph for reproducible `npm ci` installs. It must remain a separate lockfile. |

These are not duplicate files. The repeated engineering/evidence wording now has one canonical home in `AGENTS.md`; the other root entry points stay short and distinct.

## Product and runtime boundaries

Character actions are limited to the authenticated account's own fresh turn. Team-wide controls require both team-leader identity and the server permission flag. Historical spectator observations do not reveal participant-private inventories or prove current rules. The browser shadow controller is read-only research scaffolding; its same-origin state transport permits GET only and does not make production action submissions. Live action submission and production activation remain locked until the full Plan 07 acceptance criteria and explicit owner authorization are satisfied.

## Start here

- [Operating Plan 07](PLAN.md)
- [Agent and contributor instructions](AGENTS.md)
- [Team dispatch queue](https://github.com/AEG-1/veyra-model/issues/492)
- [Current work status](work/STATUS.md)
- [Owner-approved product charter](docs/PRODUCT_CHARTER.md)
- [Product reality and observability](docs/PRODUCT_REALITY_AND_OBSERVABILITY.md)
- [Evidence and qualification](docs/EVIDENCE_AND_QUALIFICATION.md)
- [Contributor rules](CONTRIBUTING.md)
- [Repository layout and naming conventions](docs/REPOSITORY_LAYOUT.md)
- [Current consumer-backed cleanup review](docs/REPOSITORY_CLEANUP_REVIEW.md)
- [CI, test groups and reproducible builds](docs/CI_AND_TESTS.md)
- [Engine and source contract](docs/ENGINE_AND_SOURCE_CONTRACT.md)
- [Read-only shadow userscript install, update and rollback](docs/SHADOW_USERSCRIPT_INSTALL.md)
- [Current Engine manifest](work/CURRENT_ENGINE.json)
