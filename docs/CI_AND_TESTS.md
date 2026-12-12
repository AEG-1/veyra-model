# CI, test groups and reproducible builds

This page describes the maintained validation entry points. It does not change the Plan 07 safety boundary or authorize release, final-test access, credentialed capture, or live action submission.

## Node test groups

Run all six groups with `npm run test:smoke`, or run one domain independently:

| Command | Scope |
|---|---|
| `npm run test:mechanics` | Formula support, combat-state boundaries and independent sibling/mechanics regressions. |
| `npm run test:action-runtime` | Terminal state, own-turn transport, observations, reconciliation, lifecycle and headless runtime contracts. |
| `npm run test:browser-userscript` | Browser decision kernel, Shadow DOM host, status panel and shadow userscript assembly. |
| `npm run test:training-evaluation` | Model inference, candidate/domain contracts, synthetic root provenance and maintained self-play/WPR evaluation interfaces. |
| `npm run test:historical-data` | Node-side historical event/actor/target/skill crosswalk contract. |
| `npm run test:repository-build-integrity` | Repository consumer audit, release fail-closed guard, CI path routing, test inventory and manifest-refresh contracts. |

`scripts/test-groups.js` is the canonical registry. `scripts/run-test-groups.js` runs each test in its own Node process, prints group and test labels, and stops on the first nonzero result. `test:smoke` is the aggregate contract used by CI. The inventory test verifies that every `.cjs` test under `tests/` is in exactly one group or has a documented, explicit exclusion. `tests/verify-source-integrity-contract.cjs` is intentionally excluded from smoke groups because `npm run verify:source` runs it before verifying the registry.

The historical Parquet Python tests are not part of the generic Node smoke group. They stay attached to dedicated lineage/privacy, match-log analysis, release-packager and sanitized-capture workflows, which install their pinned Python/Parquet tooling and run only the relevant family. A skipped or untriggered specialized workflow is not implied to have passed by `test:smoke`.

## Engine path routing

`engine-validation.yml` always runs the lightweight repository preflight for a pull request to `main`. Its path classifier (`scripts/engine-validation-paths.js`) separately decides whether the modular Engine lane and/or retained R508 lane is needed.

The modular lane includes changes to registered executable/data roots (`src/`, `runtime/`, `research/`, `training/`, `data/`), the browser host (`ui/`), build/registry/checksum inputs (`build/`), Node test inputs (`tests/`), package metadata, the root source checksum inventory, the current Engine manifest, the Engine workflow and build/integrity tooling. In particular, `runtime/`, `research/` and `training/` are first-class maintained roots; changes there cannot bypass the modular build and smoke lane.

The retained cumulative R508 syntax/legacy suite runs for the cumulative R508 artifact and `tests/r508-*`. A cumulative R508 change also triggers modular validation. Documentation-only edits and the separately scoped Python historical-analysis files do not trigger the expensive modular build lane; their relevant repository preflight or dedicated workflow remains applicable. The general Engine validation workflow is pull-request-only: its path routing derives from the exact PR diff, without a manual full-suite override.

## Build and manifest commands

- `npm run verify:source` runs the source-integrity fixture contract, then checks every module in `build/module-registry.json` against its exact byte count and SHA-256 in the checkout.
- `npm run build:verify` verifies the source registry, rebuilds the kernel, browser decision and headless targets into ignored `dist/`, checks `build/SHA256SUMS_DIST.txt`, and syntax-checks all three results. It does not refresh tracked manifests or checksums.
- `npm run build:refresh` is the deliberate update sequence after an intentional registered source/data change: refresh the module registry and `SHA256SUMS_SOURCE.txt`, build all three deterministic targets, update `build/SHA256SUMS_DIST.txt`, then syntax-check the generated outputs. Run the focused tests and `npm run build:verify` after refreshing; review and commit only the intended tracked manifest/checksum changes. Generated `dist/` files remain ignored and are never committed or hand-edited.

The refresh command preserves the registry's historical Engine identity metadata and current module metadata such as `oldId`/`added`; it updates byte counts and SHA-256 from the file contents. New or removed registry membership is explicit, not inferred: pass `--add path` (optionally followed immediately by `--old-id prior/path`) and/or `--remove path` after `--`. Only JavaScript and JSON modules under `data/`, `research/`, `runtime/`, `src/` and `training/` are eligible. The separate `ui/` host is intentionally not added to the Engine module registry.

Example after adding a new Engine module:

```sh
npm run build:refresh -- --add training/pipeline/new_module.js --old-id src/new_module.js
npm run test:repository-build-integrity
npm run build:verify
npm run test:smoke
```

Use `npm run build:refresh` only when intentionally updating source identity/build outputs. CI uses the verification path and never silently blesses changed source hashes.

