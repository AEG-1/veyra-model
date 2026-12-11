# Repository cleanup review — archived snapshot and current-main follow-up

> The original review below is a historical snapshot tied to its recorded commit. The dated current-main follow-up at the end reconciles the later Git tree without rewriting that baseline. Neither section is a worker-start document. For the current per-path consumer graph, run the generated audit from the exact checkout being reviewed.

**Reviewed baseline:** protected `main` at `95f8657492e3989945c5849571dcc0f4ff609628` (typed same-match actor/target/skill-descriptor relation analysis), 318 tracked blobs in the Git tree (`bc72535bb135575ac8b93d6205600f82a89ac669`). This refreshes the 313-blob snapshot at `4169638fb57f7d41b3d1f1e7d3be5afd521598ec`, the 312-blob snapshot at `eea3fbcc5c4836837829bc7cbd7df6341d0f8e75`, the 310-blob snapshot at `b0af64e2ccee231c86e5ccaccfa1e08999c9efa1`, the 308-path snapshot at `fd526bba09dcf12cc4c6224e82d38c50a58a446c`, the prior 302-path snapshot at `34911e73511fbba94915451a7c152a45ff6f5946`, and the original manual review based on `b42b1289bd54a6a8596e8927e87ac4e6c97d6057` / 179 tracked text files. The machine-readable inventory remains generated from `git ls-files`; the updated counts below were cross-checked against the exact current `main` Git tree.

## Reproducible inventory

Run from the repository root:

```sh
npm run audit:structure:json > /tmp/veyra-repository-consumer-audit.json
npm run audit:structure > /tmp/veyra-repository-consumer-audit.md
```

The JSON and Markdown outputs enumerate every tracked path. For each path, the report provides:

- the legacy classification plus a repository role, one-line responsibility and authority/evidence scope;
- module-registry membership, current modular-build reachability and the specific reachable build targets (`headless`, `kernel`, `decision`);
- direct static imports, detected external import specifiers, inbound consumer evidence (source path, reference kind and package-script consumer where applicable), and static consumer counts;
- a per-executable-file warning that runtime reflection, computed imports and external/dynamic callers are not ruled out by static analysis.

The same generator checks registry paths, recorded byte counts/digests, registered builder dependencies, source import edges, package scripts, workflow path references, exact source-content duplicates and basename collisions. The registry/build check is also exercised by `tests/repository-structure-audit.cjs` in the `repository-build-integrity` test group.

The map deliberately separates three questions: whether a file is tracked, whether it is reachable from one of the three modular build entries, and whether a package/workflow/import/path consumer refers to it. A file that is not in a browser/headless bundle is not thereby dead.

## Current tracked-tree taxonomy

The 318-path current-main tree groups as follows. These are Git tree counts, not semantic claims about how many modules are runtime-loaded.

| Path area | Tracked paths | Role |
|---|---:|---|
| `.github/` | 12 | CI workflows, issue/PR templates and repository automation |
| `build/` | 8 | Module registry, generated build receipts/checksums and validation evidence |
| `data/` | 12 | Rule tables, skill catalog/riders, readiness inputs and pinned R557 seed manifests |
| `docs/` | 51 | Product/architecture contracts, mechanics crosswalks, evidence analysis and operator guidance |
| `history/` | 3 | Superseded plans and prior engine-state records retained for provenance |
| `qualification/` | 2 | Qualification/release gate state and guidance |
| `research/` | 4 | Capture and counterfactual research adapters |
| `runtime/` | 7 | Game-client adapters and runtime safety controls |
| `scripts/` | 40 | Build/verification/audit tools, evidence workflows and historical/Phase 1 tooling |
| `src/` | 44 | Maintained Engine core, action domain, strategy and runtime entrypoints |
| `tests/` | 105 | Mechanics, provider, browser, training, privacy, provenance and build contracts |
| `training/` | 15 | Self-play, WPR, simulator roots, opponent baselines, evaluation and model support |
| `ui/` | 4 | Browser panel implementation and package/documentation support |
| `work/` | 2 | Current Engine manifest and operational status snapshot |
| Root files | 9 | Plan, agent/contribution/security guidance, package metadata and source checksum |
| **Total** | **318** | **Every tracked path is included in the generated inventory** |

