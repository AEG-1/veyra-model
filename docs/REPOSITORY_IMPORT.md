# Repository import checklist

## Connected repository

- Repository: [AEG-1/veyra-model](https://github.com/AEG-1/veyra-model)
- Default branch: `main`
- Foundation branch: `work/r500-foundation`
- The repository was empty when connected. The foundation branch contains its initial governance/documentation scaffold.

## Pinned local handoff

The current complete handoff is the R500 package produced from the supplied audit bundle:

- Package: `LOCKED05_R500_WPR_V2_ADAPTIVE_ECE_PACKAGE.zip`
- ZIP SHA-256: `04ee0b199113d0d1dd80e3634f6c6eafc8c71b748ffdd678d8feeebf50aceeb2`
- Active Engine: `Veyra_Headless_Automator_R500.cjs`
- Active Engine size: 12,676,071 bytes
- Active Engine SHA-256: `7fb359c817af4e2d1d55a70ea15afd96f71d577f8f0888fdbecf88a896842da0`
- Locked plan: `VEYRA_LOCKED-05_PLAN.md`
- Locked plan SHA-256: `b44a41e5c1e627e90f72ca3a168365539c3cf1596d5b26642837f18ca2f34e8c`
- Exact frozen R461 audit parent SHA-256: `b9f44aece81240d35e2c02379a3d0fd9cf149ab444e10c26390b7e7e2cd7f04a`

## Required import sequence

1. Preserve the exact original LOCKED-05 source as historical provenance; use repository-root `PLAN.md` (Operating Plan 06, unlocked) as the active working plan. Verify its SHA-256 before commit; do not rewrite or summarize it as the normative plan.
2. Import the R500 active Engine source exactly and verify byte count and SHA-256.
3. Import the R500 replay receipts and replay scripts.
4. Import the exact R496/R497 tools and the R461 frozen-parent fixture required to reproduce their pinned self-tests. Keep the R461 fixture clearly under audit-only/frozen-parent scope; it is not a second active Engine.
5. Import the metric contract, source-capture admission rules, HAR-linker requirements, R473 root expansion specification, manifest templates, runbook, package manifest and SHA-256 inventory.
6. Verify package checksums and rerun the prescribed replay from the imported repository checkout.
7. Record the first source-backed repository commit and a provenance note that identifies the source package hash and exact file hashes.

## Current limitation

The active GitHub connection supports repository text-file operations but did not provide a direct binary/artifact streaming path from the local workspace. Therefore the 12.7 MB Engine and complete ZIP are **not yet in GitHub**. The hash pins above identify the exact source handoff; they do not claim remote contents have been imported. Until the import checklist is complete, this repository is a governance/documentation foundation, not a runnable Engine checkout.

Do not create a placeholder Engine, alter the pinned hash, split the cumulative Engine into fake modules, or describe this bootstrap as a completed code import.
