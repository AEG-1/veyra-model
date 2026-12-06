# Current work status

**Requirements authority:** [Plan 06](../PLAN.md) is the sole requirements and scheduling authority. Locked Plan SHA-256: `82b4c33264ecac373e300b597f4f5993b06df5fda02b84a9407ec5eb4874d08a`. Plan bytes remain unchanged on the active branches.

## Active priority and hard boundaries

Complete and review the implementation-facing Product Architecture and Gate Map, API ownership/maturity map, evidence lineage and runtime trust-flow contracts under Plan 06 §§4–5. Preserve the single cumulative Engine, six population cells, actor-information authority, WPR/Strategic Move separation, exact evidence identities and gate dependencies.

- Tier 0, Tier 1 and Tier 2 research remain **[SKIPPED — DEFERRED RESEARCH]** for this work cycle. Section 6 Phases 1 and 2 remain defined but are not the active queue.
- Do not open pinned data or final holdout, capture live sources, train/calibrate/qualify models, promote models, submit live actions or activate production.
- No Plan gate is passed. All ten §9 completion claims and all gate/release flags remain false.
- CI proves only the exact software paths it exercises. The absent legacy monolith suite is skipped, not passed, and must not be a required check.

## Consolidated integration candidate

**PR #141** is the single integration candidate, based on the current architecture/API/trust-flow head. It combines the WPR identity/receipt/release contracts, architecture/API/runtime trust-flow contracts, and the separate action-counterfactual versus terminal-match outcome path.

```
main
└─ #113
   └─ #133 → #134 → #135 → #136 → #137 → #138 → #139 → #132
      └─ #141 (consolidated architecture + WPR + counterfactual integration)
```