The generated inventory is the authoritative per-file list. This table is a concise directory summary, not a substitute for the individual path/consumer rows.

## Change since the 302-path baseline

The protected-main comparison from `34911e73511fbba94915451a7c152a45ff6f5946` to `95f8657492e3989945c5849571dcc0f4ff609628` adds sixteen tracked paths and deletes none:

- `.github/workflows/shadow-userscript-artifact.yml` — read-only installable shadow artifact/provenance workflow.
- `data/plan07_simulator_root_seed_manifest_r557_v3.json` — versioned R557.3 match-start root manifest.
- `docs/PLAN07_SINGLE_MATCH_BASELINE_MECHANICS_CENSUS.md` — corrective evidence-connected mechanics audit.
- `docs/REPOSITORY_LAYOUT.md` — repository responsibilities and conservative migration policy.
- `docs/SHADOW_USERSCRIPT_INSTALL.md` — install/update/rollback guidance for the shadow artifact.
- `tests/independent-sibling-audit-astral-cataclysm-r182-r546.cjs` — synthetic Engine interaction regression registered in the mechanics group.
- `scripts/historical_pvp_corpus/summarize_event_linked_mechanics.py` — aggregate-only same-row join of pinned standalone-log proc/token/Poison/heal/tick/duration signals to event, actor/target, skill and log cursor/turn type-shape context; it does not emit raw identifiers/values or infer chronology/causality.
- `tests/test_historical_pvp_event_linked_mechanics.py` — synthetic denominator, privacy, source-shape and same-row cursor/turn contract tests for the mechanics analyzer.
- `scripts/historical_pvp_corpus/summarize_raw_linked_mechanics.py` — aggregate-only signal-specific context joins from embedded raw events to standalone logs through the existing typed same-match candidate key; missing/ambiguous candidates are excluded from comparisons, and the link is not treated as event identity or chronology.
- `tests/test_historical_pvp_raw_linked_mechanics.py` — synthetic coverage for typed candidate links, duplicate/missing rows, repeated embedded occurrences, source-state reconciliation and privacy.
- `.github/workflows/plan07-stage-d-training.yml` — read-only R557.3 Stage D draft-lock validation, bounded integration contract and strictly gated protected training-root job.
- `package-lock.json` — committed dependency graph for reproducible `npm ci` and source-identity validation.
- `scripts/plan07_stage_d_training_run.js` — R557.3 training-only runner; validates the real independent #488 comment and frozen identity before root generation.
- `tests/plan07-stage-d-one-cell-integration.cjs` — bounded R557.3 5v5 training-root integration with completed/blocked pair, rollout and fit denominators plus the single Judgment Seal quarantine.
- `tests/plan07-stage-d-training-runner-contract.cjs` — lock, approval-evidence and pre-root fail-closed runner contract.
- `tests/judgment-seal-source-action-clock-r551.cjs` — synthetic regression for the maintained Engine's applier-action clock on Judgment Seal and R173's fail-closed source-death quarantine; explicitly does not infer the live-game expiry rule.

The current `work/` directory contains two tracked files and is included explicitly in the 318-path area table; the older 302-path summary's area rows omitted this directory even though its total included those paths. All sixteen additions are tied to an execution, data, documentation or test consumer and are not orphan candidates.

## Reviewed implementation and duplicate boundaries

The following are the maintained responsibilities; static registry reachability and direct consumers are recorded per path in the generated report.

