# VEYRA — decision engine and game-client tooling

VEYRA is a browser userscript for autonomous, evidence-based decisions by the authorized account on its own turn. The approved product direction is recorded in [the product charter](docs/PRODUCT_CHARTER.md).

## Active work and ownership

Work runs in parallel, with one clear owner per output:

- **WerewuIf — match/log analysis:** existing [PR #248](https://github.com/AEG-1/veyra-model/pull/248). Parent tracker [#148](https://github.com/AEG-1/veyra-model/issues/148) is not a second work queue.
- **replithater — turns/raw/misc analysis:** [Issue #252](https://github.com/AEG-1/veyra-model/issues/252).
- **dusk-wolf — credentialed client-source capture:** [Issue #152](https://github.com/AEG-1/veyra-model/issues/152).
- **dusk-wolf — parallel bounded Actions jobs:** [Issue #254](https://github.com/AEG-1/veyra-model/issues/254).

The workstreams do not wait on one another. No external game build is required. No Parquet reconversion is required. Routine work does not require owner-only opt-ins or approval comments.

## Existing data

The pinned source is release asset `ezyZip.zip` (SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`). Its existing Parquet conversion contains 7,581,330 rows across logs, matches, turns, raw snapshots and misc. Use Actions artifact `16062205690` from run `47816824681`; it is temporary and currently expires 2027-01-06. The corrected run has all-row source-lineage verification in #47826188036.

The owner-supplied VEYRA userscript snapshot (2.9.28-dev.8) is integration evidence, not the game's current client source. Issue #152 captures the actual external client JavaScript and sanitized state/API structure using the existing Actions credentials.

## Worker execution

Parquet family jobs run independently with `max-parallel: 5`, `fail-fast: false`, <=15-minute timeouts, separate artifacts and selective retries. Capture is a separate concurrent workflow. One worker's failure never holds another.

## Product and runtime boundaries

Character actions are limited to the authenticated account's own fresh turn. Team-wide controls require both team-leader identity and the server permission flag. Historical spectator observations do not reveal participant-private inventories or prove current rules. Source capture permits one same-origin sign-in POST, then same-origin GET/HEAD only; gameplay mutation endpoints remain blocked. Live action submission and production activation are separate runtime/release decisions, not prerequisites for internal research.

## Start here

- [Operating Plan 07](PLAN.md)
- [Current work status](work/STATUS.md)
- [Owner-approved product charter](docs/PRODUCT_CHARTER.md)
- [Product reality and observability](docs/PRODUCT_REALITY_AND_OBSERVABILITY.md)
- [Evidence and qualification](docs/EVIDENCE_AND_QUALIFICATION.md)
- [Contributor rules](CONTRIBUTING.md)
- [Engine and source contract](docs/ENGINE_AND_SOURCE_CONTRACT.md)
- [Current Engine manifest](work/CURRENT_ENGINE.json)