The source WPR chain (#120 → #122 → #131 → #121 → #130) and the former counterfactual lineage source PR #140 are incorporated into #141 by exact-file integration. PR #140 is closed as superseded; its branch/history is retained. Keep the remaining source PRs draft until #141 exact-head validation and review pass.

## Integrated contributions

- Six-cell controller topology, actor authority and non-binary terminal-outcome audit remain separate from Strategic Move action ranking.
- The R173 paired counterfactual runner requires an explicit caller-supplied `opponentPolicy` callback; a missing callback fails closed instead of silently using the lexicographic action fallback. This remains research-only and authorizes no evidence generation. A registered positive synthetic-only headless canary exercises an actual opponent turn and asserts callback invocation; a separate negative canary rejects omission. Neither canary qualifies the research API.
- All ten §7.1 identities are represented and propagated through synthetic row/split/model-selection/calibration/cell/matrix receipt checks. The external class/roster producer remains unregistered and actual composition is not independently reproduced/authenticated. §7.1 remains **INCOMPLETE**.
- §7.2 root ancestry permits many distinct root hashes per cluster while retaining one cluster per exact root. Independence uses unique cluster IDs. Positive and negative canaries are included; §7.2 remains **INCOMPLETE** until the consolidated exact-head workflow and review pass.
- Gate dependency closure and typed, claim-specific, byte-verified §9 receipts are included. `CLAIM_GATE_VERIFIERS` remains empty; all ten completion claims stay false.
- The evidence graph distinguishes action-level decision counterfactuals/rollouts from terminal match outcomes. It has 25 internal nodes and 24 predecessor contracts. Gate X is intentionally excluded from internal reachability because it is independently checked by the gate-map contract.
- Runtime trust tests enforce Gate E-only transport authorization, ambiguity reconciliation and locked/no-submission behavior.
- The unrelated 40k-row WPR scale benchmark and script are removed from active CI. Named exact-calibration, reportable-gap and Annex A contract fixtures remain explicitly non-qualifying in `test:wpr-contracts`.

## Current PR/CI handoff

- **#141** — sole consolidated integration candidate on `work/plan06-final-integrated-architecture-wpr`, based on #132. It carries the complete §§4–5 architecture/API/evidence-lineage/runtime-trust work, WPR identity/receipt/gate contracts, and explicit counterfactual opponent-policy callback requirement. The current handoff commit also corrects `CURRENT_ENGINE.json` to keep active architecture priority, current next-work item and actual connected permission/tooling facts while preserving updated source registry and headless output identities. Live PR #141 metadata is the exact-head/CI authority; this file is a handoff, not a self-referential SHA ledger.
- Exact-head run [#47710083050](https://github.com/AEG-1/veyra-model/actions/runs/47710083050) passed preflight, 74-source integrity, deterministic builds and output hashes, then exposed the split-D gate overview. That was corrected to one Plan-level `D — source verification` row; D admission and closeout remain staged states in the machine-enforced dependency table.
- Follow-up exact-head run [#47710816661](https://github.com/AEG-1/veyra-model/actions/runs/47710816661) passed preflight, source integrity and deterministic builds/output hashes, and the corrected single-D assertion passed. Smoke then found the WPR API-map table row had only three columns because inputs and outputs had been combined. The API row is now restored to four columns. Run [#47711089270](https://github.com/AEG-1/veyra-model/actions/runs/47711089270) passed gate-map, runtime-trust, architecture and API table parsing, then found the browser decision source entry `src/entry/player_decision_kernel_r508.js` missing from the UI/build component surface. The actual source path is now included in that component's inventory; the ownership test remains strict.
- **#142** — closed as superseded after its callback-hardening delta was integrated into #141. The consolidated candidate rejects a missing/null `opponentPolicy` even when plausible policy ID/version/configuration and legal-provider metadata are supplied. Registered headless smoke now covers both rejection and a positive synthetic-only run that proves the explicit callback is invoked on the opponent continuation path. The source branch/history is retained; #141's exact-head CI is the sole validation target.
- **#140** — closed as superseded by #141 after all unique deltas were integrated: action-counterfactual versus terminal-match lineage, Gate X exclusion from internal reachability, and the concrete R173/R267/R236 API/ownership mapping with drift and namespace smoke tests. Its source branch/history is retained; no unique changes were discarded.
- **#138/#139/#132** — benchmark scope, runtime trust flow and API map source changes are incorporated. Their source-head CI does not validate the consolidated tree.
- **#120/#122/#131/#121/#130** — WPR identity, ancestry, gate-closure and receipt source changes are incorporated. Their source-head CI does not validate the consolidated tree.

All PRs remain drafts until #141 passes preflight, registered source/data integrity, deterministic builds/output hashes, full modular smoke/equivalence and fail-closed release check. Do not merge source PRs independently or reuse green ancestor runs.

## Qualification and governance blockers

- **§7.1:** external class/roster producer unregistered, composition `NOT_IMPLEMENTED`, caller digest does not independently reproduce/authenticate actual roster composition. Keep Issue #118 open.
- **§7.2:** many-roots/one-cluster correction and canaries exist; remain **INCOMPLETE** until consolidated exact-head CI and integrated review pass.
- No confirmatory WPR model was fitted/calibrated, no final holdout was opened/scored and no Gate C/WPR qualification is claimed.
- **#3 branch protection:** `main` remains `protected=false` with no rulesets. Apply PR-required review, no force-push/delete and stable checks `Repository preflight` plus `R508 modular integrity, builds and smoke tests` through repository Settings, then verify by API. The available integration has no protection/ruleset write action.
- **#5 offline provider/Tier 0 roots:** explicitly deferred; do not restart Phase 1 provider/root work.

## Branch hygiene

At this inventory read, the branches API returned 169 refs: `main`, 15 heads associated with open PRs, and 153 additional work refs with no open PR. Many are historical `work/phase1-*`, `work/r*` and `work/wpr-*` branches. They are preserved evidence/history, not an active queue. Do not bulk-delete them or resume deferred work from a branch name. Once #141 is green and reviewed, close superseded source PRs while retaining branch history.

## Safety state

Production submission and activation remain disabled. No pinned data/final-holdout access, source capture, confirmatory training/calibration, qualification, promotion or activation is authorized. Preserve Plan 06 thresholds, populations, sample floors, split/bootstrap rules, evidence tiers, gate dependencies and release permissions unchanged.