- `src/core/` owns canonical combat state, math, effects, scheduling and transitions. `src/actions/native_action_catalog.js` is the maintained native candidate/action catalog.
- `src/actions/current_viewer_native_legal_action_provider_r553.js` is the shared current-viewer provider composition. It binds the R244 own-inventory reader, R385 seven availability gates, R422 descriptor identity, R423 targets and R445/R447 action envelopes. It is not a second rules engine. The active integration is current-viewer only; private opponent/teammate loadouts and backend acceptance are not inferred.
- The R442 → R443 → R445 envelope sequence is a maintained extension chain: R443 delegates the earlier Revive rule to R442, and R445 extends R443 with the additional bounded action families. These are not same-purpose duplicate implementations.
- `runtime/adapters/` contains game-client identity/state, observation and action-transport boundaries. These modules are deliberately separate from canonical combat mechanics.
- `src/strategy/` and `research/` contain strategy, observation and bounded research/counterfactual logic. Research modules may be direct build dependencies or research-only consumers; the generated target map decides reachability, not their filename suffix.
- `training/pipeline/`, `training/wpr/`, `training/opponents/` and `training/evaluation/` are training/evaluation-only responsibilities. A module not reachable from the browser kernel is not automatically an orphan.
- `scripts/plan07_candidate_coverage_bridge_r550.js` is Stage D orchestration: it joins the existing R501/R511 candidate receipt and R514 independent audit to R173's structured candidate contract. It is not a new action legality provider.
- `data/` contains canonical skill/rule inputs and pinned simulator root seed manifests. Historical observations remain evidence, not permission or mechanics authority.

This review makes no removals, renames or merges. The earlier UI cleanup remains: `ui/src/panel.css` is absent; the Shadow DOM panel owns its injected stylesheet, and the existing UI smoke contract checks that behavior. The retained `training/models/r455/README.md`, `ui/README.md` and `ui/package.json` remain documentation/package metadata, not orphan implementation.

## Candidate duplicate/orphan disposition

No file is removed merely because it is versioned, outside a build root, has a low inbound count, or shares a basename with another file. The JSON report includes exact byte-identical source groups and basename collisions for review; a collision is only a prompt to inspect module IDs, import edges and runtime ownership.

In particular, the R553 composition, the R244/R245 runtime adapters, R173 counterfactual runner and R273/R369 training path are distinct responsibilities. No second current-viewer provider was introduced. Repeated per-skill sibling tests retain separate files where their fixtures and mechanics failure attribution differ; the explicit six-group runner supplies domain-level organization without hiding which action contract failed.

**Disposition for this pass:** retain all current tracked source, data, evidence, tests and historical plans. The refreshed audit classifies the current tree and records detectable consumers; it does not prove the absence of undisclosed external/dynamic use.

## Static-audit limits

The audit detects literal CommonJS/ESM imports, builder `__require` edges, repository path references, package scripts and workflow references. It does not prove the absence of dynamic imports, computed `require`/filesystem paths, reflection, shell-generated commands, third-party callers or undocumented operational consumers. Nor does a build-reachability edge authenticate gameplay/server authority. Any future move/removal requires a refreshed inventory, complete inbound-reference migration, exact module-registry/build update and behavior-preserving tests in one coherent change.

 
## Current-main follow-up — 2026-12-11

**Snapshot:** protected `main` commit `15b2fdb530fa057e815bb24e75b71ece0e04caf1`, Git tree `17fd89b2b50fe0a55fade35d2c1ee625e7e39c8a`; 327 tracked blob paths. This refresh includes the merged #612 trainer-provenance change.

### Reconciliation to the archived 318-path baseline

Compared with `95f8657492e3989945c5849571dcc0f4ff609628` (318 blobs), current main has ten added paths and one removed path (net +9). Since the prior `639f5d6...` snapshot, merged PR #612 modified eight existing paths (the trainer implementation, tests, readiness audit, generated registry and checksums) without adding or removing tracked paths; the current path inventory remains 327. The ten additions relative to the archived baseline are:

- `.github/SECURITY.md` (moved from root `SECURITY.md`).
- `.github/workflows/analyze-pinned-solo-resource-pairs.yml`.
- `docs/PLAN07_STAGE_D_MODEL_SELECTION_R494_PREREGISTRATION_DRAFT.md`.
- `docs/evidence/current-client/r489-evidence-to-contract-gap-map-2026-12-11.md`.
- `scripts/audit_plan07_model_selection_readiness_r494.js`.
- `scripts/historical_pvp_corpus/analyze_pinned_solo_resource_pairs.py`.
- `tests/plan07-model-selection-readiness-r494.cjs`.
- `tests/strategic-observable-hypothesis-scenario-r267.cjs`.
- `tests/test_historical_pvp_solo_resource_pairs.py`.
- `tests/userscript-page-context-boundary-smoke.cjs`.

