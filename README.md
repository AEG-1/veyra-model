# VEYRA — decision engine and game-client tooling

VEYRA is a browser userscript for autonomous, evidence-based decisions by the authorized account on its own turn. The product objective and release criteria are in [PLAN.md](PLAN.md).

## Team and execution

The operating model has a coordinating Tech Lead and a variable number of cross-functional contributors. The lead is not a required project dependency; any available contributor can coordinate temporarily when the lead is absent. Identities, availability, current ownership and task focus come from live GitHub state—not a fixed team size, permanent roles or reusable prompts. [AGENTS.md](AGENTS.md) explains how to start, resume, claim and hand off work.

[Issue #492](https://github.com/AEG-1/veyra-model/issues/492) is the single live dispatch queue. Current assignments and next work are maintained there and in their canonical issues/PRs. The Tech Lead coordinates and integrates but is not a task-start or approval gate. Contributors may work across areas, and any available contributor may take over a needed deliverable from its last published state when someone is unavailable. No workstream depends on one person.

Independent work proceeds in parallel where useful, without forcing every possible stream to start at once. A blocker delays only the exact behavior or claim that depends on it. No external game build or Parquet reconversion is required.

## Existing data

The pinned source is release asset `ezyZip.zip` (SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`). Its existing Parquet conversion contains 7,581,330 rows across logs, matches, turns, raw snapshots and misc. Use Actions artifact `16062205690` from run `47816824681`; it is temporary and currently expires 2027-01-06. The corrected run has all-row source-lineage verification in #47826188036.

The owner-supplied VEYRA userscript snapshot (2.9.28-dev.8) is integration evidence, not the game's current client source. Issue #152 uses the approved workflow to record minimized external-script fingerprints and sanitized state/API shapes. The existing no-form/403 receipts are pre-auth diagnostics, not current-client evidence; raw page and script bodies are not uploaded.

## Machine automation

Automated Actions work uses separate jobs, parallelism and selective retries where useful. Prefer short jobs when a correct natural split is efficient; a longer run is fine when partitioning adds overhead or risks breaking joins. A running job never pauses independent agent work. Reuse successful artifacts and rerun only work affected by changed code or data. Capture is a separate concurrent workflow.

## Product and runtime boundaries

Character actions are limited to the authenticated account's own fresh turn. Team-wide controls require both team-leader identity and the server permission flag. Historical spectator observations do not reveal participant-private inventories or prove current rules. Any repository contributor with write access can dispatch the standard authenticated lobby+battle read-only capture from reviewed `main`; the workflow retains Actions secrets, hashes bounded external JavaScript assets without retaining their bodies, and emits sanitized state/API shapes. It uses one same-origin sign-in POST followed by same-origin GET/HEAD only; gameplay mutation endpoints remain blocked. Live action submission and production activation are separate runtime/release decisions, not prerequisites for internal research.

## Start here

- [Operating Plan 07](PLAN.md)
- [Agent and contributor instructions](AGENTS.md)
- [Team dispatch queue](https://github.com/AEG-1/veyra-model/issues/492)
- [Current work status](work/STATUS.md)
- [Owner-approved product charter](docs/PRODUCT_CHARTER.md)
- [Product reality and observability](docs/PRODUCT_REALITY_AND_OBSERVABILITY.md)
- [Evidence and qualification](docs/EVIDENCE_AND_QUALIFICATION.md)
- [Contributor rules](CONTRIBUTING.md)
- [Engine and source contract](docs/ENGINE_AND_SOURCE_CONTRACT.md)
- [Current Engine manifest](work/CURRENT_ENGINE.json)
