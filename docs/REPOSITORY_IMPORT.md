# Minimal repository import checklist

## Active authority

- Repository: [AEG-1/veyra-model](https://github.com/AEG-1/veyra-model)
- Default branch: `main`
- Active requirements: root [`PLAN.md`](../PLAN.md), VEYRA Operating Plan 06 (unlocked).
- This repository currently contains documentation and source contracts; it is not yet a runnable Engine checkout.

## One cumulative Engine baseline

The pinned import target is the exact R500 cumulative Engine handoff:

- Package ZIP SHA-256: `04ee0b199113d0d1dd80e3634f6c6eafc8c71b748ffdd678d8feeebf50aceeb2`
- Active Engine: `Veyra_Headless_Automator_R500.cjs`
- Engine size: 12,676,071 bytes
- Engine SHA-256: `7fb359c817af4e2d1d55a70ea15afd96f71d577f8f0888fdbecf88a896842da0`

The R500 package was produced under LOCKED-05, whose source SHA-256 is `b44a41e5c1e627e90f72ca3a168365539c3cf1596d5b26642837f18ca2f34e8c`. That hash is retained for provenance; LOCKED-05 is not another active plan and should not be copied into the repository as a second working document.

## Import only what is needed to reproduce the current baseline

1. Import the exact R500 cumulative Engine and verify byte count and SHA-256.
2. Import the R500 replay receipts, package manifest, checksum inventory and run script needed to reproduce the recorded fast/slow tests.
3. Import the minimum R496/R497 source-admission and HAR-linker scripts, templates and self-test receipts needed to reproduce the source-capture contract.
4. Retain the exact R461 parent only as a frozen audit/replay fixture because the R496/R497 self-tests depend on it. Its SHA-256 is `b9f44aece81240d35e2c02379a3d0fd9cf149ab444e10c26390b7e7e2cd7f04a`. Label it audit-only; it is not a second active Engine.
5. Retain the R473 Tier 0 root-coverage specification and V2 metric/qualification contract only where the current R500 tests or next root-provider work depend on them.
6. Re-run the prescribed checks from the repository checkout and verify the exact hashes.

Do not import R460 or other intermediate Engine snapshots, predecessor-report collections, R507/R508/R509 run diaries, duplicate plans or raw capture archives. Keep only the exact frozen parent fixture needed for reproducibility and the active R500 baseline.

## Source and credential handling

The [Game API and UI source contract](GAME_SOURCE_AND_UI_CONTRACT.md) records known endpoint/field semantics and their evidence limits. Keep real raw HAR files, cookies, authorization headers and private captures local. Publish only sanitized request metadata, approved response evidence, manifests and integrity receipts.

## Acceptance state

The R500 Engine is not yet committed to GitHub. Until the exact source, minimum required fixtures and manifests are imported and tests pass from this checkout, do not describe the repository as runnable or the Engine as independently reproduced here. Current source-intake status remains zero captures, zero validated identity snapshots, zero linked cursor matches and zero Tier 0 roots. Production submission and activation remain hard-locked.
