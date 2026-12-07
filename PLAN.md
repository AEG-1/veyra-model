# VEYRA — OPERATING PLAN 07

**Plan ID:** `VEYRA-OPERATING-PLAN-07`  
**State:** **ACTIVE — OWNER-DIRECTED SUCCESSOR BASELINE (2026-12-07)**  
**Predecessor:** [Operating Plan 06, preserved verbatim](history/PLAN_06_LOCKED.md)  
**Purpose:** rebaseline VEYRA around the product outcomes, current game observability, actual client/runtime capabilities and evidence the project can genuinely support.

> By the owner's explicit direction on 2026-12-07, this successor replaces Plan 06 as the governing product direction and execution sequence when merged to the default branch. Plan 06 and all prior receipts remain preserved as historical artifacts with their original meanings. This rebaseline does not authorize training, protected holdout access, live action submission or production activation.

---

## 0. Execution priority and deferral status

This section governs both execution and acceptance. Independent evidence workstreams may run concurrently when the owner explicitly authorizes them and their source/evidence boundaries remain separate. **Current owner direction (2026-12-07): Phase 1 current-client capture/audit and Phase 2 Work Package A historical-corpus integrity/descriptive audit are authorized to proceed in parallel.** This concurrency does not make either phase accepted, allow one lane's evidence to substitute for the other, or authorize training, mechanics promotion, holdouts, model qualification or production. Phase 3 requires both Phase 1 and Phase 2 acceptance; Phases 3–7 otherwise retain their explicit downstream gates. A later phase does not become active merely because an issue, branch, status file or worker comment calls it active.

### Standing Tech Lead execution delegation

The owner has delegated day-to-day technical leadership for VEYRA. Within the active phase, this Plan's approved product direction, and the existing repository permissions, the Tech Lead is empowered to make routine execution decisions without seeking owner arbitration: choose implementation details and task order; define tests and review criteria; create and manage delivery branches and pull requests; review, reject, or close superseded/off-plan work; coordinate and assign collaborator tasks; resolve routine engineering tradeoffs; maintain evidence, status, issue, and documentation records; and merge work when protected-branch rules, required checks, and independent review are satisfied. Prefer the smallest reversible change that advances the current blocker, document material decisions, and keep contributors moving. Do not ask the owner to choose between ordinary technical alternatives when a safe, evidence-backed default exists.

This delegation does **not** authorize the Tech Lead to rewrite the product mission or success criteria, bypass branch protection or independent review, change account/team settings, expand credential access or the approved capture allowlist, expose or handle credentials, submit live gameplay actions, alter production locks, activate production, access protected holdouts, begin training/calibration/qualification, or advance a phase before its recorded acceptance criteria are met. The owner-directed Phase 1 capture permission is a single fresh lobby-only, no-authentication read-only capture from `main`; there is no battle-page path, credentialed path, mode selector, or owner-only capture opt-in. Preserve the named-actor allowlist, actor/trigger equality, protected-main requirement, first-attempt rule, and offline safety gate. Escalate only when a decision crosses a reserved boundary, requires a new owner-controlled authorization, or materially changes the approved product scope. Otherwise decide, execute, test, and report major milestones.

