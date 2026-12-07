# Current work status

**Active authority:** [Operating Plan 07](../PLAN.md), sole priority authority on `main`. Plan 06 remains preserved verbatim as historical context.  
**Governance:** PR [#170](https://github.com/AEG-1/veyra-model/pull/170) merged the canonical active/predecessor plan identity verifier; PR [#168](https://github.com/AEG-1/veyra-model/pull/168) merged the phase/status reconciliation; PR [#171](https://github.com/AEG-1/veyra-model/pull/171) aligned contributor guidance with the sole-authority phase gates. Post-merge CI [#47743743197](https://github.com/AEG-1/veyra-model/actions/runs/47743743197) passed Repository preflight and modular integrity/build/smoke. The legacy R508 monolith suite was skipped because its standalone source is absent; skipped is not passed.

## Current Plan 07 status snapshot

**Phase 0 — COMPLETE.** The [owner-approved charter](../docs/PRODUCT_CHARTER.md) records all seven decisions from 2026-12-07. PR [#173](https://github.com/AEG-1/veyra-model/pull/173) merged to `main` at `38b8c77495c28f73d795e4a6bc972ca1bae0a8d2` after independent approval. Exact-head PR validation [#47749232478](https://github.com/AEG-1/veyra-model/actions/runs/47749232478) and post-merge main validation [#47749493566](https://github.com/AEG-1/veyra-model/actions/runs/47749493566) passed. Plan 07 §4 evidence vocabulary remains unchanged. The uploaded v2.9.28-dev.8 userscript and the 43-skill / 83-of-87-kit comparison are recorded in the charter, including the four catalogue-only entries and the remaining unverified original `eng_v3dev.js` ancestor. This acceptance does not activate later phases or live submission.

**Phase 1 — BLOCKED.** [Issue #152](https://github.com/AEG-1/veyra-model/issues/152) includes the owner-supplied Veyra userscript 2.9.28-dev.8 integration snapshot (SHA-256 recorded in the charter and observability notes). It documents the Veyra adapter/runtime and request paths, but is not the game's own current client source or a captured live state/action response. The remaining unblock is attributable current game-side browser source/build or a sanitized current live state/action capture. The uploaded script also exposes required runtime fixes before autonomous use: pin the owner's account identity across the run, require both explicit leader identity and server permission for team-wide controls, and default party autoplay off. The owner explicitly authorized a manually initiated, read-only authenticated browser capture using the Actions login secrets on 2026-12-07. The capture has not been dispatched or attempted, and no credentials have been accessed. Capture workflow PR [#175](https://github.com/AEG-1/veyra-model/pull/175) is under security review; do not dispatch until its request-boundary and privacy controls are accepted.

**Phase 2 — DEFERRED.** [Issue #148 / draft PR #155](https://github.com/AEG-1/veyra-model/pull/155) is the single parser lane and remains paused. The pinned archive's identity, ZIP CRC (20/20 members) and all-line parse (7,581,330 nonblank rows) passed in [run #47737119808](https://github.com/AEG-1/veyra-model/actions/runs/47737119808), but every row was classified as `misc`. The independent [Issue #163](https://github.com/AEG-1/veyra-model/issues/163) 1,280-row envelope sample is diagnostic only, not a population-wide recount or Phase 2 acceptance. No parser edits, full-corpus reruns or publication until Phases 0 and 1 are accepted.

**Issue #164 — DEFERRED.** The already-started profile run [#47740767341](https://github.com/AEG-1/veyra-model/actions/runs/47740767341) was cancelled before profiling completed. Cleanup succeeded, upload was skipped and no profile artifact/result was produced. Do not rerun or open an optimization PR while Phase 2 is deferred.

**Phases 3–7 and Plan 06 implementation work — DEFERRED.** WPR is now an owner-approved core product capability, but all model evaluation, calibration, holdout and qualification work remains gated to Plan 07 Phase 6 and its predecessors. Do not start vertical-slice implementation, R508 compatibility expansion, mechanics/catalogue promotion, roots/cohorts, training/calibration, holdout, qualification, submission or activation ahead of the sequential Plan 07 gates. [Issue #118](https://github.com/AEG-1/veyra-model/issues/118) remains a deferred historical acceptance record.

## Current known evidence boundaries

- Spectator `me` is the spectator account; empty spectator `me.skills` does not establish participant inventory. A player-side response applies only to its authenticated current actor.
- A spectator cannot enable autoplay; the attacking-side authorized team leader can set it. Existing AI-defense/timeout-cycle handling should be preserved.
- The uploaded Veyra userscript is source evidence for its own adapter/runtime only; it is not current game-client or server verification. The current snapshot lacks a pinned-account check and an explicit leader check on the party-autoplay path.
- No current canonical ruleset or complete legal-action domain has been authenticated. Programmatic live action submission and production activation remain disabled.

## Historical corpus source and disposition

Pinned archive: `ezyZip.zip`; SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`; 502,170,934 compressed bytes; 9,995,754,059 expanded bytes; 20 NDJSON shards. The unchanged archive is available from the public [dataset release](https://github.com/AEG-1/veyra-model/releases/download/dataset/ezyZip.zip).

Full integrity and parsing passed, but classification failed: `matches=0`, `turns=0`, `logs=0`, `raw=0`, `misc=7,581,330`. The independent sample found an outer `{d,s}` envelope and family shapes under `d` / `d.state`; this explains the classifier miss but is not a full recount. Do not treat the diagnostic Parquet artifact as accepted inventory. The publisher merged in #166 remains gated until Work Package A is accepted.

## Repository governance

[Issue #3](https://github.com/AEG-1/veyra-model/issues/3) remains an administrative blocker. `main` is unprotected and the repository rulesets collection is empty. The connected integration cannot write branch protection; an owner/admin must require PR review and stable modular checks, dismiss stale approvals, disable force-push and branch deletion, then verify the applied settings.

Historical branches and CI receipts are retained by Plan 07 §9. They are archival context, not authorization to resume their work. Keep one accountable branch per deliverable; do not create duplicate parsers, audits or adapters.
