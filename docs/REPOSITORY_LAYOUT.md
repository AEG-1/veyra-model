# Repository layout and naming convention

This is the target taxonomy for new work and future consolidation. It describes responsibilities; it does not authorize mass renames. The current tracked paths remain stable until static and dynamic consumers have been considered together.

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

## Naming rules for future work

- Place canonical combat behavior in the existing domain owner (`src/core` or `src/actions`); put browser/game-client adaptation in `runtime/adapters`; keep research and model-training code under `research` and `training`.
- Prefer descriptive domain/capability names. Keep an R-number suffix only where it carries real experiment, evidence or compatibility provenance; a suffix alone never means obsolete.
- Preserve module-registry IDs and the three documented builder entrypoints unless a complete consumer migration is part of the same change.
- Name tests by behavior/domain and, where needed, the source contract they protect. Keep distinct action tests separate when their state fixtures or failure attribution differ; use `scripts/test-groups.js` for suite organization.
- Group new evidence under `docs/evidence/<topic>/` when it is a durable evidence artifact with a coherent topic. Do not bulk-move historical crosswalks until every Markdown, code, workflow, package and external path consumer has been checked.
- Keep generated manifests/checksums in `build/`; regenerate them through the maintained scripts. Do not hand-edit generated bundles or source digests.
- Keep operational status in `work/STATUS.md`, the product authority in `PLAN.md`, the contribution/recovery contract in `AGENTS.md`, and technical task state in its canonical GitHub issue. Do not create another plan or dispatch queue.

## Safe consolidation procedure

Before a rename, move or deletion, refresh `npm run audit:structure -- --json`, inspect the module registry and all direct/inbound static references, classify any shell/dynamic/external use as unknown until checked, update references and source manifests in the same PR, and run the exact build/test groups that consume the path. A path with no detected static reference is a review candidate, not a deletion decision.