| Order | Phase | Current status | Evidence / exit condition |
|---|---|---|---|
| 1 | Phase 0 — product charter and baseline agreement | **COMPLETE — OWNER-APPROVED** | Owner decisions are recorded in [the approved charter](docs/PRODUCT_CHARTER.md); it adopts §4 evidence terminology and reconciles the owner-supplied MODEL snapshot with the remaining original-source limitation. |
| 2 | Phase 1 — current runtime and observability audit | **ACTIVE — EVIDENCE BLOCKED** | Continue evidence assessment in Issue #152, but do not repeat the unchanged sign-in capture path. Two owner-authorized, first-attempt lobby-only diagnostics completed: [#47855364452](https://github.com/AEG-1/veyra-model/actions/runs/47855364452) found zero forms/controls and stopped before authentication; [#47860241812](https://github.com/AEG-1/veyra-model/actions/runs/47860241812) returned same-origin HTTPS HTTP 403 HTML with no form (sanitized artifact ZIP SHA-256 `38cf3200f2bf82f56546fccd60552df473487ec2e6c975668b764e27c50a6608`). No authentication, credential fill, game-state read or gameplay request occurred. These are pre-auth navigation diagnostics only; they contain no current-client script fingerprints, lobby response shapes or live state evidence. Stop repeat captures against the unchanged 403/no-form sign-in route. The owner clarified that no external game build exists and Phase 1 evidence must come from the approved capture sources (Issue #152 comment #7491856955). The next step is to complete the owner-directed single lobby-only, no-authentication capture-source change in PR #247 and independently review its sanitized receipt if it contains actual lobby script fingerprints or state-response shapes. Do not request an external build, repeat the unchanged sign-in route, follow redirects or weaken guards. Phase 1 acceptance remains blocked. |
| 3 | Phase 2 — historical corpus integrity and descriptive audit | **ACTIVE — PARALLEL WORK PACKAGE A; ACCEPTANCE PENDING** | Owner-authorized read-only corpus work proceeds concurrently with Phase 1 on the single parser/report branch #155. Pinned full-corpus run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681) completed at parser v1.0.3 head `b517c73391f62faa79464558abb8dbaeb3dc956a`: archive SHA-256 matched the pin, CRC 20/20, 20 unique NDJSON members, 7,581,330 valid rows and zero blank/malformed rows (logs=7,016,751; matches=29,756; turns=492,520; raw=42,296; misc=7). The inspected report/manifest record match `d.ver` split across 0.5.2.0 (10,191) and 0.5.3.0 (19,565), modes solo=27,773/team=1,983, raw-only known perspective (56 player/42,240 spectator), and unresolved timestamp/timezone/cursor/source-path semantics. Report SHA-256 `89bf6f90a07aa06960ae8ab90e6f4644fbf7a4ef6098b712967c7108431812f1`; manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`. All 7,581,330 Parquet rows passed independent source-lineage verification in [#47826188036](https://github.com/AEG-1/veyra-model/actions/runs/47826188036). The pinned compact `coverage_report.md` and `manifest.json` also received independent review from `WerewuIf` (PR #155 comment 7489604487), including their archive identity, descriptive aggregates and correspondence with that lineage receipt; this review does not inspect raw Parquet values or original source ZIP contents and is not privacy clearance, WP-A acceptance or publication authorization. The read-only privacy/source audit implementation PR [#215](https://github.com/AEG-1/veyra-model/pull/215) merged to protected `main` at `59794ac4c3aa199f7dde84de6a22356f878426ac` after exact-head independent code approval and required checks; this is implementation approval only. Corrective privacy-auditor PR [#239](https://github.com/AEG-1/veyra-model/pull/239) subsequently merged to protected `main` at `4556c3784f486fce1c5b0ff136de601b9960096e` after exact-head independent approval and passing synthetic privacy/source-review tests, preflight and Engine checks. It adds the documented `viewer` participant context, normalizes both `[]` and `{}` path-template suffixes, and binds the source-review dependency pin to the corrected auditor blob `cd6feb7d7a879d2eb16d96089e1ea5e66277b35c`; this is code correctness approval only. The one-off pinned source-ZIP aggregation [#47865964021](https://github.com/AEG-1/veyra-model/actions/runs/47865964021) completed successfully on its original code head `c3438a1a2f60418c2740278394d73e906e9b1f76` and uploaded sanitized artifact `16086910996` (ZIP SHA-256 `3a0c273f98fc2ec5597fd0b329d6f4692cacb9d3d691b4904d6ba80ec3c2ed22`; contained JSON SHA-256 `6bd9e985448b8ef036ef4fbdefd9c8e04b9ef3e1079133562409dc7a299720ec`). Its pinned archive integrity/count predicates all passed: 20/20 CRCs, 20 members/shards, 7,581,330 valid rows, zero blank/malformed rows, and the exact five-family counts. It emits no raw values and records 3,764 email-shaped, 5,485 IPv6-shaped and 3 URL-shaped occurrences; these are heuristic occurrences, not unique people/values or proof of anonymity. **Critical limitation:** the receipt pins pre-PR #239 auditor blob `0d9e08990f245beed4ab6bfc4985823e13fdcccb`, so generic `id`/`name` findings beneath `viewer` and map-value (`{}`) template paths (including canonical `d.roster{}` / `d.players_by_num{}` forms) may be under-classified. `WerewuIf` independently downloaded and inspected this exact artifact (Issue #148 comment 7490518130), confirming archive identity, 20/20 CRCs, all 7,581,330 rows/family totals, context and path reconciliation, descriptive skill/timestamp/cursor observations, and the no-raw-values boundary. Human review of source-archive structure/counts and descriptive aggregates is complete in this limited scope. The reviewer explicitly leaves raw-source privacy clearance open: the pre-PR #239 auditor may under-classify generic `id`/`name` findings under both `viewer` context and canonical map-value (`{}`) template paths such as `d.roster{}` / `d.players_by_num{}`, and the heuristic email/IPv6/URL occurrence counts require human privacy disposition. This is not corrected privacy clearance, WP-A acceptance or publication authorization. PR [#241](https://github.com/AEG-1/veyra-model/pull/241) merged to protected `main` as `1e317acc2faefcf5ffe5e3664d1f0a9572e2f507` after exact-head independent approval. It replaced the manual-only privacy dispatch with an automatic protected-main push trigger scoped to changes in this workflow or the privacy auditor, with no `workflow_dispatch`. The merge push launched privacy-only scan [#47885025626](https://github.com/AEG-1/veyra-model/actions/runs/47885025626) on `main` at that exact head; parallel main Engine validation [#47885025646](https://github.com/AEG-1/veyra-model/actions/runs/47885025646) succeeded. The scanner verified corrected auditor blob `cd6feb7d7a879d2eb16d96089e1ea5e66277b35c`, downloaded the already-pinned Parquet artifact from #47816824681, and completed successfully. The automatic run uploaded sanitized receipt artifact `16092340933` (ZIP SHA-256 `03e3af9ced6a7ac27702cca1f5e5c2a7973fd76c86c3770865143af5d2b83b3d`; JSON SHA-256 `61a28ac94f4fc2dd431e2a40b384dd41898a52f736bccf3e75f1ac68b49fbb05`). The JSON digest matches the independently inspected duplicate receipt; both reconcile 7,581,330 rows and five family totals, 67 untruncated field-key findings, 0 credential-like, 9,249 personal-data-like and 46,186,951 identifier/participant-field occurrences, and no raw values. Both return `BLOCKED_PERSONAL_DATA_FIELDS_OR_VALUES_PRESENT` / `NOT_AUTHORIZED_BY_AUTOMATED_SCAN`. Automatic-trigger verification is complete; human privacy disposition remains blocked. An older owner-dispatched duplicate [#47882923908](https://github.com/AEG-1/veyra-model/actions/runs/47882923908), started before PR #241 merged against the same artifact, completed successfully and uploaded sanitized receipt artifact `16090152573` (ZIP SHA-256 `6c50c84c7c8ca4a30d05d4e357d4aa3eb46e5a8d672a32b9626e8e9e8a59dff3`; JSON SHA-256 `61a28ac94f4fc2dd431e2a40b384dd41898a52f736bccf3e75f1ac68b49fbb05`). It reconciles all 7,581,330 rows and five family totals, with 67 untruncated field-key findings; 0 credential-like, 9,249 personal-data-like and 46,186,951 identifier/participant-field occurrences (3,764 email-shaped, 5,485 IPv6-shaped, 3 URL-shaped). It emits no raw values and returns `BLOCKED_PERSONAL_DATA_FIELDS_OR_VALUES_PRESENT` / `NOT_AUTHORIZED_BY_AUTOMATED_SCAN`. This older manual run is not evidence of the automatic trigger. Its cancellation request became unnecessary when it completed. Retain #47885025626 as the canonical automatic run; it completed successfully on the protected-main push and uploaded canonical artifact #16092340933, with JSON SHA-256 matching the earlier duplicate receipt #16090152573. No conversion or lineage rerun occurred; human privacy disposition remains pending. Stale diagnostic #47845109532 remains `BLOCKED_PERSONAL_DATA_FIELDS_OR_VALUES_PRESENT` / `NOT_AUTHORIZED_BY_AUTOMATED_SCAN`; it is not privacy clearance. Keep Issue #148 open and #155 Draft; do not rebase #155 until exact WP-A report/content acceptance. Final Phase 2 acceptance requires human privacy assessment and durable public-release asset/hash/access verification. Issue #164 profiling, Work Packages B–D, mechanics promotion, training, calibration, holdouts, qualification and production remain deferred. |
| 4 | Phases 3–7 | **DEFERRED** | Phase 3 remains blocked until both parallel evidence lanes (Phases 1 and 2) are independently accepted. Subsequent phases retain their predecessor acceptance gates. No architecture expansion, vertical-slice implementation, mechanics promotion, model evaluation or deployment work is authorized ahead of those gates. |

