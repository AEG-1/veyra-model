# Build and source integrity

The modular R508 workspace has 75 registry-pinned source/data modules. `build/module-registry.json` is authoritative for their paths, byte counts and SHA-256 hashes; `SHA256SUMS_SOURCE.txt` is the matching flat checksum inventory. Run `npm run verify:source` before changing or building the source.

## Commands

- `npm run verify:source` — verifies every registered source/data module.
- `npm run build:kernel` — mechanics-only Node CommonJS kernel.
- `npm run build:decision` — browser IIFE decision library; no Node built-ins.
- `npm run build:headless` — full Node headless/research runtime.
- `npm run test:browser`, `npm run test:inference`, `npm run test:ui`, `npm run test:smoke` — browser, model-equivalence, UI-safety and combined smoke tests.
- `npm run build:release` — reads the current Plan 07 execution/release manifest and fails closed while Plan §10 acceptance, owner authorization, production activation/submission and an actual userscript bootstrap are absent.

Build outputs are generated under `dist/`, ignored by Git and never edited by hand. `build/SHA256SUMS_DIST.txt` records the expected R508 output hashes for reproducibility.

The browser decision library is not a complete userscript. The maintained browser shadow host and status panel do not yet supply a verified target-page bootstrap or an installable package. The Plan 07 release gate is defined by `PLAN.md` and `work/CURRENT_ENGINE.json`; the old Plan 06 qualification manifest is retained only as historical evidence and is not read by `build:release`. Production remains disabled until the current Plan 07 acceptance and explicit owner authorization are satisfied.

Full R455 training and R457 WPR receipts are audit evidence, not player-runtime dependencies. They are not bundled into the player decision output or committed as large source files.
