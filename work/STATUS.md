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

## Delivered on the active Phase 1 branch

PR #18 adds a rule/evidence-derived diagnostic matrix for all 12 classes × both modes (87 class/skill memberships × 2 = 174 rows). Each row carries the four Plan 06 classifications and exact evidence scopes. R182/R187 stay 5v5-only, R188 and R190 Judgment Bash/Oath remain separate 1v1/5v5 scopes, and R189 Heal/Revive no-advanced-resource readiness does not waive target/status/other gates. The matrix is Tier 1 diagnostic only: no class-to-resource inference, no authenticated actor loadouts, and no root qualification.

The Engine-owned provider now accepts an explicit `offlineActorLoadoutManifests` set with exactly one manifest for every roster actor. Each manifest binds actor ID, class, side, mode, scenario, initial-state cluster, seed, canonical class-kit hash, selected skill subset, and explicit synthetic assumption. The set must share one root identity and is included in the Engine's existing full decision-state digest. These manifests remain `TIER1_SYNTHETIC_ASSUMPTION_ONLY`; actor loadouts are not authenticated and Tier 0 eligibility remains false. Without manifests, the previous embedded reference-kit fallback remains explicitly reference-only.

The tests exposed and corrected a latent strict callback-binding defect: the native action catalog now uses its already-imported Engine SHA-256 helper instead of an undefined `crypto.createHash` path.

R511 adds a scheduler-bound candidate root receipt using `buildInterleavedTurnOrder` and `createInterleavedTurnProvider.initializeState` from `src/core/turn_scheduler.js`. Every root requires explicit side order, active actor, decision phase and cycle-eligibility snapshot; the phase is caller-declared (not inferred by the scheduler) and is included with the scheduler state, initiative order, complete roster and actor-bound manifests in the Engine decision digest. Root admission and Tier 0 eligibility remain disabled.

R512 adds an explicit synthetic root-cluster receipt assembler. It requires at least two roots, unique seeds and distinct non-seed decision-state signatures; it reports observed variation axes and rejects seed-only pseudo-diversity. The passing fixture contains two distinct 1v1 root states, exercises the exact R188 Judgment Bash/Oath readiness scope, and confirms that an unresolved Slash sibling is quarantined without dropping the legal Judgment Bash sibling. The cluster receipt expressly does not claim statistical independence or exhaustive legal-sibling proof.

PR #20 added R514, a scoped independent legal-sibling audit. It verifies the R511 root/roster/manifest binding, independently reconstructs living non-vacant enemy targets for supported ordinary attacks, rechecks exact skill/resource/mode readiness, and re-evaluates each canonical action envelope through a fresh provider instance. The envelope call must echo all eight native callback-binding fields, with the request SHA-256 computed from the full normalized callback request. Candidate comparison is multiplicity-aware and records missing, extra, duplicate and unverified siblings separately. Unsupported or incomplete skill/target/resource/effect rows are quarantined.

The passing R514 regression fixture proves the exact R188 Judgment Bash/Oath 1v1 target sibling, leaves Slash quarantined for its missing exact 1v1 resource pair, and injects missing, extra, duplicate, quarantined-skill, and tampered callback-echo cases. This is only an ordinary-attack audit slice; it does not prove every skill/domain or every 5v5 cohort. `allLegalSiblingsProven` remains false globally.

R515 adds a six-root 5v5 audited cluster across Paladin and Archer actors. Four Paladin/Oath roots exercise every R190 Judgment Bash current-meter value (25, 50, 75, 100) plus the R182 Slash/Oath 5v5 pair; two Archer/Focus roots exercise the R182 Back Stab/Focus and Power Slash/Focus pairs. Every root binds ten synthetic actor manifests, and each selected attack is independently reconstructed against all five living enemy targets. The independent audit matched all 10 expected siblings per root (60 root/action/target sibling checks across the six roots), with zero missing, extra, duplicate or unverified candidates. The fixture varies acting ally, class/inventory, resource state, positions, HP, shields and initiative order. It remains Tier 1 synthetic evidence; it does not authenticate loadouts or prove all 5v5 skills/classes/resource pairs.

PR #19 tightened `publicUnitFields` and `actorPrivateFields` so caller-supplied lists must be subsets of the declared allowlists. End-to-end canaries cover actor-policy observations, scheduler/action projection, public turn/decision/history context and value-feature extraction. Unknown profile/build data, opponent-private stats, raw IDs, backend action IDs, scheduler queue data, private logs and future fields are excluded; only declared current actor-private stats remain in the actor's explicit private channel.

PR #19 merged to `main` as `990f3c1bca3e1959af91f3b67f16351b193a8bd1`. Validation [run #47478437984](https://github.com/AEG-1/veyra-model/actions/runs/47478437984) passed all 74 source hashes, all three deterministic builds and output hashes, the full smoke/equivalence suite and the new feature-boundary canaries. Post-merge `main` validation run #47478520743 is in progress.

