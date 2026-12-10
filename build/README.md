# Build and source integrity

The modular R508 workspace has 78 registry-pinned source/data modules. See [repository layout](../docs/REPOSITORY_LAYOUT.md) for the source/data/runtime/research/training split and [the consumer-backed cleanup review](../docs/REPOSITORY_CLEANUP_REVIEW.md) for the tracked-path map and dispositions. `build/module-registry.json` is authoritative for their paths, byte counts and SHA-256 hashes; `SHA256SUMS_SOURCE.txt` is the matching flat checksum inventory. Run `npm run verify:source` before changing or building the source.

## Commands

- `npm run verify:source` — verifies every registered source/data module.
- `npm run build:kernel` — mechanics-only Node CommonJS kernel.
- `npm run build:decision` — browser IIFE decision library; no Node built-ins.
- `npm run build:headless` — full Node headless/research runtime.
- `npm run test:browser`, `npm run test:inference`, `npm run test:ui`, `npm run test:smoke` — browser, model-equivalence, UI-safety and combined smoke tests.
- `npm run build:verify` — verifies the source registry, rebuilds all three deterministic targets, checks `build/SHA256SUMS_DIST.txt`, and syntax-checks the outputs without changing tracked manifests.
- `npm run build:refresh` — intentional source-manifest, source-checksum, deterministic-build and generated-output-checksum refresh; use only after reviewed source changes, then run tests and `build:verify`.
- `npm run test:smoke` — aggregate six-group Node smoke contract; each group is also independently runnable with `npm run test:<group>`.
- `npm run build:release` — evaluates the current Plan 07 execution manifest and intentionally fails closed until final acceptance, verified current-client source (or owner-approved equivalent), explicit owner activation, production submission, the userscript entrypoint/assembler and exact-package requirements are satisfied.

See [CI, test groups and reproducible builds](../docs/CI_AND_TESTS.md) for the six named Node test groups, changed-path routing, source-manifest add/remove flags and workflow inventory.

Build outputs are generated under `dist/`, ignored by Git and never edited by hand. `build/SHA256SUMS_DIST.txt` records the expected R508 output hashes for reproducibility.

The repository now has a **shadow-only development userscript assembly path**: `src/userscript/entry.js` bootstraps the isolated panel/host, and `scripts/build-userscript.js` combines them with the maintained browser decision kernel. Run `npm run build:userscript:shadow` to emit `dist/veyra-shadow-controller-r508.user.js`. Its userscript metadata is restricted to `https://demonicscans.org/pvp_battle.php*`, uses `@grant none` and `@connect none`, and the host only performs a fresh same-origin GET of the battle-state route after explicit account/side pinning. Production submission and activation remain hard-disabled.

This generated development artifact is installable for a **read-only shadow preview**, but it is not the production player userscript and does not satisfy the complete product/release gate. Action POST payload/headers, CSRF handling, server acceptance and post-action reconciliation, party-leader permission, idempotency, kill-switch/rollback and the full supported action-domain matrix remain unresolved. The separate `npm run build:release` guard still fails closed until the applicable Plan 07 acceptance conditions, exact package/provenance, and explicit owner activation are satisfied; it writes no production package.

Full R455 training and R457 WPR receipts are audit evidence, not player-runtime dependencies. They are not bundled into the player decision output or committed as large source files.
