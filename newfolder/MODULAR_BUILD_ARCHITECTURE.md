# Modular Engine and player-build architecture

## Why the 12.8 MB bundle existed

The exact R508 single-file CommonJS candidate is **12,785,202 bytes**. Its bundled factory table has 68 source/data modules and about 1,989,830 bytes of module-body source, but the file also embeds two large research receipts: a 6,962,042-character escaped R455 training receipt (6,427,490 bytes after decoding) and a 2,896,698-character R457 WPR qualification object (about 2.90 MB). Those receipts support audit/research; they are not needed to score a single action.

The R455 model itself is only 66 feature names plus coefficient arrays: 5,753 bytes in compact JSON form (7,102 bytes as the pretty-printed `training/models/r455/model.json`). The model and its inference routine are separated from the training pipeline and full receipts.

## Source boundaries

- `src/core`: combat rules, state transitions, effects, resources, scheduler and reusable primitives.
- `src/actions`: native action catalog, current-actor inventory/target/action-envelope providers and scheduled bridges.
- `src/strategy`: actor-observable strategy, model inference and R455 policy binding.
- `runtime/adapters`: game-client observation and action transport adapters.
- `runtime/safety`: submission controls, kill-switch/ambiguity/rollback boundaries.
- `training/pipeline`, `training/evaluation`, `training/wpr`, `training/opponents`: development-only self-play, training, evaluation and opponent logic.
- `training/models`: compact model artifacts.
- `training/receipts` and `qualification/receipts`: full audit evidence; kept out of decision/player bundles.
- `research`: capture and counterfactual diagnostic modules.
- `ui`: separate visual panel and styles. UI visibility never defines canonical legality.

## Verified build targets (R508 modular layout)

| Target | Size | Dependency closure | Format | Purpose |
|---|---:|---:|---|---|
| `dist/veyra-engine-kernel-r508.cjs` | 345,887 bytes | 12 modules | Node CommonJS | Mechanics-only core; not a player runtime |
| `dist/veyra-player-decision-kernel-r508.js` | 907,353 bytes | 41 modules | Browser IIFE; no Node built-ins | Canonical action/target providers plus compact R455 selector and model; not yet the complete userscript |
| `dist/veyra-headless-runtime-r508.cjs` | 1,599,572 bytes | 61 modules | Node CommonJS | Full local headless integration, including offline self-play tooling; not for player distribution |

The browser decision kernel is about **92.9% smaller** than the original 12,785,202-byte R508 monolith. It excludes the 6.43 MB training receipt, 2.90 MB WPR receipt and training pipeline. The 345.9 KB kernel is smaller still, but it does not contain action providers or the policy and must not be mistaken for a full player decision runtime.

## Build and tests

- `npm run build:kernel`: mechanics-only Node kernel.
- `npm run build:decision`: browser-compatible decision library. The build fails if a dependency uses Node `require`/`__nativeRequire`.
- `npm run build:headless`: complete Node headless/research integration. This target deliberately retains offline self-play code, but excludes the large receipts.
- `npm run test:browser`: executes the browser bundle in a VM without Node built-ins and checks model identity, providers and knownness gates.
- `npm run test:inference`: verifies the separated prediction/validation implementation produces the same values as the original training-module inference routines.
- `npm run test:ui`: checks that Start/Tick remain locked while Stop stays available in locked state.
- `npm run test:smoke`: runs the headless, browser-bundle and model-inference smoke checks. `npm run verify:source`: verifies source identities.
- `npm run build:release`: refuses to emit a final userscript until the locked Plan 06 qualification and explicit release/activation conditions pass.

## What is still needed for a final userscript

The browser decision kernel is a portable **library**, not a finished player userscript. It does not yet contain a verified page/host binding or browser-side request transport with the required identity/idempotency/response checks. The separate UI folder currently contains a basic status panel, not a full visual application. The current UI panel is a separate component with inert/locked controls unless an explicitly authorized client is injected. A later userscript build can combine the decision library, reviewed browser adapter and UI into one artifact after the required gates and browser integration tests pass.

R455 is a frozen synthetic research policy, not a source-authenticated production policy. Smaller packaging does not imply better training, Tier 0 coverage or qualification. Tier 0 roots admitted remain zero; no Plan 06 gate is passed; live submission and activation remain locked.
