# Documentation and evidence index

This directory is a reference archive, **not** a worker-start checklist. Start in [AGENTS.md](../AGENTS.md) and [issue #492](https://github.com/AEG-1/veyra-model/issues/492); open only the one reference that answers a concrete task question. The product and release authority remains [PLAN.md](../PLAN.md).

## Canonical contracts

- [Engine and source contract](ENGINE_AND_SOURCE_CONTRACT.md) — maintained runtime layers, current state projection, actor/turn boundaries and known contract limits.
- [Evidence and qualification](EVIDENCE_AND_QUALIFICATION.md) — evidence classes, promotion requirements and release/qualification boundaries.
- [Product reality and observability](PRODUCT_REALITY_AND_OBSERVABILITY.md) — what the current client and repository can actually observe.
- [Shadow userscript installation](SHADOW_USERSCRIPT_INSTALL.md) — build artifact, read-only install, update and rollback.

## Current-client evidence

- [Approved sanitized DevTools receipt](evidence/current-client/manual-devtools-2026-12-08.json) — source identity, owner approval and bounded page/state observations.
- [R489 evidence-to-contract gap map](evidence/current-client/r489-evidence-to-contract-gap-map-2026-12-11.md) — remaining evidence gaps and their contract impact.

## Mechanics and source crosswalks

- [Mechanics-to-Engine gap map](PLAN07_MECHANICS_TO_ENGINE_GAP_MAP.md) — implementation and evidence coverage overview.
- [Effect state](PLAN07_EFFECT_STATE_CROSSWALK.md) and [effect/proc duration](PLAN07_EFFECT_PROC_DURATION_CROSSWALK.md) — effect identity, ownership and lifecycle evidence.
- [Skill descriptors](PLAN07_SKILL_DESCRIPTOR_CROSSWALK.md), [target/result](PLAN07_TARGET_RESULT_CROSSWALK.md) and [autoplay controls](PLAN07_AUTOPLAY_CONTROL_CROSSWALK.md) — source-to-contract details.
- Formula-specific support files use the `PLAN07_FORMULA_*` prefix. Raw source-shape/cursor/turn files use `PLAN07_RAW_*`, `PLAN07_TURN_*` and `PLAN07_TURNS_*`.
- [R246 log observation contract](PLAN07_R246_LOG_OBSERVATION_CONTRACT.md) — current implementation-facing log/cursor contract.

## Corpus and training references

- [Single-match baseline mechanics census](PLAN07_SINGLE_MATCH_BASELINE_MECHANICS_CENSUS.md) and [historical formula path inventory](HISTORICAL_FORMULA_PATH_INVENTORY.md) — bounded historical observations and remaining limits.
- [R557 preregistration draft](PLAN07_STAGE_D_R557_PREREGISTRATION_DRAFT.md), [R494 selection preregistration draft](PLAN07_STAGE_D_MODEL_SELECTION_R494_PREREGISTRATION_DRAFT.md), [R557 split feasibility](PLAN07_STAGE_D_R557_SPLIT_FEASIBILITY.md) and [WPR root manifest](PLAN07_WPR_CROSS_POPULATION_ROOT_MANIFEST.md) — training/evaluation design artifacts, not authorization to run gated training.
- [Historical PvP sharing](historical-pvp-sharing.md) — privacy and release constraints.

Other files are retained as source-specific crosswalks, reproducible analysis outputs or historical receipts. Their presence does not make them onboarding material or product authority.
