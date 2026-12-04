# VEYRA — Headless Decision Engine

VEYRA is one deterministic-first, headless game decision Engine. **The active requirements are in the locked [Plan 06](PLAN.md).** The repository must not become a collection of parallel Engine versions or historical run reports.

## Start here

- [Operating Plan 06](PLAN.md) — sole active requirements and qualification authority.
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
- Keep production action submission hard-locked until explicit Gate E authorization.

## Engine baseline and repository state

The current local cumulative successor is **R501**, built on the verified R500 parent. R501 adds an Engine-owned offline self-play legal-action provider; it is not a Tier 0 root generator and does not claim complete root coverage.

- R501 Engine bytes: 12,702,876
- R501 Engine SHA-256: `9f1e76bcc4784af01badd038df1710e0d5a7b3f1efd18124dfbf12e21cc8db0b`
- R501 two-file package SHA-256: `356f356c37ac0a6040a573c7a8d2db3ea4bbfbfa12b702d549612c58d5253aef`
- Locked Plan 06 SHA-256: `611a8792b83405660409a12c8535b9a446a4b4f4af9054ba7c81d8038f8c9b96`
- Immediate R500 parent SHA-256: `7fb359c817af4e2d1d55a70ea15afd96f71d577f8f0888fdbecf88a896842da0` (parent identity only; do not keep a second active Engine copy).

The R501 source/package is verified locally but is **not yet committed to GitHub**. This repository therefore remains a governance/source-contract checkout, not a runnable Engine checkout. Issue #1 tracks the exact source import.

R501 fast and slow suites pass locally, including 6/6 offline-provider regressions in each run. The provider currently admits zero Tier 0 roots. The pinned source-intake record reports zero raw HAR/JSON captures, zero validated identity snapshots, zero cursor-linked matches and zero admitted Tier 0 roots. No final WPR/Strategic Move qualification, Gate Q, Gate P, Gate D or Gate E pass is claimed. Live action submission remains disabled.

## Provenance

The original LOCKED-05 source is represented by its exact SHA-256 in [the provenance note](docs/archive/LOCKED05_PROVENANCE.md). Plan 06 is the only active plan. Do not add old plans, run-numbered status diaries or copied Engine snapshots to the repository unless an exact current test or audit requires that artifact.
