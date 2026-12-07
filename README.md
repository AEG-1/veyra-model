# VEYRA — decision engine and game-client tooling

VEYRA is now rebaselined around the real controlled-player workflow, current game observability and verifiable decision outcomes.

## Current plan state

- [PLAN.md](PLAN.md) is **Operating Plan 07 — the owner-directed active successor baseline**. Plan 06 remains preserved verbatim as history.
- [Operating Plan 06](history/PLAN_06_LOCKED.md) is preserved verbatim as historical plan/receipt context. Its old gates, tiers and thresholds are not silently carried forward as the new roadmap.
- [Current work status](work/STATUS.md) is the shared queue and contributor handoff.
- [Product reality and observability map](docs/PRODUCT_REALITY_AND_OBSERVABILITY.md) explains what each current data source can and cannot establish.

## Product goals

Build exceptionally strong decisions for the actor Veyra is authorized to control; use only state and inventory legitimately available to that actor; verify action acceptance through the game's response and correlated state; model supported mechanics and edge cases honestly; and keep the system reproducible, maintainable and safe.

The initial deployment surface, supported modes and degree of autonomy are being confirmed before the architecture is frozen. Do not assume every historical Plan 06 population or qualification requirement is still a product requirement.

## Existing technical baseline

R508 is the current historical cumulative Engine baseline: 12,785,202 bytes, SHA-256 `23560fa07ae659bebecc97913ea730bdb33fae6ba6456aa7d46dad7969d1ec79`. Its original fast/slow suites were recorded locally as 107/107 and 76/76; those exact legacy suites have not been replayed from GitHub.

The maintained modular tree has 74 registered modules across mechanics, actions, strategy, runtime adapters/safety, training, data and UI. The browser decision kernel is a decision library, not by itself a complete userscript or proof of a fully integrated live workflow. Keep the deployed client and the modular research/headless artifacts distinct until the product-surface audit settles the composition.

Owner-confirmed client capabilities to preserve and baseline include role-authorized autoplay control (attacking-side team leader may set it; a spectator may not) and AI-defense/timeout-cycle detection/handling. Autoplay is an optional match/team setting, not a prerequisite for the core decision loop.

## Current hard boundaries

- Historical game logs are observational development evidence, not current canonical rules.
- Spectator rows do not expose participant private skill inventories. A player-side `me.skills` field applies only to that authenticated current actor.
- Never infer teammate/opponent private inventory or full legality from a spectator view, skill frequency, visible buttons or a reconstructed catalogue.
- Keep absent, null, empty, zero, false, malformed, stale and not-emitted distinct.
- Preserve source hashes, version, perspective and lineage for every dataset and evaluation.
- Production action submission and activation remain disabled until separately authorized by the owner.
- `main` branch protection is currently disabled; see [Issue #3](https://github.com/AEG-1/veyra-model/issues/3). Do not assume review/check enforcement until it is enabled and verified.

## Historical corpus availability

The ~502 MB original ZIP is not stored in Git history and is not yet available from a durable shared team URL. Current source-file status and required handoff are tracked in [Issue #148](https://github.com/AEG-1/veyra-model/issues/148). The file is locally retained pending upload; do not assume the manifest alone gives collaborators access.

## Active work

- [Issue #152 — current client observability audit](https://github.com/AEG-1/veyra-model/issues/152)
- [Issue #153 — match identity and cost unknownness](https://github.com/AEG-1/veyra-model/issues/153)
- [Issue #148 — read-only historical corpus preparation](https://github.com/AEG-1/veyra-model/issues/148)

## Start here

- [Successor Plan 07 draft](PLAN.md)
- [Plan 06 historical archive](history/PLAN_06_LOCKED.md)
- [Product reality and observability](docs/PRODUCT_REALITY_AND_OBSERVABILITY.md)
- [Current work status](work/STATUS.md)
- [Current Engine manifest](work/CURRENT_ENGINE.json)
- [Contributor rules](CONTRIBUTING.md)
- [Evidence interpretation](docs/EVIDENCE_AND_QUALIFICATION.md)
- [Modeled client/API contract](docs/ENGINE_AND_SOURCE_CONTRACT.md)
- [Modular build architecture](docs/MODULAR_BUILD_ARCHITECTURE.md)