The removed root `SECURITY.md` and its current destination `.github/SECURITY.md` have the same Git blob ID (`f7960f00ae9103b0e911b012b32f9647ee94f73e`): a verbatim path relocation, not a policy-content change.

### Current tree counts

| Path area | Tracked paths |
|---|---:|
| `.github/` | 14 |
| `build/` | 8 |
| `data/` | 12 |
| `docs/` | 53 |
| `history/` | 3 |
| `qualification/` | 2 |
| `research/` | 4 |
| `runtime/` | 7 |
| `scripts/` | 42 |
| `src/` | 44 |
| `tests/` | 109 |
| `training/` | 15 |
| `ui/` | 4 |
| `work/` | 2 |
| Root files | 8 |
| **Total** | **327** |

The maintained audit's source-path scope contains 239 tracked paths; the module registry currently contains 79 entries. These are different denominators: source scope includes tests, tools, data and other non-bundle paths.

### Duplicate and consolidation disposition

Git-tree blob-ID comparison found zero exact duplicate blobs across the 239 source-path entries. The only basename collision is `README.md` in `qualification/`, `training/`, `training/models/r455/` and `ui/`; these are documentation in separate domains, not competing executable authorities. No source/data/test move, merge or deletion is justified by this current tree review.

This structural comparison does not replace the per-path consumer graph. On the exact checkout, regenerate the inventory and its Markdown view, then run the registered contract:

```sh
npm run audit:structure:json > /tmp/veyra-repository-consumer-audit.json
npm run audit:structure > /tmp/veyra-repository-consumer-audit.md
npm run test:repository-build-integrity
```

The maintained audit classifies every tracked path and records imports, detected external imports, path/package/workflow consumers, registry membership, build target reachability and unresolved static references. Static analysis cannot rule out computed imports, reflection, shell-generated paths or out-of-repository consumers. A zero-consumer row remains a review candidate, not a deletion decision.

**Disposition at this archived baseline:** the tree was reconciled through `15b2fdb530fa057e815bb24e75b71ece0e04caf1`; no speculative rename, merge or deletion was proposed. #485 was subsequently closed as `completed` on 2026-12-10. Any later candidate still requires one demonstrated behavior owner, complete consumer migration and behavior-preserving tests.

## Conservative candidate disposition — 2026-12-11

