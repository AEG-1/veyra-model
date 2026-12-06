# Current work status

**Authority:** [Plan 06](../PLAN.md) is the sole requirements and scheduling authority. This file is a concise implementation handoff, not a second plan or a run diary.

## Active priority — Product Architecture and Gate Map (Plan 06 §§4–5)

Complete and review the implementation-facing [Product Architecture and Gate Map](../docs/PRODUCT_ARCHITECTURE_AND_GATE_MAP.md) and its [implementation API bindings](../docs/IMPLEMENTATION_API_BINDINGS.md). The design must cover the single cumulative Engine, logical components and ownership, all six controller/mode cells, actor-information authority, data/control flow, trust boundaries, artifact identities, terminal outcomes, and Gates A/B/C/Q/P/D/E/X with exact entry, dependency, exit, blocked, deferred and not-run states.

The architecture and API documents are subordinate to Plan 06. They do not change acceptance, thresholds, populations, evidence tiers, gate order or release controls.

## Explicit scheduling boundary

- **Tier 0 — [SKIPPED — DEFERRED RESEARCH].**
- **Tier 1 — [SKIPPED — DEFERRED RESEARCH].**
- **Tier 2 — [SKIPPED — DEFERRED RESEARCH].**

Section 6 Phases 1 and 2 remain defined and unchanged; they are not the current work queue. Preserve existing diagnostic evidence as historical, non-qualifying material. Do not create additional evidence cohorts or Phase 1 branches, open the pinned dataset, run live captures, fit/calibrate/qualify models, score final holdouts, promote models, enable action submission, or activate production. Resume deferred work only when the user changes the schedule.

## Current architecture/release state

- The architecture document now describes the six product configurations and the Plan 06 gate map. The companion API table identifies concrete exported entry points, source modules, input/output ownership and maturity limits.
- The release manifest has the ten independent Plan 06 §9 completion labels. They remain false; no PASS receipt, gate completion or production authorization is claimed.
- The release builder and its tests enforce fail-closed completion-claim metadata and receipt byte/path integrity. A structurally valid receipt envelope is not, by itself, proof that a gate-specific claim is true.
- The modular R508 browser decision artifact remains a library, not a complete host userscript. Live transport and activation remain disabled.
- The recorded action-domain matrix remains diagnostic only: 174 rows (0 complete, 6 conditional, 90 synthetic-assumption-only, 78 unresolved), 0/960 complete candidate domains, and 0 Tier 0 roots admitted.

## Integration graph — 2026-12-06

**Actual PR graph:** #113 is the only main-based parent. #120 is its child. The descendants fork from the same stale #120 base:

```
main
└─ #113
   └─ #120
      ├─ #122
      │  └─ #131
      └─ #121
         └─ #130
```

This is a forked DAG, not a validated linear stack. #121 and #122 both branch from pre-#128 #120 head `bed92063` and both edit the same integration-owned files: `SHA256SUMS_SOURCE.txt`, `build/module-registry.json`, `docs/PRODUCT_ARCHITECTURE_AND_GATE_MAP.md`, `work/CURRENT_ENGINE.json`, and `work/STATUS.md`. Merging these sibling branches independently would risk overwriting source pins, registry totals and status. **Required integration order:** validate/rebase #113 → rebase and validate #120 → stabilize #122 → rebase and validate #131 → rebase #121 onto the integrated #131 head → validate #130. Keep all PRs draft until their exact integrated heads pass; do not open another lane.

| PR | Current scope/head | Required disposition |
|---|---|---|
| [#113](https://github.com/AEG-1/veyra-model/pull/113) | Main-based architecture/release parent, head `e7bc24df`. Predecessor head `7117fe19` passed full registered modular run #47668230817. The newer byte-semantics correction has exact-head run #47669084659 in progress. | Draft. Require the exact latest head to pass before considering it validated; no merge on predecessor receipts. |
| [#120](https://github.com/AEG-1/veyra-model/pull/120) | Controller topology and terminal identity, head `390e6a6f`; #128 source-pin repair is merged into this branch. | Exact-head run #47667596728 passed all registered modular checks. Still stale/non-mergeable against #113 base `c8a0c212`; rebase onto the current #113 head and rerun. |
| [#122](https://github.com/AEG-1/veyra-model/pull/122) | Plan §7.1 population/class-roster identity crosswalk, head `26c0c524`. | Prior exact-head run #47669055386 passed source/build/output checks but failed smoke: all six cells reported `WPR_POPULATION_CONTRACT_INVALID`. Root cause was passing `sample.populationDomainContract.contract` although sample already held the normalized contract body. Commit `a1e6f32d` corrects the call to the already-validated local wrapper. Commit `26c0c524` atomically updates the WPR sidecar, module registry and Engine manifest. Fresh exact-head run #47669593674 is in progress. Preserve all assertions; §7.1 remains incomplete. |
| [#131](https://github.com/AEG-1/veyra-model/pull/131) | Plan §7.2 shared-ancestry correction, head `c3f97667`, based on older #122 head `b823e485`. | Draft/non-mergeable. Exact-head run #47617834702 passed source/build/output checks but failed smoke. Preserve one-root-hash→one-cluster uniqueness while allowing distinct roots to share one cluster; count independence by unique clusters. Rebase only after #122 is stable. |
| [#121](https://github.com/AEG-1/veyra-model/pull/121) | Gate dependency closure, head `ea7440e9`, sibling of #122 off pre-#128 #120. | Draft. Run #47610783849 passed only on its old base. Rebase after #122/#131; carry forward shared-file fixes and recompute all registry totals from the final registry. |
| [#130](https://github.com/AEG-1/veyra-model/pull/130) | Plan §9 completion-claim receipt semantics, head `d925dacd`, child of #121. | Draft with CHANGES_REQUESTED review. CI passed on its old base, but generic non-empty payload plus recomputed hash is not gate evidence. Require safe digest-bound evidence artifacts and claim-specific validators; absent verifier means no PASS. |

Merged supporting children: #127 adds the implementation API map to #113; #128 repairs WPR source identity in #120. Their exact-head green runs do not validate downstream or updated parent heads.

Closed superseded PRs #104, #123, #124, #125, #126 and #129 are inert history. #131 supersedes #124; #130 is the canonical §9 receipt lane. Do not revive them.

## Open issues

- [#118](https://github.com/AEG-1/veyra-model/issues/118) preserves the §7.1 identity-crosswalk acceptance. It does not authorize holdout access or model work; its current PR implementation is blocked as shown above.
- [#5](https://github.com/AEG-1/veyra-model/issues/5) preserves future offline-provider/root requirements and is explicitly deferred. Its stale “Phase 1 is active” wording has been removed.
- [#3](https://github.com/AEG-1/veyra-model/issues/3) requires owner/admin configuration of main branch protection. Main is unprotected; the connected access has no admin/maintain permission, so this remains externally blocked.

## Qualification and safety state

No Plan gate is reported as passed. No pinned dataset/final holdout was opened or scored; no confirmatory model was trained/calibrated; no source capture, promotion, action submission or activation occurred. Keep every Plan 06 threshold, evidence definition, population, split/bootstrap rule, gate dependency and release permission unchanged.
