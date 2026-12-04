# VEYRA — Headless Decision Engine

VEYRA is one deterministic-first, headless game decision Engine. **The active working requirements are in [Plan 06](PLAN.md).** The repository must not become a collection of parallel Engine versions or historical run reports.

## Start here

- [Operating Plan 06](PLAN.md) — single active requirements and qualification authority.
- [Architecture](docs/ARCHITECTURE.md) — logical responsibilities inside the one cumulative Engine.
- [Game API and UI source contract](docs/GAME_SOURCE_AND_UI_CONTRACT.md) — source-backed browser/API semantics required for correct action derivation.
- [Evidence and qualification](docs/EVIDENCE_AND_QUALIFICATION.md) — evidence-tier and gate interpretation; exact numeric thresholds remain in Plan 06.
- [Repository import checklist](docs/REPOSITORY_IMPORT.md) — the one required baseline import.

## Product invariants

- One cumulative Engine; no competing production Engines.
- Canonical rules, native state, reducers, providers and schedulers determine mechanics and legal actions.
- Enumerate the complete legal-action domain from complete decision-time state. UI visibility is not a substitute for canonical legality.
- Keep Tier 0, Tier 1 and Tier 2 evidence separate. Unknown is not zero, false, null or an empty collection.
- Strategic Move selects actions; WPR predicts outcomes. They are separate systems.
- Keep production action submission hard-locked until the explicit Gate E authorization.

## Repository state

This repository is currently a governance and source-contract foundation, **not yet a runnable Engine checkout**. The exact R500 cumulative Engine is the pinned import target but is not committed here yet.

- R500 Engine SHA-256: `7fb359c817af4e2d1d55a70ea15afd96f71d577f8f0888fdbecf88a896842da0`
- R500 package ZIP SHA-256: `04ee0b199113d0d1dd80e3634f6c6eafc8c71b748ffdd678d8feeebf50aceeb2`
- Frozen R461 parent SHA-256: `b9f44aece81240d35e2c02379a3d0fd9cf149ab444e10c26390b7e7e2cd7f04a` (audit/replay fixture only; not an alternate active Engine).

The current source-intake record reports zero raw HAR/JSON captures, zero validated identity snapshots, zero cursor-linked matches and zero admitted Tier 0 roots. No final WPR/Strategic Move qualification, Gate Q, Gate P, Gate D or Gate E pass is claimed. Live action submission remains disabled.

## Provenance

The original LOCKED-05 source is represented by its exact SHA-256 in [the provenance note](docs/archive/LOCKED05_PROVENANCE.md). Plan 06 is the only active plan. Do not add old plans, run-numbered status diaries or copied Engine snapshots to the repository unless an exact current test or audit requires that artifact.
