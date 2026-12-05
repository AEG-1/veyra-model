# VEYRA — Headless Decision Engine

VEYRA is one deterministic-first headless game decision Engine. **The locked [Operating Plan 06](PLAN.md) is the sole requirements and qualification authority.**

## Start here

- [Operating Plan 06](PLAN.md)
- [Engine architecture and source contract](docs/ENGINE_AND_SOURCE_CONTRACT.md)
- [Modular build architecture](docs/MODULAR_BUILD_ARCHITECTURE.md)
- [Evidence and qualification](docs/EVIDENCE_AND_QUALIFICATION.md)
- [Current work status](work/STATUS.md)
- [Current Engine and modular build manifest](work/CURRENT_ENGINE.json)

## Current cumulative candidate

The latest locally verified cumulative source is **R508**: 12,785,202 bytes, SHA-256 `23560fa07ae659bebecc97913ea730bdb33fae6ba6456aa7d46dad7969d1ec79`. Original R508 tests pass 107/107 fast and 76/76 slow.

The same source is now organized into modules, with training and full qualification receipts outside the browser decision output. The generated browser decision kernel is **907,353 bytes uncompressed** (197,589 bytes gzip), 41 modules, browser-compatible and free of Node built-ins. It contains selected native action/target providers plus the frozen R455 research policy. It is not yet a complete player userscript: the page/host adapter, verified browser request transport and full UI integration remain outstanding.

**Repository state:** R508 monolith and modular source files are not yet imported into this GitHub checkout. The local packages and exact hashes are recorded in `work/CURRENT_ENGINE.json`. Issue #1 tracks source import.

## Repository invariants

- One cumulative Engine; no competing active Engines.
- Canonical rules, native state, reducers, providers and schedulers define mechanics and legal actions.
- Complete action domains derive from complete decision-time state. Unknown stays distinct from zero, false, null and empty.
- Tier 0, Tier 1 and Tier 2 remain separate.
- Strategic Move selects actions; WPR predicts outcomes.
- Training/qualification receipts and UI source remain separate from the decision bundle.
- Production submission and activation stay hard-locked until explicit Plan 06 authorization.

The `work/` directory remains intentionally small: one status page and one machine manifest.
