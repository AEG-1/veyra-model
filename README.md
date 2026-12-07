# VEYRA — decision engine and game-client tooling

VEYRA is a browser userscript project for autonomous, evidence-based decisions by the authorized account on its own turn. The owner-approved product direction remains in [the product charter](docs/PRODUCT_CHARTER.md).

## Active execution

[Operating Plan 07](PLAN.md) is the current execution authority. Work now runs in three parallel lanes:

- **Parquet dissection:** [#148](https://github.com/AEG-1/veyra-model/issues/148), with independent family tasks [#251](https://github.com/AEG-1/veyra-model/issues/251), [#252](https://github.com/AEG-1/veyra-model/issues/252) and [#253](https://github.com/AEG-1/veyra-model/issues/253).
- **Credentialed game-client source capture:** [#152](https://github.com/AEG-1/veyra-model/issues/152). The existing workflow uses GitHub Actions secrets for login and is being extended to preserve external JavaScript source, hashes and sanitized state schemas.
- **Parallel, bounded worker jobs:** [#254](https://github.com/AEG-1/veyra-model/issues/254). Parquet families run independently with 15-minute limits and selective retries.

These workstreams do not wait for one another. Do not reconvert the existing corpus.

## Existing data

The pinned source archive is the `dataset` release asset `ezyZip.zip` (SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`). Its existing Parquet conversion contains 7,581,330 rows across logs, matches, turns, raw snapshots and misc. Use existing Actions artifact `16062205690` from run `47816824681`; it is temporary and currently expires 2027-01-06.

The owner-supplied VEYRA userscript snapshot (2.9.28-dev.8) is integration evidence, not the game site's current client source. Credentialed capture is intended to obtain that source directly.

## Product boundaries

Use only the authenticated account's own fresh turn for character actions. Team-wide controls require both team-leader identity and the server permission flag. Historical spectator observations do not reveal player-private inventories or establish current rules. The source-capture workflow may perform one same-origin sign-in POST; all subsequent capture traffic is read-only GET/HEAD and gameplay mutation endpoints remain blocked.

## Start here

- [Operating Plan 07](PLAN.md)
- [Current work status](work/STATUS.md)
- [Owner-approved product charter](docs/PRODUCT_CHARTER.md)
- [Product reality and observability](docs/PRODUCT_REALITY_AND_OBSERVABILITY.md)
- [Contributor rules](CONTRIBUTING.md)
- [Evidence interpretation](docs/EVIDENCE_AND_QUALIFICATION.md)
- [Engine and source contract](docs/ENGINE_AND_SOURCE_CONTRACT.md)
- [Current Engine manifest](work/CURRENT_ENGINE.json)