The exact-ref consumer report artifact from run [#48850761691](https://github.com/AEG-1/veyra-model/actions/runs/48850761691), artifact `16557716323`, recorded 328 tracked files, 79 registered modules, 204 builder edges and three conservative review candidates. The report includes the full tracked-path JSON/Markdown maps; it does not establish absence of external or computed consumers.

### Retired temporary Cloudflare route diagnostic

Removed these three tracked paths as one retired feature family:

- `scripts/phase1/cloudflare-route-diagnostic/wrangler.toml`
- `scripts/phase1/cloudflare-route-diagnostic/worker.mjs`
- `tests/phase1/cloudflare-route-diagnostic.test.mjs`

Their provenance is bounded and verifiable. All three were introduced together by commit `a40cbbf0e89de1958d0731e4731fecaf751019fe` with the one-shot workflow `.github/workflows/phase1-cloudflare-route-diagnostic.yml`. That workflow deployed the fixed-target Worker with Wrangler's `--temporary` option, issued one authenticated GET probe, and ran the `.mjs` contract as its only test caller. PR #503 explicitly retired and deleted that workflow in commit `5399e1b6e98a525e3a29fe6b28d8f65780cfc99f`; the present Phase 1 workflow is a different credential-free local capture contract and does not call these files. The Wrangler config had no other in-repository caller; the worker's only remaining static consumer was the unregistered `.mjs` test. There is no current workflow, package script, maintained product build target or registered test group requiring this diagnostic family.

The three files are removed together; the original commits remain in Git history. This is not a deletion based solely on versioned names or low consumer counts: it completes the retirement already made in #503 by removing the now-uninvoked implementation and its orphan contract. Static scans cannot prove that nobody retained an out-of-repository copy or manually invoked Wrangler, but no such external contract is documented or required by the locked Plan.

### Sanitized formula type fixture — retain

The candidate `tests/fixtures/raw_embedded_formula_member_types_v1.json` is **not** orphaned. The maintained Python contract `tests/test_historical_pvp_raw_embedded_formula_paths.py` loads it as its pinned input, and that test is invoked by the historical match-log workflow. The old expression assembled the path from four separate `Path / "component"` operations, so the conservative static path-literal scanner did not recognize it. The test now uses one explicit relative path literal; this does not change the fixture or test behavior, but makes its consumer edge visible in the audit.

**Disposition:** remove the fully retired one-shot diagnostic family; retain the formula fixture with an explicit discoverable path. This is a post-closure follow-up to the #485 cleanup completed on 2026-12-10; the synchronized exact-head consumer-audit artifact and zero-candidate result are recorded in the next section. No active historical evidence or Engine/product behavior is changed.

## Post-#622/#623 integrated cleanup audit — 2026-12-11

The exact protected-main snapshot for final integration is commit `4ee3952be85286276bc201e15d15dd450adb8d3b`, Git tree `d18bcee3a1c8afcbecec56b6f360b353d1d5b8dd`. It includes the merged #619 read-only consumer-audit workflow and 12-workflow inventory, #622 asynchronous Stop/restart invalidation regression tests, and #623 R244 own/inherited accessor-safe descriptor boundary.

Applying this PR's three-path diagnostic retirement and formula-fixture path-literal correction to that current main produces **325 tracked files**, **236 source-scope paths**, **79 registered modules** and **12 workflows**. The #622/#623 merges modify existing paths but do not change these counts.

| Path area | Post-cleanup tracked paths |
|---|---:|
| `.github/` | 15 |
| `build/` | 8 |
| `data/` | 12 |
| `docs/` | 53 |
| `history/` | 3 |
| `qualification/` | 2 |
| `research/` | 4 |
| `runtime/` | 7 |
| `scripts/` | 40 |
| `src/` | 44 |
| `tests/` | 108 |
| `training/` | 15 |
| `ui/` | 4 |
| `work/` | 2 |
| Root files | 8 |
| **Total** | **325** |

### Exact-head post-cleanup consumer audit

An initial pre-sync audit of the cleanup branch was recorded by run [#48854063825](https://github.com/AEG-1/veyra-model/actions/runs/48854063825), artifact `16557679229`, digest `sha256:62c2dd1cc21e13de6df257360995ea47fe00afd11dea16ddc99cfee01ec01873`. The final synchronized PR head `44f3f20d6a08c486eeffe89b018e00a997cf6724` was independently inventoried by post-sync run [#48855272583](https://github.com/AEG-1/veyra-model/actions/runs/48855272583); its full JSON/Markdown artifact is **16560117393**, SHA-256 digest `0bf97f78bfa1a77f798f6954a5ab342762449eab04d02cd94f3ca2be77a4b5ff` (30-day retention, expires 2027-01-10).

The report confirms:

- **325/325** tracked files classified.
- 236 source-scope paths; 79 registered modules; 12 tracked workflows.
- 204 builder dependency edges.
- Zero missing, untracked or integrity-mismatched registry modules.
- Zero unresolved builder dependencies.
- **Zero conservative candidate orphans**.
- The historical formula-member fixture is a visible test consumer, not an orphan.
- The three retired Cloudflare diagnostic paths are absent from the inventory.

The synchronized exact head passed Engine validation #48855272534 and sanitized historical match/log analysis #48855272528; post-sync repository consumer audit #48855272583 also passed. Retained R508 syntax and unrelated pinned-Parquet analysis lanes were skipped by path scope, not claimed as passes. The artifact is the full per-path inventory, not merely an aggregate count; static analysis still cannot prove the absence of undocumented external/manual use.

**Disposition:** all three retired one-shot diagnostic files are removed as a single completed retirement; the sanitized formula fixture is retained and its consumer is statically visible. #485 was already closed as completed on 2026-12-10; this PR is a post-closure evidence-backed cleanup follow-up and does not reopen or re-close it.
