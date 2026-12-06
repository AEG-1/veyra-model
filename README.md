# VEYRA — Headless Decision Engine

VEYRA is one deterministic-first headless game decision Engine. **The locked [Operating Plan 06](PLAN.md) is the sole requirements and qualification authority.**

## Execution priority

**Current design focus: Plan 06 Sections 4–5 — Product Architecture and Gate Map.** Use [current work status](work/STATUS.md) for the active design deliverable. Tier 0 evidence generation/admission, Tier 1 synthetic-assumption sensitivity research and Tier 2 alternative-mechanics research are each marked **[SKIPPED — DEFERRED RESEARCH]** for this work cycle. The tier definitions and all qualification requirements remain unchanged; no Tier 0-dependent gate can qualify without the required evidence. Gate B Stage 1 and Stage 2 remain defined and are not independently marked skipped.

Section 6 Phases 1 and 2 remain defined and unchanged. When execution resumes, Phase 1 remains offline and canonical/rule-derived: use fixed rules, complete known decision-time state, native reducers and schedulers. Do not wait for live captures or open the pinned dataset. The detailed live API/HAR source contract remains deferred to Gate D after Gate P.

## Start here

- [Operating Plan 06](PLAN.md)
- [Product architecture and gate map](docs/PRODUCT_ARCHITECTURE_AND_GATE_MAP.md)
- [Engine architecture and source contract](docs/ENGINE_AND_SOURCE_CONTRACT.md)
- [Modular build architecture](docs/MODULAR_BUILD_ARCHITECTURE.md)
- [Evidence and qualification](docs/EVIDENCE_AND_QUALIFICATION.md)
- [Current work status](work/STATUS.md)
- [Current Engine manifest](work/CURRENT_ENGINE.json)

## Current candidate

R508 is the latest locally verified cumulative Engine: 12,785,202 bytes, SHA-256 `23560fa07ae659bebecc97913ea730bdb33fae6ba6456aa7d46dad7969d1ec79`. Its original fast and slow suites passed 107/107 and 76/76 locally.

The maintained source is organized as 74 checksum-pinned modules across `src/`, `runtime/`, `training/`, `research/`, `data/` and `ui/`. The compact R455 model is separated from training code; full R455/R457 audit receipts and generated build outputs stay outside the source tree. The browser decision kernel is a 907,353-byte library, **not** a finished userscript.

The modular source is merged into canonical repository paths. GitHub Actions independently passed all 74 source hashes, all three deterministic build targets, output hash checks and the modular smoke/equivalence suite on `main`. The original 12.8 MB monolith is not committed as a competing Engine snapshot; its original 107/107 fast and 76/76 slow suites remain locally recorded and were not replayed in GitHub Actions. This is a reproducible modular build, not a complete userscript or production release.

## Permanent boundaries

- One cumulative Engine; canonical rules/state/reducers/providers/schedulers determine mechanics.
- Complete action domains derive from complete decision-time state. Unknown is never silently replaced by zero, false, null or empty.
- Tier 0, Tier 1 and Tier 2 evidence remain separate.
- Strategic Move selects actions; WPR predicts outcomes.
- Research modules remain only while required by a registered dependency, test or active engineering issue; see [contribution and artifact-lifecycle rules](CONTRIBUTING.md).
- Production submission and activation remain hard-locked until explicit Plan 06 authorization.

The `work/` directory stays intentionally small: one status page and one machine-readable current Engine manifest.
