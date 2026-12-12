# Repository layout and naming convention

This taxonomy defines where active responsibilities belong and how new code is named. Existing paths and compatibility identifiers remain until a complete, tested migration is ready; this is not permission for a regex-based rename.

## Current source and product areas

| Area | Responsibility | Authority boundary |
|---|---|---|
| `src/core/` | Canonical combat rules, state transitions, effects, scheduler and Engine primitives | Maintained Engine behavior |
| `src/actions/` | Native action catalog, target/availability/envelope providers and shared action adapters | Maintained action-domain behavior; current viewer only where explicitly bound |
| `src/strategy/` | Strategy selection, observation projection, value features and counterfactual simulation | Engine decision/analysis contracts; not server legality proof |
| `src/entry/`, `src/runtime/` | Product decision entrypoints and policy/runtime composition | Runtime entrypoints and composition |
| `runtime/adapters/`, `runtime/safety/` | Game-client identity/state/observation/transport and runtime safety controls | Host boundary; never infer authorization from state similarity |
| `ui/src/` | Browser panel and Shadow DOM styling | Product interface only; not action authority |
| `data/` | Skill book, riders, readiness/rule tables and pinned seed manifests | Explicit rule/data inputs with provenance |
| `research/` | Bounded capture and counterfactual research adapters | Research scope; limitations stay explicit |
| `training/` | Simulator roots, self-play, opponent baselines, WPR and evaluation | Training/evaluation only; not browser runtime by implication |
| `scripts/` | Build/verification, audit, corpus and bounded operational workflow tools | Repository tooling; use package/workflow consumers |
| `tests/` | Mechanics, action, browser, privacy, provenance, training and repository contracts | Verification only; fixtures remain traceable to their owning test |
| `docs/` | Product/architecture contracts, evidence analysis, crosswalks and operator guidance | Documentation/evidence, not executable source |
| `history/` | Superseded plans and historical engine-state provenance | Historical-only; preserve |
| `qualification/` | Qualification and production-release gate records | Gate state, not permission to activate |
| `build/` | Registry, source/build receipts, checksums and validation evidence | Derived/configuration artifacts; regenerate rather than hand-edit |
| `work/` | Current Engine manifest and milestone status snapshot | Operational state; not a plan or dispatch queue |
| `.github/` | CI workflows and collaboration templates | Repository automation |

## Naming rules for active code

- Put canonical combat behavior in `src/core/` or `src/actions/`; browser/game-client adaptation belongs in `runtime/adapters/`; research and training code stays under `research/` and `training/`.
- Name active source files and exported functions for domain, responsibility and behavior. Do not add R-number/research-number prefixes or suffixes, issue/PR numbers, contributor names or dates to new production filenames, exported functions, classes or ordinary variables.
- Keep experimental and source provenance in evidence IDs, schema/version metadata, immutable receipts and task history. A meaningful versioned wire/schema identifier or compatibility API may retain its version until consumers can be migrated safely; do not encode every implementation step in ordinary code names.
- Prefer the repository's established snake_case module filenames and clear verb/noun function names. Keep one canonical implementation for each behavior; avoid parallel aliases/providers that merely wrap the same rule.
- Preserve the three builder entrypoints and module-registry identities until their consumers can be migrated together. A source rename must update imports, tests, package/workflow references and generated build manifests in one coherent PR.
- Name tests by behavior/domain. Include a source or evidence identifier only where it materially distinguishes the contract being tested; do not clone tests to reflect a renamed implementation.
- Group new durable evidence under `docs/evidence/<topic>/`. Keep historical crosswalks and dated receipts where they are until all Markdown, code, workflow, package and external consumers have been checked.
- Keep generated manifests/checksums in `build/`; regenerate them through maintained scripts. Never hand-edit generated bundles or source digests.
- Keep product authority in `PLAN.md`, contributor operating instructions in `AGENTS.md`, operational status in `work/STATUS.md`, and task state in its canonical GitHub issue/PR. There is no separate README or CONTRIBUTING guide. Do not create another plan or dispatch queue.

## Safe consolidation procedure

Before a rename, move or deletion, run `npm run audit:structure:json`, inspect the module registry and all direct/static references, review dynamic imports, shell invocations and external path use, update references and source manifests in the same PR, and run the exact build/test groups that consume the path. A path with no detected static reference is a review candidate, not a deletion decision. Migrate one coherent domain at a time; never infer that a version suffix is dead code.
