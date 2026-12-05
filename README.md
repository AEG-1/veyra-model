# VEYRA — Headless Decision Engine

VEYRA is one deterministic-first, headless game decision Engine. **The locked [Operating Plan 06](PLAN.md) is the sole requirements and qualification authority.**

## Start here

- [Operating Plan 06](PLAN.md) — locked execution order, acceptance criteria and thresholds.
- [Engine architecture and source contract](docs/ENGINE_AND_SOURCE_CONTRACT.md) — logical boundaries, recorded game API semantics and evidence provenance.
- [Evidence and qualification](docs/EVIDENCE_AND_QUALIFICATION.md) — evidence tiers, gate interpretation and release locks.
- [Current work status](work/STATUS.md) — latest verified checkpoint and next Phase 1 work.
- [Current Engine manifest](work/CURRENT_ENGINE.json) — exact R507, Plan, package and local test identities.

## Current cumulative candidate

The latest locally verified cumulative candidate is **R507**.

- Engine size: 12,775,030 bytes
- Engine SHA-256: `8b748c8998ed5bd88cb38b701c7e365855d1e991fdfd32dc158c6844b5f8f759`
- Locked Plan 06 SHA-256: `611a8792b83405660409a12c8535b9a446a4b4f4af9054ba7c81d8038f8c9b96`
- Local suites: fast 99/99; slow 68/68.

**Important:** R507's Engine source is not yet imported into this GitHub repository. The repository is not yet a runnable Engine checkout. Issue #1 tracks the exact source import and checkout replay; the current manifest labels this state explicitly.

## Product invariants

- One cumulative Engine; no competing active Engines or copied historical snapshots.
- Canonical rules, native state, reducers, providers and schedulers define mechanics and legal actions.
- Complete legal-action domains derive from complete decision-time state; unresolved siblings stay quarantined.
- Tier 0, Tier 1 and Tier 2 evidence remain separate. Unknown is not zero, false, null or an empty collection.
- Strategic Move selects actions; WPR predicts outcomes.
- Production action submission remains hard-locked until explicit Gate E authorization.

## Repository hygiene

Keep historical run reports, intermediate Engine snapshots, large generated matrices and reproducibility archives outside this repository. The `work/` folder is intentionally small: one current status page and one machine-readable current Engine manifest. Update those in place rather than adding run-numbered diaries.
