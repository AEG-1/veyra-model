# R508 — Eight-opponent paired terminal-panel harness

**Disposition: synthetic protocol smoke only; not a qualified terminal panel.**

## Implemented protocol

- One immutable chunk per population/mode/root. Six cells: Engine vs Defense AI, Engine + game-managed teammates vs Defense AI, and Engine vs Engine; each in 1v1 and 5v5.
- Eight named policy slots, identity/config/feature/compute contracts, two-seat orientations, complete action-domain audits, terminal receipts, immutable root/assumption manifests and append-only chunk outputs.
- Frozen dependencies: R461 diagnostic Engine, R479 panel runner and exact LOCKED-05 plan. R508 does not replace or modify the active cumulative R500 baseline.
- R508 self-test receipt: 11/11. Both scripts pass Node syntax checks.

## Final smoke receipts

| Population | Mode | Paired comparisons | Terminal games | Action-complete pairs |
|---|---:|---:|---:|---:|
| Engine vs Defense AI | 1v1 | 8/8 | 16 | 8/8 |
| Engine vs Defense AI | 5v5 | 8/8 | 16 | 8/8 |
| Engine + game-managed teammates vs Defense AI | 1v1 | 8/8 | 16 | 8/8 |
| Engine + game-managed teammates vs Defense AI | 5v5 | 8/8 | 16 | 8/8 |
| Engine vs Engine | 1v1 | 8/8 | 16 | 8/8 |
| Engine vs Engine | 5v5 | 8/8 | 16 | 8/8 |
| **Total** | **6 cells** | **48/48** | **96** | **48/48** |

## Material limits

- Only one Tier 1 synthetic starting root was run per cell. The 1v1 root state was reused across the three controller populations, and likewise the 5v5 root state; only two distinct initial state hashes occur across the six cells. These are not six independent clusters.
- No native R351 scheduler cursor/initiative/current-phase receipt exists in these runs. The hybrid composition used an explicitly labelled Tier 1 interleaved initiative assumption.
- R461 frozen diagnostics expose a safe terminal-smoke class subset. Seven classes remain deferred from the panel smoke because unresolved delayed-effect/owner-expiry mechanics are not safely represented. Legal actions were not pruned to hide the unresolved actions; the affected mechanics were explicitly excluded from the synthetic terminal policy path.
- The eight policy slots are controlled diagnostic proxies, not eight independently developed or externally qualified opponent systems.
- No cluster bootstrap or confidence interval was run. R508 is far below the LOCKED-05 target of 100,000 paired root clusters per opponent per cell and 200,000 terminal games per opponent per cell.
- Tier 0 root credit: zero. No training, promotion, Gate B qualification, Gate Q qualification, production readiness or activation.

## Frozen identities

- Plan SHA-256: `b44a41e5c1e627e90f72ca3a168365539c3cf1596d5b26642837f18ca2f34e8c`.
- R461 diagnostic Engine SHA-256: `b9f44aece81240d35e2c02379a3d0fd9cf149ab444e10c26390b7e7e2cd7f04a`.
- R479 parent runner SHA-256: `b44b10dbd6e6d55f818e974d8e5a08f68c673d16f46329b5567cb2d565c3f3e4`.
- R508 panel runner SHA-256: `7ee6616bba09e42a5fc19d9b7c98e08a33bf04d9c9e13006a25fa0b426224f5a`.
- R508 immutable wrapper SHA-256: `0e4ff8539bb518da60d44e66e27030f1cd6bc28809c3cc928faba78239245c72`.
- Full reproducibility handoff: `LOCKED05_R508_EIGHT_OPPONENT_PAIRED_PANEL_PACKAGE.zip`; SHA-256 `fa671762a9c8cf53f270f92bc89ba28ac7cf51a133cafcc467c94c34186063e5`.

The downloadable package contains the runner, wrapper, frozen dependencies, per-cell receipts, full decision audits, policy registries, root/assumption manifests, aggregates and package checksum manifest. Until the frozen R461/R479 dependencies are imported into this repository, the package remains the runnable handoff.