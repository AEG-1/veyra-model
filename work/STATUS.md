# Current work status

**Requirements authority:** [Plan 06](../PLAN.md) is the sole requirements and scheduling authority. The locked Plan 06 SHA-256 remains `82b4c33264ecac373e300b597f4f5993b06df5fda02b84a9407ec5eb4874d08a`. The byte-identical `PLAN.md` blob is present on `main` and every active integration branch. This file is a live handoff, not a second plan.

## Active priority and hard boundaries

Complete and review the implementation-facing Product Architecture and Gate Map, public API ownership/maturity map, data/evidence lineage and runtime trust-flow contracts under Plan 06 §§4–5. Preserve the single cumulative Engine, six population cells, evidence and identity boundaries, and gate dependencies.

- Tier 0, Tier 1 and Tier 2 research remain **[SKIPPED — DEFERRED RESEARCH]** for this work cycle. Section 6 Phases 1 and 2 remain defined but are not the active queue.
- Do not open pinned data/final holdout, capture live sources, train/calibrate/qualify models, promote models, submit live actions or activate production.
- No Plan gate is passed. All ten §9 completion claims and all gate/release flags remain false.
- CI proves only the exact software paths it runs. The absent legacy monolith suite is skipped, not passed, and must not be made a required check.

## Current PR dependency graph

All 14 open PRs remain drafts. Branches are now clean and serialized into two children of the main-based #113 integration parent:

```
main
└─ #113 (architecture/release integration parent)
   ├─ #120 → #122 → #131 → #121 → #130
   └─ #133 → #134 → #135 → #136 → #137 → #138 → #139 → #132
```

### Main parent and WPR identity/receipt chain

- **#113** — main `d9569dc6456ef93ff2d0408809aa28378a30f4be` → `948ec6b56d38581d1daa44fa8d315aafc2833b1c`. Exact-head preflight and full modular workflow passed in [47704169866](https://github.com/AEG-1/veyra-model/actions/runs/47704169866) and [47704174270](https://github.com/AEG-1/veyra-model/actions/runs/47704174270). A later duplicate run was cancelled; the successful runs are on the same unchanged exact head.
- **#120** — one-commit child of #113, head `982f88327645e5f10c5eb2aa0d6b574dd7e7b196`. Exact-head source integrity, builds, modular smoke/equivalence, scale and fail-closed checks passed in [47704926913](https://github.com/AEG-1/veyra-model/actions/runs/47704926913).
- **#122** — one-commit child of #120, head `896d0baabecff5704db0fbaa983c9ffb2e774d06`. Exact-head source integrity, deterministic builds/output hashes, modular smoke/equivalence, scale and fail-closed checks passed in [47705983968](https://github.com/AEG-1/veyra-model/actions/runs/47705983968). The ten identity keys and nested synthetic receipt checks exist, but the class/roster producer is unregistered, composition is `NOT_IMPLEMENTED`, and source authentication remains deferred until the Plan-authorized read-only Gate D boundary. Issue #118 stays open.
- **#131** — one-commit child of #122, head `1b546d57ec540cac1e812cd879fa7744120b3229`; five paths, 1 ahead / 0 behind. The exact-head run [47707629071](https://github.com/AEG-1/veyra-model/actions/runs/47707629071) passed preflight, source integrity, deterministic builds and generated output checks; the full smoke/equivalence step remained in progress at the latest check. It removes the reverse cluster→single-root constraint while retaining exact-root→one-cluster uniqueness. §7.2 remains INCOMPLETE pending final exact-head validation and integrated review.
- **#121** — one-commit child of #131, head `c458ad5bbfdd6fab7678be935f5a13deabe8f9c8`; six paths, 1 ahead / 0 behind. Exact-head run [47707722452](https://github.com/AEG-1/veyra-model/actions/runs/47707722452) passed preflight/source/build/output checks; modular smoke/equivalence remained in progress.
- **#130** — one-commit child of #121, head `0e576804f5ae17695176841757067d4f54c67c2e`; four paths, 1 ahead / 0 behind. Exact-head run [47708451414](https://github.com/AEG-1/veyra-model/actions/runs/47708451414) passed preflight/source/build/output checks; modular smoke/equivalence remained in progress. Its typed receipt envelope binds claim/status, Plan/Engine/artifact hashes and claim-specific evidence bytes. `CLAIM_GATE_VERIFIERS` remains empty: structural receipt validity is not a gate pass.

### Architecture, API and trust-flow chain

