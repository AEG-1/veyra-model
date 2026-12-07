# Current work status

**Active authority:** [Operating Plan 07](../PLAN.md), sole priority authority on `main`. Plan 06 remains preserved verbatim as historical context.  
**Governance:** PR [#170](https://github.com/AEG-1/veyra-model/pull/170) merged the canonical active/predecessor plan identity verifier; PR [#168](https://github.com/AEG-1/veyra-model/pull/168) merged the phase/status reconciliation; PR [#171](https://github.com/AEG-1/veyra-model/pull/171) aligned contributor guidance with the sole-authority phase gates. Post-merge CI [#47743743197](https://github.com/AEG-1/veyra-model/actions/runs/47743743197) passed Repository preflight and modular integrity/build/smoke. The legacy R508 monolith suite was skipped because its standalone source is absent; skipped is not passed.

## Current Plan 07 status snapshot

**Phase 0 — INCOMPLETE / ACTIVE PRIORITY.** [Issue #169](https://github.com/AEG-1/veyra-model/issues/169) is the only active product workstream. The [Phase 0 charter](../docs/PRODUCT_CHARTER.md) is a draft decision record, not owner approval. `work/STATUS.md` is an operational snapshot subordinate to `PLAN.md`, not a competing queue. The five §3 product-surface decisions remain open (deployment surface, authorized actor/permission boundary, initial mode/class/action scope, autonomy level and WPR value); Phase 0 also requires explicit product-success outcomes and an owner disposition of R508 versus modular/headless components. The evidence/authority vocabulary and skill-book source-lineage question are recorded there without inventing answers.

**Phase 1 — BLOCKED.** [Issue #152](https://github.com/AEG-1/veyra-model/issues/152) has a consolidated report of repository-modeled behavior and owner-attested facts. The attributable current PvP client artifact/build is unavailable. Do not expand or duplicate R244–R250 adapter documentation. Resume source-specific verification only when the exact client/build or an owner-supplied sanitized source/network capture is available.

**Phase 2 — DEFERRED.** [Issue #148 / draft PR #155](https://github.com/AEG-1/veyra-model/pull/155) is the single parser lane and remains paused. The pinned archive's identity, ZIP CRC (20/20 members) and all-line parse (7,581,330 nonblank rows) passed in [run #47737119808](https://github.com/AEG-1/veyra-model/actions/runs/47737119808), but every row was classified as `misc`. The independent [Issue #163](https://github.com/AEG-1/veyra-model/issues/163) 1,280-row envelope sample is diagnostic only, not a population-wide recount or Phase 2 acceptance. No parser edits, full-corpus reruns or publication until Phases 0 and 1 are accepted.

**Issue #164 — DEFERRED.** The already-started profile run [#47740767341](https://github.com/AEG-1/veyra-model/actions/runs/47740767341) was cancelled before profiling completed. Cleanup succeeded, upload was skipped and no profile artifact/result was produced. Do not rerun or open an optimization PR while Phase 2 is deferred.

**Phases 3–7 and Plan 06/WPR work — DEFERRED.** Do not start vertical-slice implementation, R508 compatibility expansion, mechanics/catalogue promotion, roots/cohorts, training/calibration, holdout, qualification, submission or activation ahead of the sequential Plan 07 gates. [Issue #118](https://github.com/AEG-1/veyra-model/issues/118) remains a deferred historical acceptance record.

## Current known evidence boundaries

- Spectator `me` is the spectator account; empty spectator `me.skills` does not establish participant inventory. A player-side response applies only to its authenticated current actor.
- A spectator cannot enable autoplay; the attacking-side authorized team leader can set it. Existing AI-defense/timeout-cycle handling should be preserved.
- Modeled request/response behavior and the merged R245 tests are not current-client or server verification.
- No current canonical ruleset or complete legal-action domain has been authenticated. Programmatic live action submission and production activation remain disabled.

## Historical corpus source and disposition

Pinned archive: `ezyZip.zip`; SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`; 502,170,934 compressed bytes; 9,995,754,059 expanded bytes; 20 NDJSON shards. The unchanged archive is available from the public [dataset release](https://github.com/AEG-1/veyra-model/releases/download/dataset/ezyZip.zip).

Full integrity and parsing passed, but classification failed: `matches=0`, `turns=0`, `logs=0`, `raw=0`, `misc=7,581,330`. The independent sample found an outer `{d,s}` envelope and family shapes under `d` / `d.state`; this explains the classifier miss but is not a full recount. Do not treat the diagnostic Parquet artifact as accepted inventory. The publisher merged in #166 remains gated until Work Package A is accepted.

## Repository governance

[Issue #3](https://github.com/AEG-1/veyra-model/issues/3) remains an administrative blocker. `main` is unprotected and the repository rulesets collection is empty. The connected integration cannot write branch protection; an owner/admin must require PR review and stable modular checks, dismiss stale approvals, disable force-push and branch deletion, then verify the applied settings.

Historical branches and CI receipts are retained by Plan 07 §9. They are archival context, not authorization to resume their work. Keep one accountable branch per deliverable; do not create duplicate parsers, audits or adapters.
