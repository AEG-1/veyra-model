# CI, test groups and reproducible builds

This page explains which validation runs automatically and what each run proves. It does not create a release, qualify a candidate, grant training authorization or enable live action submission; those decisions remain in [Operating Plan 07](../PLAN.md).

## Node test groups

Run all six groups with `npm run test:smoke`, or run one domain independently:

| Command | Scope |
|---|---|
| `npm run test:mechanics` | Combat formulas, state transitions and mechanics regressions. |
| `npm run test:action-runtime` | Own-turn transport, state observation, reconciliation, lifecycle and headless runtime contracts. |
| `npm run test:browser-userscript` | Browser decision kernel, Shadow host, interface and userscript assembly. |
| `npm run test:training-evaluation` | Model inference, candidate contracts, simulator roots, self-play and WPR evaluation. |
| `npm run test:historical-data` | Node-side historical event/actor/target/skill crosswalk contracts. |
| `npm run test:repository-build-integrity` | Consumer inventory, release fail-closed guard, path routing, test inventory and manifest-refresh contracts. |

`scripts/test-groups.js` is the canonical test inventory. `scripts/run-test-groups.js` executes each test in a separate Node process and stops on the first failure. The inventory contract ensures every `.cjs` test is in one group or has a documented exclusion. The source-integrity fixture contract runs before registry verification and is intentionally outside the smoke groups.

Historical Parquet Python suites stay in their dedicated lineage/privacy, match-log analysis and release-package workflows. Those workflows install their pinned tooling and exercise the actual relevant source family. A skipped or untriggered workflow is not implied to have passed because `test:smoke` passed.

## Engine validation

`engine-validation.yml` runs repository preflight for pull requests to `main`. Its path classifier decides whether the modular Engine lane and/or archived reference-Engine lane is required.

The modular lane covers registered source/data roots (`src/`, `runtime/`, `research/`, `training/`, `data/`), browser host (`ui/`), registry/build/checksum inputs, Node tests, package metadata, source checksums, the current Engine manifest, workflow and build tooling. Changes in any maintained source root cannot bypass the modular build and smoke suite.

The archived reference suite runs only when the archived reference artifact or its retained tests change. It is a compatibility regression, not the product Engine or forward development path. Documentation-only changes and separately scoped Python analysis files do not require a full modular build; their relevant preflight or specialist workflow still applies.

There is no manual full-validation dispatch. Pull-request path routing is the repeatable validation entry point; if a workflow skips a lane, that lane is recorded as skipped rather than described as passed.

## Build and manifest commands

- `npm run verify:source` runs the source-integrity fixture contract, then checks each registered module's byte count and SHA-256 against the checkout.
- `npm run build:verify` verifies the registry, rebuilds the mechanics kernel, browser decision kernel and headless runtime into ignored `dist/`, checks `build/SHA256SUMS_DIST.txt`, and syntax-checks all three outputs. It does not refresh tracked manifests.
- `npm run build:refresh` is the deliberate update sequence after a registered source/data change. It refreshes `build/module-registry.json` and `SHA256SUMS_SOURCE.txt`, rebuilds the three deterministic targets, updates `build/SHA256SUMS_DIST.txt`, and syntax-checks the outputs. Review and commit the intended generated changes with the source edit. Generated `dist/` files remain ignored and are never committed or hand-edited.

The registry refresh accepts explicit `--add path` (optionally followed by `--old-id prior/path`) and `--remove path` arguments. It only registers JavaScript and JSON modules under `data/`, `research/`, `runtime/`, `src/` and `training/`; the browser host under `ui/` has its own build contract.

Example:

```sh
npm run build:refresh -- --add training/pipeline/new_module.js --old-id src/new_module.js
npm run test:repository-build-integrity
npm run build:verify
npm run test:smoke
```

CI verifies generated artifacts; it does not silently bless changed source hashes.

## Workflow inventory and boundaries

The tracked `.github/workflows/` directory has 13 workflows. Most are pull-request or main-push automation; their path filters determine the relevant scope.

| Workflow | Automatic trigger and purpose | Permission / artifact boundary |
|---|---|---|
| `engine-validation.yml` | Pull requests to `main`; preflight plus path-scoped archived-reference and modular Engine checks. | `contents: read`; build validation only. |
| `repository-consumer-audit.yml` | Pull requests and protected-main pushes; builds the static file/consumer inventory. | `contents: read`; retains the audit map, no source mutation. |
| `shadow-userscript-artifact.yml` | Relevant source/build pushes and pull requests; builds the read-only installable shadow userscript and provenance manifest. | `contents: read`; no live action transport or publication. |
| `plan07-stage-d-training.yml` | Scoped source pushes and pull requests; validates source refresh and Stage-D lock/evaluation contracts. Main-only training-root work requires its separate upstream gates. | Read-only repository/issue permissions; missing receipts skip protected training. |
| `plan07-r489-candidate-coverage-draft.yml` | Relevant action/runtime/data changes; creates a blocked diagnostic coverage draft. | `contents: read`; never writes an accepted receipt or enables training or production. |
| `phase1-readonly-client-capture.yml` | Relevant pushes and pull requests; tests the retired collector's credential-free security contract. | `contents: read`; no live or credentialed capture. |
| `analyze-pinned-match-log.yml` | Relevant protected-main pushes and pull requests; analyzes pinned match/log evidence and tests. | `actions: read`, `contents: read`; aggregate-only internal analysis. |
| `analyze-pinned-solo-resource-pairs.yml` | Pull requests for the bounded solo resource/action-pair analysis; reuses the existing Parquet artifact. | Read-only artifact access; aggregate JSON/Markdown only. |
| `verify-historical-pvp-lineage.yml` | Main pushes run the pinned full-data lineage/privacy review; pull requests run synthetic verifier contracts. | PR jobs have `contents: read`; only the protected-main full-data job has `actions: read`. Receipts are sanitized; raw data stays unpublished. |
| `test-historical-pvp-release-packager.yml` | Relevant push/PR changes to the package builder, downloader and tests. | `contents: read`; pinned Parquet test tooling, no publication. |
| `test-sanitized-release-review.yml` | Pull requests changing the sanitizer or its tests; exercises redaction and structural contracts only. | `contents: read`; no raw release download or upload. |
| `verify-source-archive.yml` | Same-repository pull requests changing the source verifier; anonymously fetches the source bytes and retains a metadata-only receipt. | `contents: read`; API token is metadata-only, asset bytes are fetched anonymously. |
| `publish-historical-pvp-dataset.yml` | **Manual, explicit publication only** after the exact WP-A acceptance token, source run, package and final revalidation gates succeed. | Privileged `actions: read`, `contents: write`, `issues: read`; intentionally isolated irreversible release operation. |

Manual dispatch is not a progress or verification mechanism. The publisher is the single exception because it is an explicit, irreversible release action requiring the exact acceptance receipt and owner authorization. Never dispatch it to test CI, generate a status report or bypass a missing acceptance condition.
