# Build layout

The local modular handoff contains a 74-entry module registry with byte counts/SHA-256 checksums. Local commands: `npm run build:kernel`, `npm run build:decision`, `npm run build:headless`, `npm run verify:source`, `npm run test:smoke`.

The browser decision target emits a browser IIFE without Node built-ins; it is not a complete userscript. The headless target is Node CommonJS and includes offline self-play tooling. The mechanics kernel contains only the combat core. The local release script refuses to emit while Plan 06 gates, release authorization and browser host adapter are missing.

The exact local build/source package hashes are in [current work status](../work/STATUS.md) and [manifest](../work/CURRENT_ENGINE.json). The source tree has not yet been imported to GitHub.
