# Current work status

**Authority:** [Plan 06](../PLAN.md), locked SHA-256 `611a8792b83405660409a12c8535b9a446a4b4f4af9054ba7c81d8038f8c9b96`.

## Current candidate

R508 is the latest locally verified cumulative Engine (12,785,202 bytes; SHA-256 `23560fa07ae659bebecc97913ea730bdb33fae6ba6456aa7d46dad7969d1ec79`). R507 is its immediate parent. Original R508 fast/slow suites passed 107/107 and 76/76 locally.

## Repository state

PR #15 imported the R508 modular source into canonical paths. On the merged `main` commit `7e57c30e9339b4099eb5196e2c9cf06db0979b61`, GitHub Actions passed all 74 source hashes, all three deterministic builds, generated-output SHA-256 checks, the headless/browser/model/UI smoke suite, and the fail-closed release-build check. PR #16 then corrected the offline inventory provenance scope; merged commit `9d9c2c309f1d0cb3976995ff253a5e880cc5e468` passed the same checks plus the new inventory-provenance regression test in [workflow run #47474632155](https://github.com/AEG-1/veyra-model/actions/runs/47474632155).

The original 12.8 MB monolith is intentionally not committed. Consequently, its original 107/107 fast and 76/76 slow suites are still local-only; the legacy monolith CI job is skipped. The modular source/build is independently reproduced in GitHub CI, but this is not a complete userscript or production release. Full R455 and R457 evidence receipts remain outside the repository.

The working tree remains compact: 74 registered modules, scripts/tests/build metadata, and exactly two files under `work/`. Generated `dist/` outputs remain ignored and reproducibly rebuilt.

## Phase 1 evidence correction

`data/skill_book.json` contains 12 class kits and 87 class/skill membership cells. Its own source note capture-audits only three cells (Revive for Cleric, Saint and Inquisitor); the other 84 are reference data unless separately audited. The offline provider may enumerate the embedded reference list for diagnostics, but this does not authenticate an actor's known/equipped loadout and is not Tier 0 evidence. A regression guard now pins this scope; root admission remains disabled.

The `roleOf` map has only eight class mappings and does not authenticate a runtime actor role. There is no complete class-to-advanced-resource map. Exact skill/resource pairs remain mode- and evidence-scoped; they must not be generalized to class identities.

## Build boundaries

| Target | Locally recorded size | Role |
|---|---:|---|
| Mechanics kernel | 345,887 bytes | mechanics-only Node library |
| Browser decision kernel | 907,353 bytes | browser IIFE decision library; not a userscript |
| Headless runtime | 1,601,839 bytes | Node research/self-play runtime |

A reviewed browser host adapter and complete game request transport remain outstanding.

## Verification and qualification

The merged modular CI passed source integrity, all build/hash checks, the new inventory-provenance regression test, smoke/equivalence checks and the fail-closed release-build check. PR #16 is merged; post-merge main workflow #47474632155 is green.

The 960-profile class × mode × resource matrix remains Tier 1 diagnostic-only: 6,963 candidate rows, 4,810 unresolved and 752 excluded; complete candidate domains 0/960 and Tier 0 roots admitted 0. No model fit, calibration, promotion, Gate Q/P/D/E pass or production authorization is claimed. Submission and activation remain disabled.

## Next engineering item

Continue [Issue #5](https://github.com/AEG-1/veyra-model/issues/5): source-verify the remaining class-kit memberships and actor roles/resources, complete arbitrary-actor availability/action domains, then bind native scheduler/initiative/phase receipts to genuinely independent Tier 0 roots. Do not fit from the current diagnostic matrix.