### Current worker dispositions

- **Issue #169:** Phase 0 owner decisions and provenance reconciliation are recorded in the owner-approved charter. Close after the approved charter PR is merged; do not reopen product choices by inference from Plan 06 artifacts.
- **Issue #152:** Phase 1 remains active but evidence-blocked. The two approved lobby-only diagnostics [#47855364452](https://github.com/AEG-1/veyra-model/actions/runs/47855364452) and [#47860241812](https://github.com/AEG-1/veyra-model/actions/runs/47860241812) stopped before authentication; the latter returned same-origin HTTPS HTTP 403 at the sign-in route with no form. They do not establish the current game client, role visibility, state identity, cursor semantics or action outcomes. Do not repeat capture against the unchanged route, bypass the 403, guess/follow redirects or broaden selectors. Next step: complete the owner-directed single lobby-only, no-authentication capture-source change in PR #247, then independently review its sanitized receipt for actual script fingerprints and state-response shapes; no external game build exists or is required. No gameplay actions or authorization expansion.
- **Issue #153 / PR #154:** closed as a completed modeled-adapter contract. This does not complete Phase 1 or verify live client/server behavior. Do not reopen or duplicate this implementation.
- **Issue #148 / PR #155 / PR #215 / PR #239:** Phase 2 Work Package A is authorized to proceed concurrently with Phase 1 under the owner's 2026-12-07 direction [here](https://github.com/AEG-1/veyra-model/pull/155#issuecomment-7474337738). Keep #155 as the only parser branch, frozen at v1.0.3 head `b517c73391f62faa79464558abb8dbaeb3dc956a`; do not rerun conversion or rebase until WP-A report/content acceptance. Exact pinned run #47816824681 completed; its compact report/manifest hashes and all 7,581,330 rows of source lineage are independently reconciled. The pinned compact report/manifest and their lineage correspondence received independent review from `WerewuIf` (PR #155 comment 7489604487); raw Parquet values and original source ZIP contents were not reviewed. PR #215 adds the one-off read-only raw-field privacy and source-ZIP audit implementation and merged to protected `main` at `59794ac4c3aa199f7dde84de6a22356f878426ac` after `WerewuIf` approved exact code head `c3438a1a2f60418c2740278394d73e906e9b1f76` and required CI passed. This review is implementation approval only, not full-data privacy acceptance. The one-off pinned source-ZIP aggregation run #47865964021 completed successfully and uploaded sanitized artifact `16086910996` (ZIP SHA-256 `3a0c273f98fc2ec5597fd0b329d6f4692cacb9d3d691b4904d6ba80ec3c2ed22`; JSON SHA-256 `6bd9e985448b8ef036ef4fbdefd9c8e04b9ef3e1079133562409dc7a299720ec`). It reconciles 20/20 CRCs, all 7,581,330 source rows and exact family totals, but uses the pre-PR #239 auditor pin and may under-classify generic `id`/`name` under viewer context and map-value (`{}`) template paths such as `d.roster{}` / `d.players_by_num{}`. `WerewuIf` independently inspected the exact artifact (Issue #148 comment 7490518130) and confirmed structural/count reconciliation plus descriptive aggregate boundaries; human review is complete for that limited scope only. Raw-source privacy disposition remains open. PR #241 is merged to protected `main`; its first automatic privacy-only scan #47885025626 is in progress on the merge push after Engine validation #47885025646 succeeded. The corrected auditor blob is verified and the pinned existing Parquet artifact is downloaded. Duplicate owner-dispatched run #47882923908 completed successfully with sanitized receipt artifact #16090152573; it is not separate evidence of the automatic trigger. The receipt is independently inspected and blocked: 9,249 personal-data-like and 46,186,951 identifier/participant-field occurrences, no raw values emitted, `NOT_AUTHORIZED_BY_AUTOMATED_SCAN`. Its earlier cancellation request is historical and no longer needed. Keep #47885025626 as the canonical automatic-trigger evidence; it has completed and uploaded its own sanitized receipt. Human privacy disposition and durable Parquet distribution remain outstanding. No lineage or conversion rerun occurred. The stale diagnostic #47845109532 is blocked and not release evidence. Keep Issue #148 open, do not issue the exact WP-A receipt or dispatch the publisher before human privacy/content acceptance. The receipt is content acceptance only; final Phase 2 acceptance additionally requires durable public Parquet release and independently verified asset hashes/access. Publisher gate PRs #209/#211 and anonymous release verifier #223 remain merged but dormant. No duplicate parser branch, profiling, training, promotion or premature publication.
- **Issue #163 / PR #167:** the bounded structural audit report is complete and retained as diagnostic evidence. It does not satisfy Phase 2 acceptance. The one-off audit does not justify a second permanent parser workflow/tool; close the audit PR unmerged and preserve its branch/history.
- **Issue #164:** profiling/optimization remains **DEFERRED**. The successful full-corpus conversion #47816824681 does not reactivate profiling; the compact report/manifest and its correspondence with all-row source-lineage receipt #47826188036 received independent review from `WerewuIf` (PR #155 comment 7489604487). That review is limited to the pinned report/manifest and lineage correspondence; it does not inspect raw Parquet values or source ZIP contents and is not privacy clearance or WP-A acceptance. Raw-field privacy and durable distribution remain pending. Phase 2 currently authorizes only Work Package A parser/report integrity. Do not profile, benchmark, optimize or edit shared parser files. Resume only after Work Package A and the other active evidence priorities are independently accepted and this Plan explicitly reactivates Issue #164.
- **PR #166 / #209 / #211:** the public distribution publisher is merged but dormant. PR #209 requires a closed Issue #148 receipt bound to the exact source run ID, source head SHA, parser manifest SHA-256 and coverage-report SHA-256; it restricts source run events to push/workflow_dispatch and rechecks the receipt immediately before public release. PR #211 validates complete per-family timestamp observation counts without requiring `parsed_utc` or inferring timezone/epoch semantics. No Parquet release is published; do not dispatch the publisher until WP-A content/report review is accepted and Issue #148 carries the exact receipt. Final Phase 2 acceptance still requires independent verification of release assets, checksums and contributor access.
- **Issue #3:** **COMPLETE — VERIFIED 2026-12-07.** `main` reports `protected: true` under active ruleset 28909127. A fresh ruleset read confirms `deletion`, `non_fast_forward`, `pull_request` with one required approving review and stale-approval dismissal, and `required_status_checks` with exactly `Repository preflight` plus `R508 modular integrity, builds and smoke tests`. The skipped legacy monolith suite is not required. Issue #3 was closed after this API verification.
- **Issue #118 and Plan 06/WPR work:** the owner has confirmed WPR as an essential product capability. Keep historical Plan 06 implementation and qualification work deferred; specify and evaluate the WPR capability under Plan 07 Phase 6 after Phases 1–5. Do not resume Plan 06 Tier 0/1, WPR identity, holdout, calibration or qualification work by following stale branch/issue descriptions.

