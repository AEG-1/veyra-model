# Current work status

**Authority:** [Plan 06](../PLAN.md), locked SHA-256 `611a8792b83405660409a12c8535b9a446a4b4f4af9054ba7c81d8038f8c9b96`.

## Current candidate

R508 is the latest locally verified cumulative Engine (12,785,202 bytes; SHA-256 `23560fa07ae659bebecc97913ea730bdb33fae6ba6456aa7d46dad7969d1ec79`). R507 is its immediate parent. Original R508 fast/slow suites passed 107/107 and 76/76 locally.

## Repository import

This work branch imports the R508 modular source at canonical paths: 74 registry-pinned modules, source-integrity script, build scripts, four smoke tests, compact model and small manifests/replay receipts. Five data files that were misplaced at the upload-package root have been restored under `data/`.

The checkout is **not yet accepted as an independently reproduced Engine**. The PR's GitHub Actions run must pass source integrity, all three deterministic builds, expected output hashes and smoke tests before merge. The 12.8 MB monolith is not added as a second Engine snapshot. Full R455 and R457 receipts remain outside this repository.

## Build boundaries

| Target | Locally recorded size | Role |
|---|---:|---|
| Mechanics kernel | 345,887 bytes | mechanics-only Node library |
| Browser decision kernel | 907,353 bytes | browser IIFE decision library; not a userscript |
| Headless runtime | 1,599,572 bytes | Node research/self-play runtime |

Generated `dist/` outputs are rebuilt from the source registry and are not committed. A reviewed browser host adapter and complete game request transport are still outstanding.

## Verification and qualification

Local modular validation recorded: 74/74 source identities, headless smoke, browser decision smoke, model-inference equivalence and UI safety smoke passed. Original R508 suites: 107/107 fast and 76/76 slow. Remote replay is pending in this PR.

The 960-profile class × mode × resource matrix remains Tier 1 diagnostic-only: 6,963 candidate rows, 4,810 unresolved and 752 excluded; complete candidate domains 0/960 and Tier 0 roots admitted 0. No model fit, calibration, promotion, Gate Q/P/D/E pass or production authorization is claimed. Submission and activation remain disabled.

## Next engineering item

After repository import CI passes, resume [Issue #5](https://github.com/AEG-1/veyra-model/issues/5): complete arbitrary-actor offline action/availability domains, native scheduler/initiative/phase receipts and independently diverse Tier 0 roots. Do not start fitting from the current diagnostic matrix.
