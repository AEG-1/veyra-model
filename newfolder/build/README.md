# Build output and module registry

`module-registry.json` pins the extracted modular source/data files and their byte counts/SHA-256 hashes. `SHA256SUMS_SOURCE.txt` is a human-readable companion inventory. Verify with `npm run verify:source`.

Generated outputs are written to `dist/`:

- `veyra-engine-kernel-r508.cjs`: mechanics-only Node library.
- `veyra-player-decision-kernel-r508.js`: browser IIFE with selected canonical action/target providers and compact R455 selector; no Node built-ins or training/WPR receipts.
- `veyra-headless-runtime-r508.cjs`: full Node headless integration, including offline self-play tooling, but no large receipts.

These are development/build outputs. The browser decision kernel is not a finished userscript: page/host binding, actual browser transport and full UI integration remain separate work. `build:release` fails closed until Plan 06 authorization.