Preserve old branches, commits, CI receipts and PR history as required by §9. Preservation is not authorization to continue work or cherry-pick it into the Plan 07 line. Keep one accountable branch per deliverable; do not create duplicate converter, schema-audit or adapter implementations.

---

## 1. Product mission and outcomes

Build a dependable VEYRA decision system that makes exceptionally strong decisions for the player/actor it is explicitly authorized to control, using the information actually available to that actor at decision time.

The product should:

1. Make strong, context-sensitive recommendations or decisions for its authorized controlled actor.
2. Avoid knowingly illegal, stale, malformed, duplicate or unauthorized actions. The game's actual response and correlated resulting state are the final evidence that a requested action was accepted and applied.
3. Reason accurately about the mechanics and tactical consequences that are sufficiently understood and observable, including rare effects and edge cases.
4. Preserve uncertainty locally. An unresolved mechanic or field must not be silently guessed, treated as zero/false, or allowed to contaminate unrelated known action families.
5. Use learned ranking, search, counterfactual analysis or outcome prediction only where measured baselines show that they improve the product.
6. Remain reproducible, inspectable, maintainable and safe to operate, with explicit authorization, fail-closed behavior, reconciliation and rollback.
7. Grow from the existing R508/client work and modular research without assuming that every research component belongs in the deployed runtime.

These are product outcomes, not commitments to the old Plan 06 architecture, evidence tiers, six-cell matrix, WPR requirement, Annex A numbers or gate order. Those are design decisions to validate against the actual product.

## 2. What is known, what is not

This section establishes the starting facts for rebaseline work. It is not a declaration that the current game rules have been fully authenticated.

### 2.1 Historical Engine and catalogue

- R508 is the existing cumulative userscript/model baseline and was tuned against the older scraped PvP log corpus.
- The original skill catalogue and rules model were owner-authored/reconstructed from game logs and may be incomplete.
- The current `data/skill_book.json` source annotation refers to an `eng_v3dev.js MODEL block`. The owner-supplied Veyra userscript 2.9.28-dev.8 contains an embedded MODEL whose 43 skill definitions and shared static tables match the catalogue exactly, and whose 83 base kit memberships differ only by four additional catalogue cells. The original `eng_v3dev.js` ancestor and `build_model.py` inputs remain unverified; see [the Phase 0 charter](docs/PRODUCT_CHARTER.md) and [product reality notes](docs/PRODUCT_REALITY_AND_OBSERVABILITY.md).
- R508 compatibility proves compatibility with that implementation and its historical assumptions. It does not by itself prove correspondence with current game rules or present-day server acceptance.
- Developers subsequently changed mechanics. The old corpus is a historical snapshot, not a current canonical ruleset.

### 2.2 Historical PvP corpus

The supplied archive is an immutable historical observational development corpus. It is useful for discovering observed skills, rare edge cases, event order, display fields, mechanic candidates and coverage gaps. It is not automatically a canonical rules source, current corpus, complete legal-action inventory, or final confirmatory holdout.

