# Build and source integrity

The modular R508 workspace has 74 registry-pinned source/data modules. `build/module-registry.json` is authoritative for their paths, byte counts and SHA-256 hashes; `SHA256SUMS_SOURCE.txt` is the matching flat checksum inventory. Run `npm run verify:source` before changing or building the source.

## Commands

- `npm run verify:source` — verifies every registered source/data module.
- `npm run build:kernel` — mechanics-only Node CommonJS kernel.
- `npm run build:decision` — browser IIFE decision library; no Node built-ins.
- `npm run build:headless` — full Node headless/research runtime.
- `npm run test:browser`, `npm run test:inference`, `npm run test:ui`, `npm run test:smoke` — browser, model-equivalence, UI-safety and combined smoke tests.
- `npm run build:release` — intentionally fails closed while Plan 06 gates, release authorization or the reviewed browser host adapter are missing.

Build outputs are generated under `dist/`, ignored by Git and never edited by hand. `build/SHA256SUMS_DIST.txt` records the expected R508 output hashes for reproducibility.

The browser decision library is not a complete userscript. The page/host adapter, verified browser request transport, full UI integration and Plan 06 release authorization remain outstanding. Full R455 training and R457 WPR receipts are audit evidence kept in a separate package, not bundled into player decision output or committed as large source files.