PR #18 was merged to `main` as `fdd9b5eba71c139e6357b8d3ef8ea0be2a8d90e9`. Its code validation [run #47477764650](https://github.com/AEG-1/veyra-model/actions/runs/47477764650) and latest full PR-head validation [run #47477893341](https://github.com/AEG-1/veyra-model/actions/runs/47477893341) passed all 74 source hashes, all three deterministic builds and output hashes, all smoke/equivalence checks, the 174-row matrix test, actor-bound manifest tests, scheduler-bound root tests, synthetic cluster tests, and the fail-closed release guard. Post-merge `main` validation [run #47478033613](https://github.com/AEG-1/veyra-model/actions/runs/47478033613) is in progress. This is validated Phase 1 progress, not Phase 1 completion or root qualification.

## Current Phase 1 work remaining

Expand explicit synthetic root specifications into independently audited clusters across the remaining classes, actors, resources, positions, HP/shields, status/effect states, targets and action compositions where native rules support them. The R512 assembler verifies distinct seeds and distinct decision-state signatures but does not claim statistical independence.

R514/R515/R516 independently audit supported ordinary-attack siblings in 1v1 and 5v5. The consolidated 5v5 cohort has eight roots with unique seeds and distinct non-seed decision-state signatures (not a statistical-independence claim), spanning Paladin, Archer, Berserker and Mage across exact R182/R190 skill-resource scopes. Each root audits two skills against five independently reconstructed living enemy targets: 80 exact matches, zero missing/extra/duplicate/unverified candidates. The missing-sibling canary remains active. All actor loadouts are Tier 1 synthetic assumptions; class-kit membership is reference material, not authenticated actor inventory. R517 now independently audits the bounded R189 Revive domain: every non-vacant same-side target must have consistent alive/HP state; defeated targets require explicit maxHP and shield state; shield overlap is quarantined. The fresh envelope is checked for resourceTransition null, no resource identity/readiness, fixed 10-token cost, 10% HP/shield, one full turn and recipient-owner-turn expiry. Its two-target fixture matches exactly; missing-sibling and shield-overlap canaries pass. R517's Cleric loadout remains a Tier 1 synthetic assumption despite the class/skill membership cell being in the capture-audited set. Heal, generic support and Aegis recipient combinations remain quarantined pending their own independently complete target/rider reconstruction. Global allLegalSiblingsProven remains false. Complete domains remain 0/960 and Tier 0 roots admitted remain 0.

## Current candidate

R508 is the current cumulative Engine (12,785,202 bytes; SHA-256 `23560fa07ae659bebecc97913ea730bdb33fae6ba6456aa7d46dad7969d1ec79`). R507 is its immediate parent. Original R508 fast/slow suites passed 107/107 and 76/76 locally.

## Repository state

PR #15 imported the 74-module R508 modular source into canonical paths. PR #16 corrected the offline inventory provenance scope. PR #17 corrected the priority hierarchy and Gate D demotion. PR #18 implemented and merged the first Phase 1 matrix/provider/scheduler/cluster increment. PR #19 hardened observation allowlists and feature boundaries. PR #20 implemented and merged the R514 scoped independent sibling audit as `bd1ab8ab656b6e94656c710f33bd34692a50457b`. PR #20 final-head validation [run #47480080482](https://github.com/AEG-1/veyra-model/actions/runs/47480080482) passed; post-merge `main` validation [run #47480219524](https://github.com/AEG-1/veyra-model/actions/runs/47480219524) also passed. The latest validation [run #47477893341](https://github.com/AEG-1/veyra-model/actions/runs/47477893341) on its final PR head passed all 74 source hashes, all three deterministic builds and output hashes, the modular smoke/equivalence suite, the 174-row matrix test, actor-bound manifest tests, scheduler-bound root tests, synthetic root-cluster tests, and the fail-closed release-build check. PR #18 post-merge run #47478033613 passed. PR #19 final-head run #47478437984 passed; its post-merge `main` run #47478520743 passed. PR #20 merged to `main` as `bd1ab8ab656b6e94656c710f33bd34692a50457b`; final PR-head validation [run #47480080482](https://github.com/AEG-1/veyra-model/actions/runs/47480080482) passed all 74 source hashes, three deterministic builds/output hashes, smoke/equivalence tests, and the R514 audit canaries. Post-merge `main` run #47480219524 was queued at this handoff update.

PR #22 extends R514/R515 coverage to the six-root, two-class 5v5 cohort: Judgment Bash/Oath under R190 at 25/50/75/100, Slash/Oath under R182, and Back Stab/Focus plus Power Slash/Focus under R182. The 5v5 missing-sibling canary is included. PR-head validation [run #47481258611](https://github.com/AEG-1/veyra-model/actions/runs/47481258611) passed source integrity, all three deterministic builds/output hashes, modular smoke/equivalence tests and the new omission canary. PR #22 merged to `main` as `3a7a7abb9ea6dcb9e5b2a03be543d490358323c6`; post-merge `main` validation [run #47481319837](https://github.com/AEG-1/veyra-model/actions/runs/47481319837) passed. PR #21 was superseded and closed after its missing-sibling canary was integrated into #22.