- Keep the bulk archive outside normal Git history because of its size. Track archive/shard hashes, parser, schema, manifests, reproducible conversion and reviewed aggregate reports in Git.
- Complete archive integrity validation and full parsing before making population-wide coverage claims. Until then, label counts as bounded-sample findings.
- Preserve build/version discrepancies. The original sample header reports `0.5.3.0` while sampled match summaries report `0.5.2.0`. The completed v1.0.3 full-corpus report finds `d.ver` on all 29,756 match summaries, split between `0.5.2.0` (10,191) and `0.5.3.0` (19,565), plus one unclassified misc row with root `ver=0.5.3.0`. Keep the observed family/context distributions separate; do not collapse, reconcile or call these the current live game version.
- The capture is predominantly spectator view. In those rows, `me` refers to the spectator account. Empty spectator `me.skills` means participant private inventory is hidden; it does not mean the combatant has zero skills or that a player-side inventory read failed.
- A current player-side `me.skills` response applies only to that current authorized viewer/controlled actor. Never generalize it to a teammate or opponent.
- Keep raw observations, scraper-derived fields, model-derived reconstructions and current verified behavior distinguishable. A skill seen in a log proves observed use in that capture, not complete class-kit membership or legality. A skill not seen does not prove non-existence.
- Preserve the raw values and source perspective. Missing, absent, explicit null, empty, zero, false, malformed, stale and not-emitted are distinct observations.

### 2.3 Client controls, autoplay and AI/timeout flow

Autoplay is a role-dependent match/team control, not a spectator capability:

- A spectator cannot enable autoplay.
- The attacking side's authorized team leader can set autoplay through the client. Record the exact viewer side/role and setting context when interpreting this field.
- The current client already has AI-defense/timeout-cycle detection/handling. Baseline and preserve that behavior; autoplay must not become a prerequisite for the core decision loop or a reason to redesign action selection.
- Preserve `match.auto_play`, related team autoplay fields and viewer permission/leadership flags as separate observations. Do not infer a user's ability to change the setting from spectator rows.
- Autoplay state does not establish action legality, action acceptance, turn ownership or the scheduler's complete internal state.

### 2.4 Current runtime contracts require re-verification

The repository contains modeled client adapters and request/response contracts, and the owner has now supplied a Veyra userscript 2.9.28-dev.8 source snapshot that implements those integration paths. That snapshot is evidence of the Veyra integration, not the game's own browser-client source or a captured live server response. The code and adapter contracts must still be checked against attributable evidence produced by the owner-approved capture sources, including sanitized current-client script fingerprints and state-response shapes from the controlled workflow. Their existence and passing local tests do not prove the live game currently emits the modeled fields or accepts the modeled request semantics.

## 3. Product-surface and scope decisions

Before freezing a new architecture, explicitly decide:

- Primary deployment surface: browser userscript, headless service, offline evaluator, or a deliberate combination.
- Who/what VEYRA is allowed to control and under which account, side, team-leader and turn conditions.
- Which mode(s), classes, action families and match configurations are initial scope; what is deferred.
- Whether autonomous action submission is a product requirement now or whether a recommendation/assisted workflow is the correct first deliverable.
- Whether WPR/outcome probabilities add practical value to the actual decision loop. Keep WPR separate from action selection if retained.
- Which existing R508 behavior is still useful, which is only a historical approximation, and which parts of the modular/headless code are development tools rather than deployable runtime.

Do not assume that every historical Plan 06 population cell or every external-comparison goal is mandatory. Retain a broad scope only when the owner confirms its value and the evidence/runtime contract supports it.

### Owner decision record — 2026-12-07

The owner approved the following product direction; the complete authorization and evaluation interpretation is recorded in [docs/PRODUCT_CHARTER.md](docs/PRODUCT_CHARTER.md):

- **Deployment:** browser userscript as the primary product; offline/headless tools are internal development and evaluation support.
- **Actor:** one pinned owner account, acting only on its own current turn. Team-wide operations require explicit team-leader identity and the matching server permission; never submit another participant's character action.
- **Scope:** target both solo and team/party play, all supported classes and relevant action families, expanded by evidence-backed increments.
- **Autonomy:** autonomous own-turn action selection and submission is the intended product behavior, subject to all actor, freshness, legality and reconciliation gates.
- **WPR:** essential core capability, evaluated separately from action selection.
- **Success:** best achievable decision quality against strong reproducible baselines; calibrated WPR (including Brier score and log loss); and zero-tolerance account/turn/permission safety with reliable accepted-action reconciliation.
- **Architecture:** modular Engine is the forward browser-product path; R508 remains a historical compatibility/reference baseline; headless/offline modules remain development/evaluation tools unless a later decision changes the deployment target.

Plan 07 §4 evidence/authority vocabulary is retained unchanged. The owner-supplied userscript MODEL snapshot is compared with `data/skill_book.json`; the remaining original `eng_v3dev.js` ancestor and builder lineage limitation is explicitly recorded in the charter.

## 4. Authority and observability model

Use explicit evidence classes. They describe what a record can support; they must not be silently promoted into one another.

| Evidence class | What it can support | What it cannot establish by itself |
|---|---|---|
| **Current controlled-actor state** | Same-response state and private inventory for the authenticated current actor, subject to freshness and identity checks | Private inventories for other actors; unreported hidden mechanics |
| **Server action outcome** | Acceptance/rejection of the exact submitted request and, with correlated follow-up state/events, the observed applied transition | A complete legal-action set or all mechanics for untested states |
| **Current spectator observation** | Public roster/display state, visible effects, observed logs and their cursor/time context | Participant private loadouts, spectator action authority, unobserved transitions |
| **Historical observational corpus** | Historical observed event families, field coverage, rare cases, versioned patterns and candidate discrepancies | Current canonical rules, complete class kits, legality, trigger probabilities or proof of absence |
| **Engine/model-derived reconstruction** | Reproducible behavior of the exact pinned implementation and the assumptions it encodes | Current game truth unless independently corroborated |
| **Synthetic assumption / hypothesis** | Explicit sensitivity, stress and plumbing experiments with named provenance | Canonical facts, current runtime truth or confirmatory qualification |
| **Current rule/source evidence** | Only the specific mechanic/field that the inspected, versioned and attributable source actually defines | Unrelated behavior, server acceptance or undocumented edge cases |

