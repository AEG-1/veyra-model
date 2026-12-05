# VEYRA modular source — R508

This repository/workspace separates the cumulative R508 Engine into core rules, action-domain providers, strategy, runtime adapters, training/evaluation, research, compact model, qualification receipts and a separate UI. Source modules are maintained units; build outputs are generated.

## Why the original was 12.8 MB

The original R508 CJS file is 12,785,202 bytes. A 6.43 MB Gate A R455 training receipt and a 2.90 MB R457 WPR qualification receipt were embedded in the same executable as runtime code. They are now stored under `training/receipts/` and `qualification/receipts/`, outside all decision/player build outputs. The compact R455 model is 7,102 bytes as a pretty JSON file (5,753 bytes compact) with 66 features.

## Build sizes

- `dist/veyra-engine-kernel-r508.cjs`: 345,887 bytes — mechanics only.
- `dist/veyra-player-decision-kernel-r508.js`: 907,353 bytes — browser IIFE, 41 modules, no Node built-ins, complete selected action/target providers plus R455 decision policy; not yet a complete userscript.
- `dist/veyra-headless-runtime-r508.cjs`: 1,599,572 bytes — full Node headless integration with offline self-play tooling; not the player deliverable.

The browser decision kernel is about 92.9% smaller than the original monolith and excludes the large training/WPR receipts and training pipeline. The model weights remain small; the surrounding rules/action code makes up the rest.

## Folder boundaries

- `src/` — engine, action providers, strategy and model inference.
- `runtime/` — game-client adapters and safety controls.
- `training/` — separate training/evaluation code, compact model and full training receipts.
- `qualification/receipts/` — WPR research/qualification evidence only.
- `research/` — capture and counterfactual analysis.
- `ui/` — visual panel and CSS; not mixed into the decision kernel.
- `dist/` — generated builds, never hand-edited.

## Build commands

- `npm run build:decision` — browser-portable decision library.
- `npm run build:headless` — Node development/research integration.
- `npm run build:kernel` — mechanics-only kernel.
- `npm run test:browser`, `npm run test:inference`, `npm run test:ui`, `npm run test:smoke`, `npm run verify:source` — local checks.
- `npm run build:release` — gated; no userscript is emitted until Plan 06 permits it.

## Qualification status

R508 is locally verified (107/107 fast, 76/76 slow on the original source). R455 remains a frozen synthetic research policy, not a qualified production model. Tier 0 roots admitted: 0; complete canonical candidate domains: 0/960. No Gate Q/P/D/E pass is claimed. Production submission and activation remain disabled.