- **#133** — one-commit child of #113, head `927f4e47bf951550dd70514d3ffa81065562c7a3`; two paths, 1 ahead / 0 behind. Exact-head full modular workflow passed in [47707633341](https://github.com/AEG-1/veyra-model/actions/runs/47707633341).
- **#134** — one-commit child of #133, head `67fcf683e7ea050950b25c654935bed5d4a76ff5`; three paths. Exact-head full modular workflow passed in [47707855041](https://github.com/AEG-1/veyra-model/actions/runs/47707855041).
- **#135** — one-commit child of #134, head `ee5546002f788596816e2ae09f16a5764a3e1f41`; two paths. Exact-head full modular workflow passed in [47707881422](https://github.com/AEG-1/veyra-model/actions/runs/47707881422).
- **#136** — one-commit child of #135, head `dccd3cebe46ff1875d2124c4e7fe8881268d87e1`; three paths. Exact-head full modular workflow passed in [47707916572](https://github.com/AEG-1/veyra-model/actions/runs/47707916572).
- **#137** — one-commit child of #136, head `15e067bae59ed2921a6ff2bd8f1ac7eb1aaa182a`; two paths. Exact-head full modular workflow passed in [47707946152](https://github.com/AEG-1/veyra-model/actions/runs/47707946152). A later duplicate run was cancelled; the passing exact-head run remains applicable.
- **#138** — one-commit child of #137, head `70948690d6714f4372dc8c2786ef4748ab872bbe`; four paths, 1 ahead / 0 behind. It removes the out-of-scope 40k-row bootstrap scale benchmark from the workflow and repository script, while retaining named WPR contract canaries inside `test:smoke`. Fresh run [47708936668](https://github.com/AEG-1/veyra-model/actions/runs/47708936668) passed preflight and source/build/output checks; modular smoke/equivalence was still running.
- **#139** — one-commit child of #138, head `fbf5a84dd5bc184fbe0b88b972494e416d667d96`; two paths, 1 ahead / 0 behind. It asserts the exact 13-node/13-edge runtime trust flow, Gate E-only transport authorization, safe ambiguity reconciliation, accepted-event journaling and the locked/no-submission alternative. Fresh run [47708968091](https://github.com/AEG-1/veyra-model/actions/runs/47708968091) passed preflight; modular smoke/equivalence is running after retrying a cancelled job.
- **#132** — one-commit child of #139, head `14e861f572cb33857ba87afef88c034674994c6d`; three paths, 1 ahead / 0 behind. It maps the mechanics-kernel, headless and browser-decision public APIs and strengthens exact export/hash-contract canaries. Fresh run [47709033862](https://github.com/AEG-1/veyra-model/actions/runs/47709033862) passed preflight; modular smoke/equivalence was still running.

All PRs remain draft until each exact-head check is green and the final integrated tree is reviewed. Do not merge siblings or stale ancestors independently. A successful test on a parent/earlier head does not validate a descendant.

## Open issues and governance

- **#3 — branch protection:** `main` still reports `protected=false` and the ruleset list is empty. The connected identity reports admin/maintain access, but the available integration has no branch-protection/ruleset write action and the detail-read endpoint returns 403. Apply PR-required review, no force-push/delete and the two stable checks (`Repository preflight`, `R508 modular integrity, builds and smoke tests`) via repository Settings, then verify the API. Do not require the absent monolith suite.
- **#118 — §7.1 identities:** all ten named identity fields and nested synthetic cross-checks now exist in #122. Keep open because the external class/roster producer is not registered, composition is `NOT_IMPLEMENTED`, and caller-supplied digest bytes do not independently reproduce actual roster composition or authenticate the source.
- **#5 — offline provider/Tier 0 roots:** explicitly deferred. Do not resume Phase 1 provider/root work or create competing implementation branches.

## Branch hygiene

The branches API currently returns **164 refs** (162 `work/*`, plus `main` and the R508 import ref). The two graphs above own all 14 open PR heads. Representative unassociated Phase 1/WPR history branches have last commits from earlier on 2026-12-06 or 2026-12-05 and are not active PRs. Preserve them as historical evidence; do not restart or delete them solely to reduce branch count.

## Safety state

Production submission and activation remain disabled. No pinned data/final-holdout access, source capture, confirmatory training/calibration, model qualification, promotion or activation is authorized. Preserve Plan 06 thresholds, populations, evidence tiers, sample floors, split/bootstrap rules, dependencies and release controls unchanged.