### Required interpretation rules

1. Preserve exact perspective: spectator, attacking player, defending player, team leader, current turn owner and other roles are not interchangeable.
2. Bind each observation to source, game/build version where known, capture timestamp, cursor/sequence, viewer side/role and match/turn identity.
3. Use a same-response player-side `me.skills` only for that response's authenticated current actor. Never fill hidden teammate/opponent inventories from class names, past actions or roster role.
4. A client candidate list, visible button, disabled control or spectator display is not a server-authenticated legal-action set.
5. A server acceptance/rejection response is authoritative for that exact request outcome. Correlate it to a fresh state/log transition before claiming which effects were applied.
6. A missing log event is not proof that an event did not happen unless the relevant cursor interval is shown complete and the event stream's semantics are verified.
7. Keep current source rules, current controlled-player observations, spectator observations, historical records, model-derived values and hypotheses visibly separate.
8. Quarantine only the affected field/action/envelope where possible. Do not let an unknown effect invalidate unrelated known actions.

## 5. Decision-system architecture

The architecture is a product of the observability audit and vertical-slice results, not a prior assumption.

### 5.1 Inputs and actor binding

The runtime must bind a decision to the authenticated actor, account, side, turn, match, state freshness and the fields actually returned for that actor. It must explicitly distinguish:

- actor-private fields available to the controlled actor;
- public roster/state fields;
- visible UI presentation fields;
- fields hidden for other participants;
- inferred or reconstructed values;
- future outcomes and fields not available at decision time.

Do not design an arbitrary-actor provider around private inventories that the game does not expose. An offline scenario provider may construct explicit test actors, but its inventory provenance must be labelled and it must not masquerade as a live actor's inventory.

### 5.2 Candidate construction and legality

Build candidate actions only where their actor, skill, target, cost, resource, timing and required mechanic inputs are supported by the current contract. Keep the provenance and confidence of every condition.

- Start with the narrowest complete, verifiable action family.
- Do not claim exhaustive legality while any required sibling or constraint remains unknown.
- Use server responses and correlated transitions to validate the selected request path.
- Keep recommendation, user-confirmed execution and programmatic transport as separate modes until each is explicitly proven and authorized.

### 5.3 Evaluation and models

Use a measured, layered approach:

1. deterministic rule/constraint correctness for known action envelopes;
2. tactical evaluation or search where enough state/mechanics are available;
3. learned action ranking only when compared with a simple, reproducible baseline;
4. counterfactual/rollout methods only within explicitly supported mechanics and state boundaries;
5. match-outcome probability models only if they demonstrably improve a product decision or reporting use case.

Action selection and outcome prediction remain distinct responsibilities. Historical human actions and winners are observations, not optimal-action labels.

### 5.4 Runtime safety and operations

Keep explicit actor authorization, turn/freshness checks, idempotency, request correlation, reconciliation after ambiguous outcomes, kill switch, structured diagnostics and rollback. Production submission remains disabled by default. A successful build, synthetic match or unit test never grants live-action permission.

### 5.5 Match identity, raw values and behavioral adapter proof

Contributor review of the current #141 adapter branch identified specific pre-authorization acceptance gaps. Treat these as requirements for the first approved controlled-actor slice, not as proof of a live exploit or a live accepted request:

- The R245 modeled action path accepts a caller-supplied match ID separately from the state payload. It does not currently prove that the response's populated `season_match.id`, `match_id` and `match.match_id` agree with one another and with the requested ID before the engine-input provider/policy path runs. R248's read-only match check and R249's observation decorator do not substitute for enforcement in the action path.
- The successor slice must resolve every populated supported match-identity field, validate it as a positive safe integer, reject conflicting values, compare it with the requested/configured match, and bind the validated identity through state, engine input, decision receipt and request construction. Fail before candidate generation or policy ranking on missing, malformed, conflicting or mismatched identity.
- R244 preserves source-field presence and fallback metadata, but R245's modeled cost parsing uses a UI-style `value || 0` fallback. Missing, null, empty-string, false and explicit zero costs must remain distinguishable until the current client/server contract is verified. Never elevate a display fallback to an observed zero cost.
- Contributor review found no registered behavioral test that exercises the complete state-normalization → action-request-builder → acceptance/rejection/ambiguity → fresh-state reconciliation path. Export-shape smoke tests and inert no-network controller tests are not end-to-end proof.
- Add injected/no-network behavioral tests for actor/turn/match identity, contradictory match IDs, exact skill-ID mapping, duplicate skills, explicit zero vs absent/null/empty/false costs, target/life-state mismatch, changed turn, rejection, acceptance, ambiguous response and cursor gaps. Preserve the production POST lock.

## 6. Execution sequence

This order deliberately starts by validating reality before expanding the existing architecture.

### Phase 0 — product charter and baseline agreement

**Approved decision record:** [Phase 0 product charter](docs/PRODUCT_CHARTER.md), owner-approved 2026-12-07.

- Owner decisions establish the browser userscript as the product, one pinned controlled account acting only on its own turn, broad solo/team and all-class target scope, autonomous own-turn submission, essential WPR, measurable best-achievable product success, and the modular browser Engine as the forward architecture with R508 retained as historical reference.
- Plan 07 §4 evidence/authority vocabulary is retained unchanged and applied by contributors.
- The owner-supplied Veyra userscript MODEL snapshot is reconciled against `skill_book.json`; the remaining `eng_v3dev.js` ancestor/build-input limit is explicit and does not prevent recording the current catalogue relationship.
- Acceptance: the approved charter is merged, exact-head governance/modular CI passes, and the contributor agreement continues to follow Plan 07 §4. **Phase 0 completes on that merge; no later phase is activated by this acceptance.**

