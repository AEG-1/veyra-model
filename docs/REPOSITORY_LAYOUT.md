# Repository structure

This document describes where implementation belongs and how to change paths safely. Product behaviour, evidence classification, security and acceptance are governed by [`PLAN.md`](../PLAN.md). Contributor procedure is in [`AGENTS.md`](../AGENTS.md). Current priorities live only in [issue #492](https://github.com/AEG-1/veyra-model/issues/492).

## Domain map

| Path | Responsibility |
|---|---|
| `src/core/` | Canonical combat rules, transitions, effects, scheduling and decision primitives. |
| `src/actions/` | Action catalogue, availability, target selection and action-envelope construction. |
| `src/strategy/` | Strategy selection, observation projection, value features and counterfactual simulation. |
| `src/entry/`, `src/runtime/` | Product entry points and composition of the maintained decision Engine. |
| `runtime/adapters/` | Browser/game-client state, identity, observation and request adapters. |
| `runtime/safety/` | Kill switch, rollback and runtime safety controls. |
| `ui/src/` | Browser panel, host integration and presentation. This layer is not action authority. |
| `research/` | Bounded source capture and offline hypothesis/counterfactual tools. |
| `training/` | Simulator roots, self-play, opponent baselines, WPR and evaluation. Training is not browser runtime. |
| `data/` | Skill catalogue, rules, readiness data and provenance-bearing input manifests. |
| `scripts/` | Build, generation, validation, repository audit and pinned-corpus analysis commands. |
| `tests/` | Executable behaviour, boundary, provenance, browser, privacy and training contracts. |
| `docs/` | Technical references and durable evidence reports that add information not held in the Plan or code. |
| `build/` | Generated module registry, checksums and build/validation receipts. Regenerate these; do not edit by hand. |
| `work/` | Machine-readable current Engine/build manifest and compatibility pointers only. Not a status queue. |
| `qualification/` | Qualification and release-gate records. A record does not authorize activation by itself. |
| `history/` | Superseded plans and immutable historical provenance. Preserve for audit. |
| `.github/` | CI workflows, security policy and issue/PR templates. |
| Repository root | The locked Plan, this contributor guide, package/tool configuration and source checksum manifest. |

## Naming

Use semantic names that describe responsibility rather than the sequence in which the work was discovered.

- JavaScript modules: descriptive `snake_case.js`; exported functions and variables: descriptive `camelCase`.
- Python modules/functions: descriptive `snake_case.py` / `snake_case`.
- Workflows and technical documents: descriptive `kebab-case.yml` / `kebab-case.md`.
- Tests: name the behaviour or invariant, not the work package that happened to introduce it.
- Do not encode R-number, research-number, ticket number, plan stage or author identity in a file path or public function name.
- Preserve provenance identifiers in structured metadata, schema names, artifact manifests, commit history and evidence citations. Do not remove a versioned compatibility identity merely to make a name shorter.

## Safe path migration

A path is not standalone when it participates in the build. Before renaming:

1. Inspect direct imports, builder entry points, dynamic path construction, test-group lists, workflow path filters, package scripts, docs links, external artifact consumers and generated registries.
2. Move the source and update all consumers in the same commit. Avoid compatibility aliases unless an actual external consumer requires one.
3. Refresh `build/module-registry.json`, `SHA256SUMS_SOURCE.txt`, generated bundles and distribution checksums only through the maintained scripts (currently `npm run build:refresh` and `npm run build:verify`).
4. Run the affected behaviour groups, full Engine smoke/equivalence suite when shared modules move, browser userscript build/tests when browser paths move, and the repository consumer audit.
5. Inspect the final diff for stale old paths and confirm that the generated artifacts exactly match the refreshed source.

No file is renamed or deleted solely because a text search finds no reference. Dynamic consumers and external provenance must be classified before removal.
