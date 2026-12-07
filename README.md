# VEYRA — decision engine and game-client tooling

VEYRA is being rebaselined around decisions for the actor it is explicitly authorized to control, the information actually visible to that actor, and verifiable outcomes.

## Governing plan and current phase

- [Operating Plan 07](PLAN.md) is the sole active priority authority. [Plan 06](history/PLAN_06_LOCKED.md) is preserved verbatim as history; its old gates and work queue are not active.
- [Current work status](work/STATUS.md) is an operational snapshot subordinate to `PLAN.md`, not an independent queue.
- [Phase 0 product charter](docs/PRODUCT_CHARTER.md) is a draft decision record. It is **not owner-approved**; the five product-surface decisions, success outcomes and R508/modular disposition remain open in [Issue #169](https://github.com/AEG-1/veyra-model/issues/169).
- Phase 1 is blocked on the attributable current PvP client artifact/build ([Issue #152](https://github.com/AEG-1/veyra-model/issues/152)).
- Phase 2 historical-corpus conversion is deferred. The archive is available, but the first full-corpus conversion failed family/schema acceptance.

## Product and technical boundaries

Build decisions for the exact controlled actor using only its same-response private inventory and verified public state. Preserve unknowns and provenance; distinguish recommendations, user-executed actions, server acceptance and resulting state transitions.

R508 is the historical cumulative Engine baseline: 12,785,202 bytes, SHA-256 `23560fa07ae659bebecc97913ea730bdb33fae6ba6456aa7d46dad7969d1ec79`. The maintained modular tree has 74 registered modules. The browser decision kernel is a library, not a complete userscript or proof of an integrated live workflow. Deployment composition remains an owner decision.

Owner-confirmed behaviors to preserve include role-authorized autoplay control (an attacking-side team leader may set it; a spectator may not) and existing AI-defense/timeout-cycle handling. Autoplay is not a prerequisite for core decision-making.

## Historical PvP archive

The immutable `ezyZip.zip` archive is available as a public [dataset release asset](https://github.com/AEG-1/veyra-model/releases/download/dataset/ezyZip.zip). Its SHA-256 is `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053` (502,170,934 compressed bytes; 20 shards).

Workflow [#47737119808](https://github.com/AEG-1/veyra-model/actions/runs/47737119808) verified the archive identity, CRC-checked all 20 members and parsed all 7,581,330 nonblank rows. **Schema acceptance failed:** every row was classified as `misc`. The independent 1,280-row envelope sample is diagnostic only, not population-wide acceptance. No Parquet output has been accepted for shared use; the publisher remains gated.

## Evidence and safety boundaries

- Historical logs are observational development evidence, not current canonical rules.
- Spectator rows do not expose participant private skill inventories. A player-side `me.skills` field applies only to that authenticated current actor.
- Never infer teammate/opponent inventory or complete legality from a spectator view, skill frequency, visible buttons or a reconstructed catalogue.
- Preserve absent, null, empty, zero, false, malformed, stale and not-emitted as distinct.
- Preserve source hashes, build/version, perspective and row/response lineage.
- Programmatic live action submission and production activation remain disabled pending separate explicit owner authorization.
- `main` branch protection is still disabled; see [Issue #3](https://github.com/AEG-1/veyra-model/issues/3).

## Current work

- **Active:** [Issue #169 — Phase 0 owner charter and evidence-authority decisions](https://github.com/AEG-1/veyra-model/issues/169).
- **Blocked:** [Issue #152 — current client roles, state visibility and action outcomes](https://github.com/AEG-1/veyra-model/issues/152), pending the exact current client/build or an owner-supplied sanitized source/network capture.
- **Deferred:** [Issue #148 / draft PR #155 — historical corpus Work Package A](https://github.com/AEG-1/veyra-model/pull/155), until Phases 0 and 1 are accepted.
- **Completed, modeled-only:** [PR #154](https://github.com/AEG-1/veyra-model/pull/154), the R245 adapter contract. It is not live-client verification.

## Start here

- [Operating Plan 07](PLAN.md)
- [Phase 0 product charter draft](docs/PRODUCT_CHARTER.md)
- [Current work status](work/STATUS.md)
- [Product reality and observability](docs/PRODUCT_REALITY_AND_OBSERVABILITY.md)
- [Contributor rules](CONTRIBUTING.md)
- [Evidence interpretation](docs/EVIDENCE_AND_QUALIFICATION.md)
- [Modeled client/API contract](docs/ENGINE_AND_SOURCE_CONTRACT.md)
- [Current Engine manifest](work/CURRENT_ENGINE.json)
