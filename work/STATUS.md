# Current work status

**Active authority:** [Operating Plan 07](../PLAN.md), merged to `main` in [#151](https://github.com/AEG-1/veyra-model/pull/151) as `15ff28775c6c812048d9088a1ab0ed712f3b301d`.  
**Historical predecessor:** [Plan 06, preserved verbatim](../history/PLAN_06_LOCKED.md), prior SHA-256 `82b4c33264ecac373e300b597f4f5993b06df5fda02b84a9407ec5eb4874d08a`.  
**Latest main commit at status update:** `757eadf01078f65cd62299d764ce20c0674190f1`, after PR #166 (public Parquet distribution plumbing).
**Plan 07 baseline CI:** [run #47725765341](https://github.com/AEG-1/veyra-model/actions/runs/47725765341) passed on the rebaseline merge commit; [run #47725828736](https://github.com/AEG-1/veyra-model/actions/runs/47725828736) passed the manifest update.  
**Phase 1 adapter CI:** exact PR-head [run #47729229454](https://github.com/AEG-1/veyra-model/actions/runs/47729229454) passed registered integrity, deterministic builds, output hash/syntax, modular smoke/equivalence including R250, and fail-closed release checks. The legacy R508 monolith suite was skipped because its standalone source is absent; skipped is not passed.

## Current execution queue (subordinate to PLAN.md)

**Phase 0 — INCOMPLETE / ACTIVE PRIORITY.** Issue #169 is the owner decision record for the five product-surface questions in `PLAN.md` §3 plus the evidence/authority terminology agreement. Deployment surface, authorized actor, initial mode/class/action scope, autonomy level and WPR value remain unresolved; no worker should guess these from Plan 06 branches or prior issue descriptions.

**Phase 1 — BLOCKED.** Issue #152 has delivered a careful report, but the exact current PvP client artifact/build is unavailable in project materials. Its modeled endpoint/role/cursor/freshness claims remain modeled or owner-attested. The Phase 1 modeled-adapter deliverable #153/#154 is complete; it does not remove the client-source blocker.

**Phase 2 — DEFERRED.** Issue #148 / PR #155 (the sole parser implementation branch) is paused in draft. Full archive hash/size, ZIP CRC and all-line parsing passed in diagnostic run #47737119808, but all 7,581,330 records were classified as `misc`, with no family/version/timestamp coverage; do not treat the Parquet artifact as an accepted inventory. Issue #163's independent 1,280-row sample audit explains the outer-envelope classifier miss but is not a population-wide recount. PR #167's one-off audit report is retained as evidence; its extra permanent workflow/tool is not needed. Issue #164 performance profiling/optimization is deferred until classification is correct. The already-dispatched run #47740767341 was still in progress at the last check; cancel via Actions UI if possible, otherwise keep only the sanitized result and do not run again. The publisher merged in #166 remains disabled for this diagnostic output; PR #168 records the publication gate only.

**Later phases and Plan 06/WPR work — DEFERRED.** Do not start Phase 3–7 work ahead of their §6 predecessors. Issue #118, Plan 06 Tier 0/1 branches, WPR identity/holdout/calibration, mechanics/catalogue promotion, roots/cohorts, training, qualification, live submission and production activation remain paused unless and until this plan explicitly reactivates them.

**Repository hygiene blocker — Issue #3:** `main` is verified unprotected (`protected: false`); the rulesets collection is empty. This connector cannot write branch protection/rulesets and cannot read the protection detail endpoint (403). Apply the required review/check/force-push/delete settings through GitHub Settings and keep #3 open until verified.

The branch inventory is archival. Preserve old Plan 06/WPR/mechanics branches and CI history per §9; do not delete them, resurrect them, or cherry-pick their work without a Plan 07 scope/acceptance review.

## Historical corpus storage and verification

Pinned source identity:
- File: `ezyZip.zip`
- SHA-256: `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`
- Compressed bytes: `502170934`
- Declared expanded bytes: `9995754059`
- NDJSON shards: `20`

The original ZIP is attached to the repository's public [dataset release](https://github.com/AEG-1/veyra-model/releases/tag/dataset) as `ezyZip.zip` ([direct download](https://github.com/AEG-1/veyra-model/releases/download/dataset/ezyZip.zip)). GitHub release metadata reports `state=uploaded`, 502,170,934 bytes, and the exact pinned 64-character SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`. Workflow [#47737119808](https://github.com/AEG-1/veyra-model/actions/runs/47737119808) independently downloaded the actual bytes and passed size/SHA-256 verification, CRC-checked all 20 ZIP members, and parsed all 7,581,330 nonblank lines with no malformed or blank lines. Its schema classification is not accepted: every row fell into `misc`, contradicting the bounded sample. The uploaded Parquet artifact [ID 16024853627](https://github.com/AEG-1/veyra-model/actions/runs/47737119808/artifacts/16024853627) is 626,894,581 bytes with 30-day retention (expires 2027-01-06); it is diagnostic staging, not durable approved output storage. The actual row-shape audit and safe performance profile are assigned in Issues #163 and #164. A worker-wide distribution path is now implemented in [PR #166](https://github.com/AEG-1/veyra-model/pull/166): after WP A acceptance, run the manual `Publish accepted historical PvP dataset release` workflow with the verified full-corpus run ID, a new immutable release tag and the typed acceptance acknowledgement. It will publish full standalone Parquet parts (≤400 MiB each), checksummed manifests/reports and README to a public GitHub Release, and only expose the release after upload verification. Every worker can fetch via `scripts/historical_pvp_corpus/download_release.py`; no external cloud connection or repository write access is required. The current diagnostic run is intentionally rejected by the publisher. Keep raw ZIP and Parquet out of Git. Do not reconstruct the original from derived rows or delete/replace any source copy.

## Owner-confirmed product/runtime facts

### Spectator and skill inventory
The historical sample is predominantly spectator-view. In spectator rows, `me` is the spectator account and participant private inventories are intentionally hidden. Empty spectator `me.skills` is expected; it is not a zero-skill observation or a failed player inventory fetch. A player-side `me.skills` response describes only that authorized current actor. Never infer teammate/opponent inventories.

### Autoplay and AI/timeout behavior
A spectator cannot enable autoplay. The attacking-side authorized team leader can set autoplay through the existing client. Preserve autoplay and permission flags together with viewer side/role. The current client already has AI-defense/timeout-cycle detection/handling; baseline and preserve it. Autoplay is optional match/team flow control, not a prerequisite for the core decision loop.

### Historical source limitations
The old corpus was used to reconstruct the owner-authored catalogue/rules model and tune R508. It is old and developers subsequently changed mechanics. It supports historical observation and discovery, not current canonical rules or complete legal-action domains. The `skill_book.json` attribution to an `eng_v3dev.js MODEL block` remains a lineage question to resolve, not a fact to overwrite. Preserve the sample header/match-summary version discrepancy.

## Current adapter baseline after PR #154

The registered R250 behavioral suite now covers the reviewed modeled state-to-request/outcome/reconciliation contract. The merged work:
- Resolves all populated response match identity fields and checks them against the requested match before decision construction.
- Preserves raw token/resource cost presence and type; an absent/null/empty/false fallback cannot authorize an action as an observed zero.
- Uses the existing R246 cursor validator; gaps block the decision path and do not advance the poll cursor.
- Requires match- and exact-cursor-bound contiguous response evidence before clearing ambiguous submission outcomes.
- Keeps the production POST release lock disabled.

This is a **modeled-contract implementation and test result**, not current-client or server verification. No live/manual action test was run or authorized. The production POST lock and activation flags remain disabled.

## Preserved engineering baseline

- R508 historical cumulative Engine baseline: 12,785,202 bytes; SHA-256 `23560fa07ae659bebecc97913ea730bdb33fae6ba6456aa7d46dad7969d1ec79`.
- 74 registered modular source modules remain on `main`; the browser decision kernel is not by itself a complete userscript/host runtime.
- Existing R509–R545 provider, scheduler and skill-audit work remains historical implementation/evidence. Its Tier 1 assumed loadouts and limited sibling proofs are not upgraded by this reset.
- The legacy monolith syntax/retained-suite job is skipped because the original monolith source is absent. Do not mark it passed.

## Superseded Plan 06 work and branch inventory

All open Plan 06 PRs were closed without merge after #151; their branches, commits, tests and review/CI receipts remain preserved. Implementation PR state: #154 is merged; #155 remains the only active code PR and is the parser-preparation review candidate. Status corrections were merged in #156 and #157; they do not add another engineering workstream. The repository has a large set of retained Plan 06 and prior research branches (188 branches were visible in the latest inventory). Preserve these histories; do not resume them, create duplicate integration branches, or delete them as a substitute for scope control. Reuse a code delta only after checking it against Plan 07 and its acceptance requirements.

## Deferred and administrative items

- [Issue #118](https://github.com/AEG-1/veyra-model/issues/118), the old Plan 06 WPR cell-identity acceptance record, remains **DEFERRED / INCOMPLETE**. Plan 07 makes WPR optional pending owner-confirmed product value. No Tier 0/1 continuation, root/cohort generation, holdout access, training/calibration or qualification work is active.
- [Issue #3](https://github.com/AEG-1/veyra-model/issues/3) remains an administrative blocker. Current GitHub API state for `main` is `protected=false`, protection disabled, and required-status-check enforcement off. The repository owner/admin must enable PR review, stale-approval dismissal, no force-push/delete, and the exact required checks `Repository preflight` and `R508 modular integrity, builds and smoke tests`; verify the applied rules via the API. Do not claim `main` is protected until verified.

## Non-claims and safety

No current canonical ruleset is fully authenticated. Full archive CRC and strict all-line parsing **completed successfully** in run [#47737119808](https://github.com/AEG-1/veyra-model/actions/runs/47737119808), but population-wide family/schema acceptance is **BLOCKED** because all 7,581,330 rows were classified as `misc`, conflicting with the bounded sample. The output is diagnostic only pending Issues #163/#155. The current live client/build and endpoint semantics remain **UNVERIFIED** pending Issue #152's source artifact. No Tier 0 roots are admitted. No confirmatory training/calibration or model qualification is underway. No WPR/old Annex A qualification is implied. Programmatic live action submission and production activation remain disabled.