PR #23 broadens the 5v5 ordinary-attack audit to eight roots across Paladin, Archer, Berserker and Mage: R190 Judgment Bash/Oath at 25/50/75/100, plus R182 Slash/Oath, Back Stab/Focus, Power Slash/Focus, Skullsplitter/Rage, Power Slash/Rage, Fireball/Arcane Charge and Power Slash/Arcane Charge. The cohort exactly matched 80 expected action/target siblings and retained the missing-sibling canary. PR-head validation [run #47481684688](https://github.com/AEG-1/veyra-model/actions/runs/47481684688) passed; PR #23 merged to main as `55f7ec90b64b75e509ad0ca5d70573f560371808`. Post-merge main validation [run #47481746740](https://github.com/AEG-1/veyra-model/actions/runs/47481746740) passed source integrity, all three deterministic builds/output hashes, smoke/equivalence tests and the fail-closed release check.


PR #25 adds R517's independently audited canonical Revive domain under R189. It reconstructs all non-vacant same-side targets from complete alive/HP state, requires maxHP and aggregate/Revive shield state for defeated allies, and quarantines pre-existing shield overlap. Fresh envelopes must prove 10-token cost, resourceTransition null, resourceReadiness not_applicable, 10% HP and shield, one full turn, and recipient-owner-turn expiry. The regression test proves two exact defeated-ally siblings, detects an omitted sibling, and quarantines shield-overlap state. The test's Cleric inventory is Tier 1 synthetic; the R509 capture-audited Revive membership list is used only as a provenance constraint. PR-head validation run #47482433140 and post-merge main validation run #47482480986 passed source integrity, deterministic builds and output hashes, syntax, full modular smoke/equivalence tests, and the fail-closed release check. PR #25 merged to main as f8628d0c585ea6c376afde5861ff217f5530fcb1.


R518 adds a negative Heal boundary canary to the existing R514 sibling-audit test (no new research file). It supplies a positive 1.30 caller-provided pre_poison multiplier, completeness flag and evidence string, then adversarially injects a plausible Heal candidate; R514 must keep the entire Heal domain quarantined and count the candidate as unverified, not exact/missing/extra. This preserves the source-backed boundary while the multiplier composition and target/rider set remain incomplete.

PR #27 adds the R518 negative Heal boundary canary to the existing R514 test, with no new research file or production source changes. Even when the actor supplies a positive 1.30 pre_poison multiplier, complete=true, stage and caller-written evidence, an injected Heal candidate remains quarantined and is counted as unverified (not missing or extra). PR-head CI [run #47482852244](https://github.com/AEG-1/veyra-model/actions/runs/47482852244) and post-merge main CI [run #47482911118](https://github.com/AEG-1/veyra-model/actions/runs/47482911118) passed all 74 registered source/data hashes, deterministic builds and generated output hashes, full modular smoke/equivalence tests and the fail-closed release check. PR #27 merged to main as `1d298dbe5f2170946ef27da4aef12151efc995e1`.

The original 12.8 MB monolith is intentionally not committed. Therefore its original 107/107 fast and 76/76 slow suites remain local-only; the legacy monolith CI job is skipped. The modular build is independently reproduced by GitHub CI, but this is not a complete userscript or production release. Full R455 and R457 receipts remain outside the repository.

The workspace remains compact: 74 registered modules, scripts/tests/build metadata, and exactly two files under `work/`. Generated `dist/` outputs remain ignored and reproducibly rebuilt.

## Evidence boundaries

The `skill_book.json` file contains 12 class kits and 87 class/skill membership cells; its own note capture-audits only three Revive memberships and labels the other 84 as reference data unless separately audited. The provider now exposes this mixed provenance. This limits which inventory rows can be claimed Tier 0; it does **not** make capture collection the next Phase 1 task.

The `roleOf` map has only eight class mappings and is a helper, not authenticated live actor-role evidence. There is no complete class-to-advanced-resource map. Exact skill/resource pairs remain scoped to their observed/rule-defined conditions; do not generalize them to classes. Model fitting, calibration, promotion and qualification remain locked until the later Plan 06 acceptance criteria pass. Production submission and activation remain disabled.

## Build boundaries

| Target | Size | Role |
|---|---:|---|
| Mechanics kernel | 345,887 bytes | mechanics-only Node library |
| Browser decision kernel | 907,666 bytes | browser IIFE decision library; not a userscript |
| Headless runtime | 1,663,161 bytes | Node research/self-play runtime |

The reviewed browser host adapter and complete request transport are later production-readiness work. They do not block the current offline Phase 1 provider/root work.

## Next handoff

Continue broadening the bounded 5v5 ordinary-attack audit across additional exact R182 skill/resource pairs and classes. Heal remains quarantined: the reducer requires a complete state-derived pre_poison multiplier, but R445 only validates a caller-supplied multiplier and evidence string, and the current client-state adapter does not supply a derivable component set. A new R518 regression injects a plausible-shaped Heal candidate with caller-asserted 1.30x completeness and confirms the independent audit still quarantines it. Next, derive all multiplier components from explicit canonical state/rules and the full Heal target/rider domain before enabling any Heal sibling proof; keep generic support and Aegis quarantined. Preserve the eight-root, 80-sibling R516 cohort and R517 Revive exact/missing/shield canaries as bounded regressions, not completeness claims.
