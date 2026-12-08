# Modular Engine and client-build architecture

This document inventories the existing repository build outputs. The approved product is an installable browser userscript backed by the maintained modular Engine; the headless runtime remains a research/evaluation tool.

## Layout

- `src/core`: historical R508 mechanics/state/effects/resources/scheduler implementation
- `src/actions`: action catalogue and inventory/target/action-envelope providers
- `src/strategy`: feature construction, Strategic Move and isolated model inference
- `runtime/adapters`, `runtime/safety`: modeled game-client adapters and safety controls
- `training/`: training, evaluation, WPR and opponent research
- `qualification/receipts/`: historical/diagnostic qualification artifacts
- `research/`, `data/`: capture/counterfactual diagnostics and rule data
- `ui/`: status panel and CSS
- `scripts/`, `tests/`, `build/`: build, regression and integrity tools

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
