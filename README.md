# VEYRA

VEYRA is a browser-userscript product backed by a maintained modular decision Engine. Its target is evidence-backed autonomous decision-making for the authenticated owner's account on that account's own fresh turn.

**Current deployment is development-shadow and read-only.** The installed shadow userscript reads current battle state and previews decisions; production action submission and activation remain disabled. Hypotheses may inform analysis and ranking among independently verified candidates, but never create candidate legality or write permission.

## Where to start

- Contributors: read [AGENTS.md](AGENTS.md), then the body of [issue #492](https://github.com/AEG-1/veyra-model/issues/492), then only the relevant sections of [PLAN.md](PLAN.md) and the canonical task thread.
- Product, evidence and release authority: [PLAN.md](PLAN.md).
- Architecture and evidence reference index: [docs/README.md](docs/README.md).
- Build and source-integrity commands: [build/README.md](build/README.md).
- Shadow userscript installation/update/rollback: [docs/SHADOW_USERSCRIPT_INSTALL.md](docs/SHADOW_USERSCRIPT_INSTALL.md).

## Repository layout

| Path | Responsibility |
|---|---|
| `src/` | Maintained Engine, action providers, strategy, decision entrypoints and userscript entry |
| `runtime/` | Browser/game-client adapters and runtime safety boundaries |
| `research/` | Bounded capture and counterfactual research adapters |
| `data/` | Canonical rules, skill references and versioned simulator-root inputs |
| `training/` | Self-play, WPR, opponent policies, evaluation and frozen research model assets |
| `tests/` | Engine, browser, training, evidence and repository regression contracts |
| `scripts/` | Builds, audits, test routing and bounded historical-data analysis |
| `docs/` | Source-linked architecture, mechanics and evidence references; not worker onboarding |
| `build/` | Generated registries, checksums and retained validation receipts |
| `history/` | Immutable predecessor plans and historical engine snapshots |
| `work/` | Current Engine provenance manifest plus a legacy status-path pointer |
| `ui/` | Shadow panel and browser host presentation package |

## Common checks

```sh
npm ci
npm run verify:source
npm run test:smoke
npm run build:verify
npm run build:userscript:shadow
```

Use `npm run build:refresh` only after reviewed source changes; it intentionally updates generated registries, checksums and deterministic build outputs. Do not edit generated bundles by hand. The shadow build is not a production release.