### Phase 1 — current runtime and observability audit

- **Owner-approved capture access (2026-12-07; capture-source scope clarified 2026-12-07):** the owner approved the standing read-only lobby capture path for `WerewuIf`, `replithater` and `dusk-wolf` in [Issue #152](https://github.com/AEG-1/veyra-model/issues/152#issuecomment-7473645133), then directed that automatic protected-main capture no longer require manual dispatch [here](https://github.com/AEG-1/veyra-model/issues/152#issuecomment-7486209034). A fresh capture starts automatically only on a push to protected `main` that changes the reviewed capture workflow or collector; the offline capture-safety job must pass first. The owner clarified that no external game build exists and evidence must come from the approved capture sources. The owner-directed replacement under PR #247 is a single same-origin lobby GET only: no authentication, credential reads, sign-in navigation, redirect following, battle-page request or write request. Optional `workflow_dispatch` may invoke only that same lobby-only path. Preserve the existing named-actor allowlist, `github.actor == github.triggering_actor`, first-attempt and protected-main checks. Collaborators may not rerun an existing push/dispatch run, hand off another actor's run, submit gameplay actions, change account/team settings or activate production. This permission authorizes only read-only lobby capture; it does not constitute current-client evidence or satisfy Phase 1 acceptance.
- **Current capture result and stop condition (2026-12-07):** first-attempt lobby-only run [#47855364452](https://github.com/AEG-1/veyra-model/actions/runs/47855364452) found zero sign-in forms/controls and stopped before authentication. A second approved lobby-only run [#47860241812](https://github.com/AEG-1/veyra-model/actions/runs/47860241812) reached a same-origin HTTPS sign-in route that returned HTTP 403 HTML, completed document state, one meta-refresh element, two scripts and zero forms/inputs/submit controls/links/iframes; see the sanitized receipt recorded in [Issue #152](https://github.com/AEG-1/veyra-model/issues/152). Neither run authenticated, accessed a credential, read game state, retained page/response content or submitted a gameplay action. The cause of the 403 is unknown because the page content and redirect target were deliberately not retained. The standing capture authorization remains narrowly available, but it is **not** an instruction to repeat an unchanged request: do not retry the same route, bypass the response, infer/follow its redirect, broaden selectors or weaken guards. The owner clarified that no external game build exists and Phase 1 evidence must come from the approved capture sources. Complete the owner-directed single lobby-only, no-authentication collector change in PR #247, then assess only its sanitized output. If it returns the same 403/no-form result, stop; do not repeat the unchanged request, follow redirects, inspect response content or relax guards. Phase 1 remains blocked pending actual capture-source evidence and independent review.
- Inspect the actual supplied browser client and the repository adapters it is intended to model.
- Map state reads, same-response actor identity, private/public field scope, skill descriptors, target presentation, turn ownership, team-leader permission, role-authorized autoplay control, existing AI-defense/timeout cycling and action request/response behavior.
- Verify all match-identity fields against the requested/configured match before any candidate generation or policy ranking.
- Preserve raw cost presence/type/value separately from UI fallback semantics; verify explicit zero, missing, null, empty and false cases.
- Identify exact freshness/cursor semantics and the evidence available for accepted, rejected and ambiguous requests.
- Add behavioral injected/no-network tests for the complete state-to-request-to-result/reconciliation path; current exported-function smoke coverage is insufficient.
- Separate client UI validation from server acceptance and state transition evidence.
- Do not send programmatic live actions as part of this audit.
- Acceptance: source/field/role map with exact evidence references, gaps and a minimal actor-bound decision contract.

### Phase 2 — historical corpus integrity and descriptive audit

- Finish full archive SHA/ZIP CRC validation, every-line parsing and per-shard counts.
- Produce immutable manifest and family-separated Parquet datasets with row-level archive/shard/line/hash lineage.
- Stratify all fields by spectator/player perspective, version, match mode, event family and time/cursor where present.
- Audit observed skill names/IDs/aliases, class associations, event kinds, effects and apply/tick/expire/clear sequences.
- Report observed-but-not-catalogued, catalogued-but-not-observed, version conflicts and ambiguous cases without turning absence/frequency into legality or probability.
- Keep raw bulk data external; store the parser, schemas, compact manifests and reviewed aggregates in Git.
- Acceptance: reproducible full-corpus conversion and bounded, version/perspective-aware descriptive reports.

### Phase 3 — R508 compatibility and live-client baseline

- Reproduce selected historical traces against the exact R508 build to identify what the implementation actually models.
- Compare R508 output with recorded events and classify matches, mismatches, unknowns and unsupported transitions.
- Separately exercise current controlled-actor read/recommendation workflows with no production submission.
- Baseline existing AI-defense/timeout-cycle behavior and role-authorized autoplay behavior; do not rebuild either without a demonstrated failure.
- Acceptance: compatibility report and current-client baseline with no unsupported claim of canonical rule equivalence.

### Phase 4 — minimum end-to-end vertical slice

Choose one owner-approved mode, one authorized controlled actor and one bounded action family.

- Read one fresh same-response player-side state and bind the exact actor/turn.
- Use only that actor's returned private inventory plus verified public state and explicitly supported mechanics.
- Build and explain the supported candidates; preserve unresolved conditions and do not claim an exhaustive action domain if the proof is incomplete.
- Produce a recommendation with provenance, freshness and reason codes.
- In a non-production controlled test, correlate the selected request (or user-executed action) with explicit acceptance/rejection and the resulting state/log transition. Do not bypass the production lock.
- Test stale state, actor/match mismatch and contradictory match identity, exact skill mapping, duplicate skill IDs/names, target disappearance, missing/null/empty/zero/false cost values, rejected request, accepted response, changed turn, timeout/ambiguous response, cursor gap and fresh-state reconciliation.
- Acceptance: repeatable end-to-end evidence for this narrow slice, with no claim about unsupported classes, modes or mechanics.

### Phase 5 — incremental mechanics and scope expansion

- Expand by action family/mechanic only after its current input contract and consequence path are independently understood.
- Add historical edge cases as regression fixtures with source/version/perspective labels.
- Cross-check changed or new mechanics against current client/server behavior or genuinely authoritative sources. Keep conflicting versions separate.
- Add effect ownership, scheduler, expiry, shield/source and resource behavior only when the required observations/rules are available.
- Acceptance: each increment has positive, negative, boundary and regression coverage and improves the supported surface without changing unrelated behavior.

### Phase 6 — decision-quality and win-probability evaluation

- Establish simple baseline decision policies and measurable decision outcomes before training.
- Define evaluation populations from the approved product scope and available observability, not inherited assumptions.
- Separate recommendation quality, server acceptance, observed tactical outcomes, match outcomes and model calibration.
- Use independent data splits where needed; prevent match/actor/root ancestry leakage.
- Choose sample sizes, subgroup floors, uncertainty intervals and acceptance limits from the intended decision risk and pilot variance. Preregister them before confirmatory evaluation; never relax them after seeing results.
- Keep synthetic-simulator performance distinct from observed-game performance.
- Win-probability prediction is an owner-approved core capability. Evaluate Brier score, log loss, calibration intercept/slope, reliability and discrimination against base-rate and existing-engine baselines on the declared target population; keep raw and calibrated probabilities distinct.
- Evaluate decision quality separately from WPR quality. A better-calibrated win estimate does not, by itself, establish better action selection.
- External comparisons may supplement the baseline only when their population, rules, source and methodology are reproducible.
- Acceptance: published baseline, preregistered protocol, defined WPR metrics/thresholds and independent reproducible evaluation.

### Phase 7 — release hardening and deployment

- Package the actual supported deployment surface; do not assume the historical two-file ZIP contract without validating it.
- Test start/stop, refresh, recovery, actor changes, stale state, network ambiguity, duplicate request, rollback and kill switch.
- Verify exact hashes and permissions for the deployed artifact.
- The owner has approved autonomous submission as the product target for the one pinned account on its own turn. This does not unlock the current development artifact or bypass Phase 1, Phase 4 behavioral validation or release checks.
- Require explicit owner release authorization before production activation of the exact package; no broader account, teammate or team-control authority may be inferred.
- Acceptance: offline safety suite passes, the exact package is reviewable/reversible, and the separate production-activation decision is recorded.

## 7. Evaluation and completion language

Do not inherit the old Annex A numerical thresholds without a new owner-approved, risk-based evaluation protocol.

Report at least these distinct outcomes where relevant:

- **Compatibility:** exact R508 output against a specified historical trace and pinned build.
- **Runtime observability:** which fields/actions were actually visible to which role and at what time.
- **Action acceptance:** exact request accepted/rejected/ambiguous, with correlated resulting state.
- **Decision quality:** comparison with a named baseline or independently defined reference on a supported decision set.
- **Tactical outcome:** observed or simulated consequences with their evidence class.
- **Match outcome prediction:** calibration/discrimination only for a defined target population and protocol.
- **Operational readiness:** offline reliability, recovery, idempotency, rollback and permission tests.
- **Production activation:** explicit owner decision; never inferred from any other result.

Every report must name the artifact, code/data version, source perspective, support scope, denominators, exclusions, uncertainty and unrun checks. Use `NOT_RUN`, `INCOMPLETE`, `BLOCKED`, `SUPPORTED_FOR_SCOPE`, `HISTORICAL_ONLY`, `SYNTHETIC_ONLY`, `OBSERVED_NOT_AUTHENTICATED` and `QUALIFIED_FOR_DECLARED_SCOPE` as distinct labels. Do not label the whole Engine qualified based on a narrow vertical slice.

## 8. Data, privacy and reproducibility

- Keep the historical raw archive immutable and external because of its size and lineage requirements. The owner describes its game observations as publicly viewable; this does not remove the need to avoid unnecessary personal identifiers in derived public reports.
- Preserve archive and shard hashes, timestamps, build/version, parser version and line-level provenance.
- Keep raw, structured, derived and model-generated records separate.
- Store compact non-identifying fixtures for tests; do not commit the full bulk archive or unredacted credentials/cookies/CSRF tokens/session data.
- A refreshed next-season capture must be a separate immutable corpus, not an overwrite of this historical archive.
- Make every build and evaluation reproducible from pinned source, configuration, data manifest and tool versions.

## 9. Change control and migration from Plan 06

- Plan 06 is preserved unchanged at [`history/PLAN_06_LOCKED.md`](history/PLAN_06_LOCKED.md). Its prior thresholds, gates, receipts and claims retain their original historical meanings; they are not retroactively rewritten.
- This Plan 07 successor is owner-approved and becomes the governing plan on merge to the default branch. The archived Plan 06 retains historical validity only for work and receipts produced under its original definitions.
- Until then, do not merge Plan-06 implementation PRs into `main`, start the old post-#141 Tier 0/1 sequence, open any protected final holdout, run confirmatory training/calibration, enable live submission or activate production.
- Preserve all old branches, CI records and PR histories. Reuse code only after checking it against the approved successor's actual product scope and acceptance contracts.
- Keep one consolidated execution queue. One accountable owner/branch per deliverable; no parallel duplicate integration branches.
- Any future quantitative thresholds or confirmatory protocol must be approved and frozen before confirmatory data is inspected.

---

**End of VEYRA Operating Plan 07**
