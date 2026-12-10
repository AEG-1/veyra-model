# Repository cleanup review — current consumer-backed disposition

**Reviewed baseline:** `main` at `34911e73511fbba94915451a7c152a45ff6f5946` (R550 integration), 302 tracked paths in the Git tree. This replaces the old manual review based on `b42b1289bd54a6a8596e8927e87ac4e6c97d6057` and 179 tracked text files. The current inventory is generated from `git ls-files`; it is not inferred from the older path count.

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

The 302-path mainline baseline groups as follows. These are Git tree counts, not semantic claims about how many modules are runtime-loaded.

| Path area | Tracked paths | Role |
|---|---:|---|
| `.github/` | 10 | CI workflows, issue/PR templates and repository automation |
| `build/` | 8 | Module registry, generated build receipts/checksums and validation evidence |
| `data/` | 11 | Rule tables, skill catalog/riders, readiness inputs and pinned R557 seed manifests |
| `docs/` | 48 | Product/architecture contracts, mechanics crosswalks, evidence analysis and operator guidance |
| `history/` | 3 | Superseded plans and prior engine-state records retained for provenance |
| `qualification/` | 2 | Qualification/release gate state and guidance |
| `research/` | 4 | Capture and counterfactual research adapters |
| `runtime/` | 7 | Game-client adapters and runtime safety controls |
| `scripts/` | 37 | Build/verification/audit tools, evidence workflows and historical/Phase 1 tooling |
| `src/` | 44 | Maintained Engine core, action domain, strategy and runtime entrypoints |
| `tests/` | 99 | Mechanics, provider, browser, training, privacy, provenance and build contracts |
| `training/` | 15 | Self-play, WPR, simulator roots, opponent baselines, evaluation and model support |
| `ui/` | 4 | Browser panel implementation and package/documentation support |
| Root files | 8 | Plan, agent/contribution/security guidance, package metadata and source checksum |
| **Total** | **302** | **Every tracked path is included in the generated inventory** |

The generated inventory is the authoritative per-file list. This table is a concise directory summary, not a substitute for the individual path/consumer rows.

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
