# Build and source integrity

The maintained source/data module inventory is `build/module-registry.json`; its byte counts and SHA-256 values are verified against `SHA256SUMS_SOURCE.txt`. Read [AGENTS.md](../AGENTS.md) for contributor workflow and [the documentation index](../docs/README.md) only when an architecture/evidence reference is needed.

## Common commands

- `npm ci` — install the pinned dependency graph.
- `npm run verify:source` — verify the registered source modules and source checksums.
- `npm run test:smoke` — run the grouped Node regression suite.
- `npm run build:verify` — rebuild and verify the three deterministic R508 targets and their checksums without refreshing manifests.
- `npm run build:userscript:shadow` — build the installable, read-only development userscript.
- `npm run build:refresh` — intentionally refresh the source registry, source checksums, deterministic build outputs and generated checksums after reviewed source changes.
- `npm run build:release` — evaluate the release guard; it fails closed until the full Plan 07 acceptance, package and owner-authorization requirements are met.

Generated bundles are written under ignored `dist/` and are never edited by hand. The browser decision target excludes Node built-ins, training pipelines and training/WPR receipts. The full headless target may include offline training code; that code is not a player-runtime dependency.

The shadow userscript is restricted to the supported battle page, uses no cross-origin grants and performs only an explicit-start same-origin state GET. It previews decisions; it does not submit actions, change party settings or start matchmaking. Its successful build is not a production release or evidence of server action acceptance.
