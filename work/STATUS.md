# Current work status

**Requirements authority:** [Plan 06](../PLAN.md) is the sole requirements and scheduling authority. Locked Plan SHA-256: `82b4c33264ecac373e300b597f4f5993b06df5fda02b84a9407ec5eb4874d08a`. Plan bytes remain unchanged on the active branches.

## Active priority and hard boundaries

Complete and review the implementation-facing Product Architecture and Gate Map, API ownership/maturity map, evidence lineage and runtime trust-flow contracts under Plan 06 §§4–5. Preserve the single cumulative Engine, six population cells, actor-information authority, WPR/Strategic Move separation, exact evidence identities and gate dependencies.

- Before PR #141 merges, Tier 0/1 cohorts remain deferred; do not start root generation/admission early. The user has authorized a post-merge schedule: after #141 merges to `main`, resume Tier 0 canonical/rule-derived work and Tier 1 synthetic-assumption research for Strategic Move, following Section 6 Phases 1–3. Tier 2 remains deferred. WPR §7.1 is separate and may remain INCOMPLETE.
- Do not open pinned data or final holdout, capture live sources, train/calibrate/qualify models, promote models, submit live actions or activate production.
- No Plan gate is passed. All ten §9 completion claims and all gate/release flags remain false.
- CI proves only the exact software paths it exercises. The absent legacy monolith suite is skipped, not passed, and must not be a required check.

## Consolidated integration candidate

**PR #141** is the single integration candidate, based directly on `main`. It combines the WPR identity/receipt/release contracts, architecture/API/runtime trust-flow contracts, and the separate action-counterfactual versus terminal-match outcome path.

```
main
└─ #113
   └─ #133 → #134 → #135 → #136 → #137 → #138 → #139 → #132
      └─ #141 (consolidated architecture + WPR + counterfactual integration)
```