## Workflow inventory and boundaries

The current tracked `.github/workflows/` inventory contains 13 workflows. The table records their live triggers and permission/artifact boundaries; path filters remain authoritative for the exact files that activate scoped jobs.

| Workflow | Trigger and purpose | Token boundary / artifact behavior |
|---|---|---|
| `engine-validation.yml` | Pull requests to `main` only. Lightweight preflight plus conditional R508 and modular build/smoke/release-guard lanes, selected from the exact PR diff. | `contents: read`; no uploaded artifact. Production release guard remains fail-closed. |
| `repository-consumer-audit.yml` | Pull requests to `main` plus pushes to `main` and `feature/**`. Runs the maintained JSON and Markdown consumer audit against the exact checkout, summarizes counts and conservative review candidates, and retains the full per-path maps as a 30-day artifact. | `contents: read`; no secrets, write permission, publication or source mutation. Static analysis limitations remain explicit. |
| `shadow-userscript-artifact.yml` | Scoped push/PR for browser/Engine/build inputs. Builds the read-only installable shadow userscript and source/provenance manifest, then retains both as a 90-day workflow artifact. | `contents: read`; no secrets, publishing permission or live action transport. Production submission/activation remain disabled. |
| `plan07-stage-d-training.yml` | Scoped push/PR for Stage D runner, candidate bridge, training/runtime inputs, lock/receipt contracts and related tests. PRs and main pushes run source refresh verification plus R550/R273/R369 and explicit not-run lock contracts, then publish a Gate 0 draft-lock artifact. On main pushes, a separate presence check gates the training-root → self-play → fit job on both committed Stage D lock and R489 coverage receipt; that job additionally checks the independent approvals before reading training roots. | `contents: read`, `issues: read`; generated-refresh diagnostics on failure (7 days), Gate 0 draft lock (30 days), and training-run artifact only if its independently gated job executes (90 days). Missing receipts skip the protected job; a skipped job is not a training pass. |
| `plan07-r489-candidate-coverage-draft.yml` | Scoped push/PR for R489 candidate-domain, R550/R509/R250 and independent sibling-audit inputs. Rebuilds and verifies the generated runtime, runs the deterministic six-cell/87-domain blocked-coverage diagnostic, and retains the report for review. | `contents: read`; read-only workflow with a 30-day `draft_blocked` diagnostic artifact only. It never writes the accepted R489 receipt or enables training, qualification, submission or production activation. |
| `phase1-readonly-client-capture.yml` | Scoped push/PR checks for the retired collector's syntax and credential-free offline security contract. | `contents: read`, checkout credentials not persisted; no live/credentialed capture job. |
| `analyze-pinned-match-log.yml` | Scoped push/PR plus manual run for pinned historical match/log summaries and tests. | `actions: read`, `contents: read`; analysis outputs are workflow artifacts, not public raw-row publication. |
| `analyze-pinned-solo-resource-pairs.yml` | PR-only checks for the bounded pinned solo-resource query and its tests. It reuses the existing historical Parquet artifact (no conversion), runs the R188 positive control and exports aggregate JSON/Markdown evidence. | `contents: read`, `actions: read`; the bounded aggregate evidence artifact is retained for 30 days. The workflow does not publish raw rows or change corpus lineage. |
| `verify-historical-pvp-lineage.yml` | Scoped PR lineage/privacy verifier tests and the existing pinned-main raw-Parquet privacy review. | `actions: read`, `contents: read`; compact privacy receipt is an artifact, while raw Parquet remains unpublished. |
| `test-historical-pvp-release-packager.yml` | Scoped push/PR tests for release packaging/downloading. | `contents: read`; installs pinned `pyarrow`; no publishing permission. |
| `review-sanitized-htmldump.yml` | Scoped PR scanner tests or manual review of pinned release assets in ephemeral storage. | `contents: read`; checkout credentials not persisted; no persisted raw dump is introduced. |
| `verify-historical-pvp-public-release.yml` | Manual verification of anonymous access to an already-published release tag. | `contents: read`; verifies downloads/checksums and does not publish. |
| `publish-historical-pvp-dataset.yml` | Manual-only publication using a completed source run, a new release tag and the exact WP-A acceptance token from Issue #148. | `actions: read`, `contents: write`, `issues: read`; intentionally separate privileged publisher. The issue/token gate remains intact. |

The workflows have distinct source scopes, evidence outputs and/or authorization boundaries. General validation is driven by pull requests and path classification; manual-only publisher/public-release verification and explicitly parameterized research reviews remain separate operations. The retired live capture is not recreated. Workflow-specific permission scopes, credential handling, release gates and privacy controls are preserved.
