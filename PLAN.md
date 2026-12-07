# VEYRA — OPERATING PLAN 07
**Execution reset: 2026-12-07**  
**Status:** active; sole execution-priority authority.

## Objective

Build VEYRA as an autonomous browser userscript that makes strong, evidence-based decisions for the one account it is authorized to control, on that account's own turn. The existing owner-approved product charter remains in force: solo and team play, supported classes and action families, autonomous own-turn decisions, and win-probability prediction as a core capability.

The project now runs as **parallel workstreams**, not a chain of phase approvals. The current work is to inspect the existing historical data, obtain the actual current game-client source using the configured credentials, and make worker-sized jobs run concurrently. None of these workstreams waits for another to finish.

## 1. Active workstreams

### A. Dissect the existing Parquet corpus

Parent issue [#148](https://github.com/AEG-1/veyra-model/issues/148); family workers:

- [#251 — logs and matches](https://github.com/AEG-1/veyra-model/issues/251), assigned to `WerewuIf`.
- [#252 — turns](https://github.com/AEG-1/veyra-model/issues/252), assigned to `replithater`.
- [#253 — raw snapshots and misc](https://github.com/AEG-1/veyra-model/issues/253), assigned to `dusk-wolf`.

Use the existing five-family Parquet bundle, Actions artifact `16062205690`, produced by run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681). It contains 7,581,330 rows from 20 NDJSON shards: logs=7,016,751; matches=29,756; turns=492,520; raw=42,296; misc=7. The artifact is 633,949,429 bytes and is currently scheduled to expire on 2027-01-06.

The immutable source archive is [ezyZip.zip](https://github.com/AEG-1/veyra-model/releases/download/dataset/ezyZip.zip), 502,170,934 bytes, SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`. The v1.0.3 converter source remains preserved on branch `work/plan07-historical-pvp-workpackage-a`, head `b517c73391f62faa79464558abb8dbaeb3dc956a`; its PR #155 is closed unmerged as an archival source snapshot.

Do **not** reconvert the corpus. Inspect each family independently and report schema, field paths/types, presence and value-state distributions, joins, actor perspective, event/skill patterns, cursor/timestamp candidates and unresolved semantics. Each worker supplies a reproducible query/script and sanitized aggregate report. Keep raw player/account values out of commits, issues, logs and public artifacts.

The previous heuristic privacy receipt remains a warning against publishing raw data; it is not a reason to block aggregate-only internal investigation. Do not describe heuristic counts as anonymity or privacy clearance.

### B. Capture the current game-client source with credentials

Active issue [#152](https://github.com/AEG-1/veyra-model/issues/152), assigned to `replithater`.

The existing workflow `.github/workflows/phase1-readonly-client-capture.yml` already references repository Actions secrets `DEMONICSCANS_LOGIN_USER` and `DEMONICSCANS_LOGIN_PASSWORD`; the collector checks for both and fails closed if either is unavailable. Use these secrets in the workflow environment only. Never print or persist their values, session cookies, authorization headers or CSRF material. Secret presence itself is not exposed in repository status.

Use the real sign-in form and the collector's single same-origin sign-in POST. After successful authentication, inspect the lobby and battle page and their read-only state GETs, including `/pvp_battle_state.php`. The battle page is part of the standard capture; there is no optional input or separate owner opt-in.

The current collector records external JavaScript fingerprints and hashes but discards the bodies. Extend it to retain the bounded external `.js` / `.mjs` source files needed for analysis, with stable indices, content types, byte counts and exact SHA-256 hashes in a manifest. Capture source files, not authenticated HTML or user data. Keep JSON responses as sanitized schema/path/type summaries. Do not retain raw state values, page HTML, inline scripts, cookies, headers, request bodies, HAR or screenshots.

Remove the extra actor allowlist, actor/triggering-actor equality and one-time handoff rules. Any collaborator who already has repository write access may start a fresh capture from `main`; ordinary GitHub repository permissions and protected-main rules remain. No owner-specific workflow approval is required.

The only permitted write is the single same-origin sign-in POST. All subsequent requests must be same-origin GET/HEAD. Block gameplay action/mutation endpoints. Do not submit game actions or change account/team settings during source capture. Do not bypass a 403, CAPTCHA or external redirect; record a sanitized outcome and stop that attempt.

Target a 15-minute job timeout and retain the source bundle plus sanitized manifest as an Actions artifact.

### C. Run worker-sized jobs in parallel

Issue [#254](https://github.com/AEG-1/veyra-model/issues/254), assigned to `dusk-wolf`.

Replace long serial jobs with independent jobs:
- One job per Parquet family: logs, matches, turns, raw and misc.
- `max-parallel: 5`, `fail-fast: false`.
- Each job has a 15-minute timeout, its own deterministic artifact and independent retry.
- A failed family must not cancel successful siblings; rerun only the failed job.
- Credentialed source capture is a separate workflow and runs independently of all Parquet jobs.
- Do not couple capture, conversion, privacy screening, lineage and publication into one monolithic workflow.

Do not rerun the full conversion merely to start analysis. Download the existing pinned Parquet artifact by source run/artifact identity. Keep dependencies pinned and outputs reproducible.

## 2. Existing source inventory

- Owner-supplied VEYRA userscript snapshot: version 2.9.28-dev.8, 386,890 bytes, SHA-256 `f55f79b99bfc09153a6788e95a2be2ce95a0e7de8f775bb03e3edc23cc27b140`. It is VEYRA integration source, not the game's own current client source.
- Historical source archive and converted Parquet artifact: identities and row counts listed in workstream A.
- Current credentialed Playwright capture workflow and collector: listed in workstream B.
- Existing modular Engine and R508 compatibility/reference source remain in the repository; new findings should be connected to the Engine only when evidence supports the behavior.

## 3. Delivery rules

1. **Parallel by default.** Data dissection, authenticated source capture and workflow simplification proceed at the same time. No project-level owner approval or cross-workstream wait is required to start or finish a task.
2. **Small jobs.** Every Actions job targets 15 minutes. Split work by family or deliverable rather than extending a run toward two hours.
3. **One meaningful change per PR.** Avoid serial hash/status-only commits and duplicate branches. A coherent documentation reset should be one commit; implementation should be grouped by independently testable behavior.
4. **Independent results.** Each worker owns a bounded issue, artifact and report. One worker's failure does not hold the others.
5. **Evidence over assumptions.** Preserve unknown fields, timestamp units, timezones, cursor semantics and viewer perspective as unknown until the source proves them.
6. **Keep sensitive material private.** Credentials stay in GitHub Secrets; authenticated session material stays in memory; reports and public artifacts contain aggregates/source code only, not account data or raw state.
7. **Normal repository protection remains.** Use the existing protected-main PR and required-check process. This is not an owner-only runtime gate and does not serialize worker tasks.

## 4. Product and runtime boundaries

The authorized decision actor remains the authenticated account bound to the run, and character actions are valid only on that account's own fresh, authorized turn. Team-wide controls require both verified team-leader identity and the server permission flag. Historical spectator records never establish a participant's private inventory or current action legality.

Source capture is read-only apart from the one sign-in POST. It does not submit gameplay actions. Autonomous action selection/submission remains the intended product behavior, but live execution is a separate runtime capability—not part of source-capture or Parquet-dissection jobs.

## 5. Immediate completion targets

- Family reports explain what the existing Parquet actually contains, how its families relate, and what remains unknown.
- The authenticated capture yields attributable game-client JavaScript source files, exact hashes, a manifest and sanitized state/API shape summaries.
- Parquet family jobs visibly run concurrently, finish independently within their time budgets and support selective reruns.
- The three workstreams can advance and deliver independently; integration follows the evidence as it arrives, without recreating a sequential approval queue.