The source WPR chain (#120 → #122 → #131 → #121 → #130) and the former counterfactual lineage source PR #140 are incorporated into #141 by exact-file integration. PR #140 is closed as superseded; its branch/history is retained. Keep source PRs draft until #141 exact-head validation and independent review pass. PR #143's two-file API/canary delta is now folded into #141; keep #143 draft/open until the consolidated head validates, then close it as superseded while retaining its branch.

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

- **#141** — sole consolidated integration candidate on `work/plan06-final-integrated-architecture-wpr`, now targeted directly at `main`. It carries the complete §§4–5 architecture/API/evidence-lineage/runtime-trust work, WPR identity/receipt/gate contracts, explicit counterfactual opponent-policy callback requirement and positive/negative synthetic-only callback canaries. Live PR #141 metadata is the exact-head/CI authority; this file is a handoff, not a self-referential SHA ledger.
- Earlier exact-head runs exposed and drove fixes for the single Gate D identity, four-column WPR API row, and browser decision source inventory. Those corrections are incorporated; ancestor runs are historical and do not validate the current head.
- Exact-head PR run [#47714953929](https://github.com/AEG-1/veyra-model/actions/runs/47714953929) passed source/data integrity, deterministic builds and output identity/hash checks, gate-map, runtime-trust, architecture/API, evidence-lineage, release-identity and WPR contract suites. It then failed at the positive synthetic-only R173 callback canary because the test fixture omitted `dotOwnerStartTicksApplied`, a required explicit boolean in native owner-turn preparation. The fixture now sets the initial-state value to `false`; this is test-only and does not alter runtime behavior.
- The same review delta restores the durable mechanics-kernel, headless-runtime (74-root-property/namespace/controller/facade) and browser decision-library public API inventories in `docs/IMPLEMENTATION_API_BINDINGS.md`, and asserts the returned `opponentPolicy` `{id, version, configHash}` identity bundle in the positive callback canary. These two-file changes have been folded into this consolidated branch. Fresh full validation must run on this new exact head; the failed run above remains a failure, not a pass.
- **#142** — closed as superseded after its callback-hardening delta was integrated into #141. The consolidated candidate rejects a missing/null `opponentPolicy` even when plausible policy ID/version/configuration and legal-provider metadata are supplied. Registered headless smoke now covers both rejection and a positive synthetic-only run that proves the explicit callback is invoked on the opponent continuation path. The source branch/history is retained; #141's exact-head CI is the sole validation target.
- **#140** — closed as superseded by #141 after all unique deltas were integrated: action-counterfactual versus terminal-match lineage, Gate X exclusion from internal reachability, and the concrete R173/R267/R236 API/ownership mapping with drift and namespace smoke tests. Its source branch/history is retained; no unique changes were discarded.
- **#138/#139/#132** — benchmark scope, runtime trust flow and API map source changes are incorporated. Their source-head CI does not validate the consolidated tree.
- **#120/#122/#131/#121/#130** — WPR identity, ancestry, gate-closure and receipt source changes are incorporated. Their source-head CI does not validate the consolidated tree.

**Acceptance-fix integration snapshot — 2026-12-07**

- **#141** remains the frozen, open, unmerged parent at `5b12d7702a1e4c9b8a5059cfaaa440ff14c6c145`. Do not merge it yet.
- **#144** current head is `2c08322df27f174ccfd068e4adb6005c74591bc8`. Exact-head run `#47721607854` completed successfully, including repository preflight, registered source/data integrity, deterministic builds, generated-output identity/syntax, modular smoke/equivalence and fail-closed release validation. The legacy monolith suite was skipped because the artifact is absent. The earlier approval is anchored to an older head and does not approve this current SHA.
- **#145** current head is `661ad549f9e8796bcb7a25185fefd04b8f0a6443`. Exact-head workflow `#47720350834`, attempt 2, passed the enabled modular checks; the legacy monolith suite was skipped because the artifact is absent. The owner reviewed and approved this exact head for integration. Its ten claims remain false.
- The corrections are composed on one ordered descendant: draft **PR #149**, branch `work/plan06-acceptance-fixes-integrated`, targeting the frozen #141 branch. #144 is the first parent; #145 is the second parent. The reviewed comparison contains exactly 22 expected paths, including the directed `work/CURRENT_ENGINE.json` and `work/STATUS.md` refresh. Neither child is a separate merge candidate.
- Full exact-head CI must pass on the final #149 branch head, followed by independent review of the combined diff, before considering #141 for merge. This status-file refresh itself advances the branch; the new final-head run and live PR/Actions metadata are authoritative.
- **#146 Gate P rollback work remains paused/deferred and is excluded from this descendant.** No Gate P, rollback, deployment or release work is to be resumed.

All ten §9 values remain false; `CLAIM_GATE_VERIFIERS` remains empty; no Plan gate has passed; production submission and activation remain disabled. The absent legacy monolith suite remains skipped, not passed. Do not merge #141 or reuse green ancestor runs.

## Qualification and governance blockers

- **§7.1:** external class/roster producer unregistered, composition `NOT_IMPLEMENTED`, caller digest does not independently reproduce/authenticate actual roster composition. Keep Issue #118 open.
- **§7.2:** many-roots/one-cluster correction and canaries exist; remain **INCOMPLETE** until consolidated exact-head CI and integrated review pass.
- No confirmatory WPR model was fitted/calibrated, no final holdout was opened/scored and no Gate C/WPR qualification is claimed.
- **#3 branch protection:** `main` remains `protected=false` with no rulesets. Apply PR-required review, no force-push/delete and stable checks `Repository preflight` plus `R508 modular integrity, builds and smoke tests` through repository Settings, then verify by API. The available integration has no protection/ruleset write action.
- **#5 Strategic Move Phase 1:** do not start Tier 0/1 cohorts before #141 merges. After merge, start the authorized Phase 1–3 Tier 0/1 Strategic Move work. Current R509 baseline: 174 matrix rows, 0 complete, 6 conditional, 90 synthetic-assumption-only, 78 unresolved; 6 Heal rows and 72 resource-readiness rows remain unresolved. Existing R510–R514 roots are Tier 1-only and do not prove complete legal-sibling coverage. Tier 2 stays deferred.

## Historical corpus provenance and intake boundary

Issue #148 records an owner-attested historical PvP log corpus. The owner states that recorded game logs were used to reconstruct the owner-authored skill catalogue/rules model and tune R508, and that the game observations are publicly available in-game. This is an owner attestation, not independent source verification.

- Archive filename: `ezyZip.zip`; 20 NDJSON shards; owner-reported size 502,170,934 compressed bytes and 9,995,754,059 uncompressed bytes. The archive is to remain in immutable external storage; no raw bulk corpus or identifiable rows belong in Git.
- The owner-reported archive “SHA-256” value is `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3a3be0053`. It is only 60 hexadecimal characters, not a well-formed SHA-256 digest. Treat it as an unverified reported value until the archive is re-hashed or the owner supplies a corrected digest. Full ZIP CRC validation and full-corpus parsing have not been completed.
- The bounded sample described in #148 parsed 97,602 records from the first up to 5,000 rows per shard with no sample parse failures. Sample timestamps were 2026-11-02 UTC. The archive header reports version `0.5.3.0`, while sampled match summaries report `0.5.2.0`; this discrepancy remains unresolved. The 43 skill names observed in the sample are coverage observations only, not proof of catalogue completeness, class membership or legal kits.
- Provenance conflict remains open: `data/skill_book.json` attributes skill definitions to the `eng_v3dev.js MODEL block`; the owner states the catalogue/model was reconstructed from recorded logs, not independently extracted from client source. Preserve both attributions and reconcile with evidence; do not silently overwrite either.
- **Work Package A only** (read-only archive integrity/schema inventory and reproducible family-separated Parquet conversion) is assigned to `dusk-wolf` under #148. It is non-qualifying preparation outside the canonical Engine branch. Work Packages B–D remain unassigned/deferred until the Phase 1 schedule resumes after #141 acceptance.
- No archive opening for Gate D, source verification, catalogue/rule edits, mechanic promotion, Tier 0 roots/cohorts, rollouts, fitting, calibration, holdout access, qualification or release is authorized by #148. Current source verification and Gate D admission remain false.

## Branch hygiene

At this inventory read, the branches API returned 169 refs: `main`, 15 heads associated with open PRs, and 153 additional work refs with no open PR. Many are historical `work/phase1-*`, `work/r*` and `work/wpr-*` branches. They are preserved evidence/history, not an active queue. Do not bulk-delete them or resume deferred work from a branch name. Once #141 is green and reviewed, close superseded source PRs while retaining branch history.

## Safety state

Production submission and activation remain disabled. No pinned data/final-holdout access, source capture, confirmatory training/calibration, qualification, promotion or activation is authorized. Preserve Plan 06 thresholds, populations, sample floors, split/bootstrap rules, evidence tiers, gate dependencies and release permissions unchanged.
