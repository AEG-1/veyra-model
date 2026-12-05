# Current work status

**Authority:** [Plan 06](../PLAN.md), locked SHA-256 `611a8792b83405660409a12c8535b9a446a4b4f4af9054ba7c81d8038f8c9b96`.

## Active execution priority — Plan 06 Phase 1

**Phase 0 is complete. Phase 1 is the active workstream. Do not return to source capture as the next task.**

Plan 06 §2.10 says synthetic work does not wait for captures. Phase 1 must proceed offline from fixed canonical rules, complete known synthetic decision-time state, native reducers and schedulers. Do not open the pinned dataset before Gate D (which follows Gate P).

Current acceptance sequence:

1. Complete the 12-class × 1v1/5v5 × action × resource/availability matrix. Classify each row `complete`, `conditional`, `synthetic-assumption-only` or `unresolved`, with exact scope and provenance.
2. Complete and independently validate the Engine-owned arbitrary-actor offline inventory/availability provider. Use canonical/rule-derived synthetic actor state where established; keep reference-only rows explicitly Tier 1 or unresolved. Do not use current-viewer inventory as a substitute for other actors' inventory.
3. Bind actor/side/decision identity, inventory, availability gates, complete decision-time state, native scheduler/initiative/phase and provenance to each decision root.
4. Generate genuinely independent root clusters/seeds with varied actors, targets, roles, resources, positions, HP, shields, statuses/effects and action composition where canonical rules support those axes.
5. Enumerate and prove every legal sibling at each selected root. Quarantine incomplete domains; never silently drop a sibling or let one unknown block independent rows/roots.

**No live-capture prerequisite.** The current `skill_book.json` note (3 capture-audited of 87 class/skill cells; 84 reference-only) is a provenance boundary, not a new capture task. Use the 84 only as explicitly labelled Tier 1 reference assumptions or keep affected rows unresolved; continue implementing and testing the canonical portions. The incomplete `roleOf` helper and absence of a complete class-to-resource map prohibit heuristic Tier 0 claims, but do not stop independent Phase 1 work.

**Acceptance:** an independent audit can reproduce each counted root's identity, inventory, native scheduler context and complete legal-action sibling set; verify coverage and independence; and show that unknown/private/future fields cannot enter decision features. Current complete domains remain 0/960 and Tier 0 roots admitted remain 0 until that acceptance is met.

## Current candidate

R508 is the current cumulative Engine (12,785,202 bytes; SHA-256 `23560fa07ae659bebecc97913ea730bdb33fae6ba6456aa7d46dad7969d1ec79`). R507 is its immediate parent. Original R508 fast/slow suites passed 107/107 and 76/76 locally.

## Repository state

PR #15 imported the 74-module R508 modular source into canonical paths. PR #16 corrected the offline inventory provenance scope. The merged `main` commit is `9d9c2c309f1d0cb3976995ff253a5e880cc5e468`; post-merge GitHub Actions [run #47474632155](https://github.com/AEG-1/veyra-model/actions/runs/47474632155) passed all 74 source hashes, all three deterministic builds, generated-output hashes, the modular smoke/equivalence suite including the provenance guard, and the fail-closed release-build check.

The original 12.8 MB monolith is intentionally not committed. Therefore its original 107/107 fast and 76/76 slow suites remain local-only; the legacy monolith CI job is skipped. The modular build is independently reproduced by GitHub CI, but this is not a complete userscript or production release. Full R455 and R457 receipts remain outside the repository.

The workspace remains compact: 74 registered modules, scripts/tests/build metadata, and exactly two files under `work/`. Generated `dist/` outputs remain ignored and reproducibly rebuilt.

## Evidence boundaries

The `skill_book.json` file contains 12 class kits and 87 class/skill membership cells; its own note capture-audits only three Revive memberships and labels the other 84 as reference data unless separately audited. The provider now exposes this mixed provenance. This limits which inventory rows can be claimed Tier 0; it does **not** make capture collection the next Phase 1 task.

The `roleOf` map has only eight class mappings and is a helper, not authenticated live actor-role evidence. There is no complete class-to-advanced-resource map. Exact skill/resource pairs remain scoped to their observed/rule-defined conditions; do not generalize them to classes. Model fitting, calibration, promotion and qualification remain locked until the later Plan 06 acceptance criteria pass. Production submission and activation remain disabled.

## Build boundaries

| Target | Size | Role |
|---|---:|---|
| Mechanics kernel | 345,887 bytes | mechanics-only Node library |
| Browser decision kernel | 907,353 bytes | browser IIFE decision library; not a userscript |
| Headless runtime | 1,601,839 bytes | Node research/self-play runtime |

The reviewed browser host adapter and complete request transport are later production-readiness work. They do not block the current offline Phase 1 provider/root work.

## Next handoff

Continue the Phase 1 sequence above. Do not fit a model from the current 960-profile Tier 1 diagnostic matrix. Do not request a live capture or open the pinned dataset as a prerequisite. Re-open Plan 06 Section 6 before choosing any subsequent phase.
