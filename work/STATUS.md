# Current work status

**Active authority:** [Operating Plan 07](../PLAN.md), merged to `main` in [#151](https://github.com/AEG-1/veyra-model/pull/151) as `15ff28775c6c812048d9088a1ab0ed712f3b301d`.  
**Plan SHA-256:** `8f665bcb6e52316c210c3131b3d846fd4f89c9b0943af07c05d0e35bc39c308e`.  
**Historical predecessor:** [Plan 06, preserved verbatim](../history/PLAN_06_LOCKED.md), prior SHA-256 `82b4c33264ecac373e300b597f4f5993b06df5fda02b84a9407ec5eb4874d08a`.  
**Latest main commit at status update:** `757eadf01078f65cd62299d764ce20c0674190f1`, after public Parquet distribution plumbing [#166](https://github.com/AEG-1/veyra-model/pull/166).  
**Plan 07 baseline CI:** [run #47725765341](https://github.com/AEG-1/veyra-model/actions/runs/47725765341) passed on the rebaseline merge commit; [run #47725828736](https://github.com/AEG-1/veyra-model/actions/runs/47725828736) passed the manifest update.  
**Phase 1 adapter CI:** exact PR-head [run #47729229454](https://github.com/AEG-1/veyra-model/actions/runs/47729229454) passed registered integrity, deterministic builds, output hash/syntax, modular smoke/equivalence including R250, and fail-closed release checks. The legacy R508 monolith suite was skipped because its standalone source is absent; skipped is not passed.

## Active work queue

1. **Issue #152 — current-client role and observability audit**, assigned to WerewuIf. The report is posted, but the exact current PvP browser client/source and build identity are unavailable in the accessible project materials. This is **BLOCKED**, not complete. Do not spend more cycles restating modeled adapter behavior. Unblock only with the attributable current client artifact/build or an owner-supplied sanitized source/network capture. Keep endpoint, permission, freshness, cursor and response claims labeled modeled or owner-attested until then.
2. **Issue #148 — historical corpus Work Package A**, assigned to dusk-wolf. Parser preparation remains in draft [PR #155](https://github.com/AEG-1/veyra-model/pull/155), assigned to dusk-wolf. Duplicate ZIP member-name ambiguity is fixed and covered by a regression fixture. Timestamp/version field projections preserve presence, JSON type, canonical value, and key-presence precedence for null/empty/false/zero; perspective observations preserve configured field presence/types without account identifiers. Exact-head PR workflow [#47737123991](https://github.com/AEG-1/veyra-model/actions/runs/47737123991) passed parser fixtures and modular integrity/build/smoke checks; legacy monolith tests remain skipped because the source is absent. The opt-in full-corpus workflow [#47737119808](https://github.com/AEG-1/veyra-model/actions/runs/47737119808) independently downloaded and hash-verified the public release asset, CRC-checked 20/20 ZIP members, and parsed all 7,581,330 nonblank rows (0 malformed, 0 blank). However, it classified all 7,581,330 rows as `misc` (matches=0, turns=0, logs=0, raw=0), reported no timestamp or version coverage, and conflicts with the bounded sample schema already recorded in Issue #148. Treat this run as a diagnostic pass for archive integrity and line parsing, but a **failed family/schema acceptance**. The Parquet artifact is 626,894,581 bytes, expires 2027-01-06, and is temporary 30-day Actions staging only. Independent row-shape audit is assigned in [#163](https://github.com/AEG-1/veyra-model/issues/163); profiling/optimization is assigned in [#164](https://github.com/AEG-1/veyra-model/issues/164). Public GitHub Release distribution plumbing is now merged in [#166](https://github.com/AEG-1/veyra-model/pull/166) and CI passed on the exact publisher head [#47740617836](https://github.com/AEG-1/veyra-model/actions/runs/47740617836). The manual publisher creates a separate versioned release, partitions only at Parquet row-group boundaries into independently readable parts of at most 400 MiB, publishes manifests/reports/checksums, verifies uploaded assets before making the release public, and provides a checksum-verifying downloader. It rejects the current all-misc diagnostic. Do not publish until corrected parser output passes Issue #148 acceptance. Keep #155 draft until actual source-family classification and perspective-stratified all-field coverage are fixed and the full converter is rerun.
3. **Issue #153 — R245 identity/cost/cursor contract**, assigned to replithater. Completed by [PR #154](https://github.com/AEG-1/veyra-model/pull/154), merged as `a8c245658595ecabc93c3e6f3ae25dab4bd7495e`. Issue #153 is closed as completed. This proves the modeled adapter contract and its no-network tests only; it does not resolve Issue #152's live-client source blocker.
4. After the Phase 1 observability evidence and the historical corpus integrity/audit inputs are accepted, define **one** minimum controlled-actor vertical slice (one mode, one actor, one bounded action family) and use one accountable implementation branch. Do not start speculative architecture work ahead of that acceptance.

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
