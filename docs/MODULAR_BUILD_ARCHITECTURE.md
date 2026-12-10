# Modular Engine and client-build architecture\n\nSee [Repository layout and naming convention](REPOSITORY_LAYOUT.md) for the broader source/docs/data/test taxonomy and the current consumer-audit procedure.

This document inventories the existing repository build outputs. The approved product is an installable browser userscript backed by the maintained modular Engine; the headless runtime remains a research/evaluation tool.

## Layout

- `src/core`: canonical maintained Engine mechanics/state/effects/resources/scheduler implementation
- `src/actions`: action catalogue and inventory/target/action-envelope providers
- `src/strategy`: feature construction, Strategic Move and isolated model inference
- `runtime/adapters`, `runtime/safety`: modeled game-client adapters and safety controls
- `training/`: training-only simulator roots, self-play, evaluation, WPR and opponent policies
- `qualification/receipts/`: historical/diagnostic qualification artifacts
- `research/`, `data/`: capture/counterfactual diagnostics and rule data
- `ui/`: isolated status panel with styles injected into its Shadow DOM
- `scripts/`, `tests/`, `build/`: repository tooling, regression contracts, module registry and derived build evidence

## Current outputs (last recorded local manifest)

| Target | Size | Format | Purpose |
|---|---:|---|---|
| Mechanics kernel | 345,887 bytes | Node CommonJS | Reusable R508 mechanics subset |
| Browser decision kernel | 907,353 bytes | Browser IIFE | Decision library; not by itself a complete userscript/host runtime |
| Headless runtime | 1,668,321 bytes | Node CommonJS | Research/headless integration and offline tooling |

Sizes are tied to the recorded build manifest and can change when the source changes. Rebuild generated outputs rather than editing them manually.

## Important distinctions

- R508 is a historical cumulative Engine/model baseline, not verified current game rules.
- The supplied client has role-aware autoplay control and AI-defense/timeout-cycle handling per owner confirmation; this existing capability should be baselined, not reimplemented by default.
- A same-response player-side state describes that current controlled actor. It cannot reveal hidden participant inventories to a spectator or to another actor.
- Browser decision library, headless research runtime and the complete user-facing client are different artifacts. The approved product is the installable browser userscript; headless remains a development/evaluation tool.
- Research/evaluation code and deployable decision code should remain separable where it improves safety and maintainability.
- Build outputs in `dist/` are generated and must never be edited by hand.

## Validation boundary

A passing source-integrity/build/smoke workflow proves the registered modules and tested contracts on that exact commit. It does not prove current server behavior, complete legal-action coverage, model quality, production readiness or authorization to submit live actions.

No Plan 07 evaluation thresholds or model qualification claims have been approved. Production submission remains hard-locked.

## Reproducible repository consumer audit

Run npm run audit:structure to print a complete tracked-file inventory and consumer graph. Every tracked path is listed and classified, including workflow definitions, build manifests/configuration, documentation and operational snapshots. The report derives the three bundle roots from scripts/build-headless-runtime.js, follows only static __require dependencies (the builder's actual bundling rule), and separately records imports, package-script/workflow references and path mentions. It also verifies every registered module's tracked presence (including a separate untracked-path count) and exact byte/hash identity. JSON output uses a repository-relative root so the report does not expose or vary with the runner's absolute workspace path.

The report distinguishes included modules, registered-but-not-in-current-build modules, operational scripts, tests, explicit archive/receipt paths, and conservative candidate-review paths. Candidate status is not a deletion recommendation: dynamic imports, reflection, external invocations and undocumented operational use may not be visible to static scanning. Version suffixes and low inbound counts are not archival proof. No repository file is removed or modified by the audit.

The same audit runs at the end of npm run test:smoke through tests/repository-structure-audit.cjs. Candidate-orphan labels remain limited to selected source/test/script paths with no detected static consumer; all other tracked files receive explicit entrypoint, configuration, documentation, archive or support classifications.
