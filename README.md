# VEYRA — decision engine and game-client tooling

VEYRA is being rebaselined around decisions for the actor it is explicitly authorized to control, the information actually visible to that actor, and verifiable outcomes.

## Governing plan and current phase

- [Operating Plan 07](PLAN.md) is the sole active priority authority. [Plan 06](history/PLAN_06_LOCKED.md) is preserved verbatim as history; its old gates and work queue are not active.
- [Current work status](work/STATUS.md) is an operational snapshot subordinate to `PLAN.md`, not an independent queue.
- [Phase 0 product charter](docs/PRODUCT_CHARTER.md) records the owner's approved 2026-12-07 decisions. Phase 0 is **complete**: PR [#173](https://github.com/AEG-1/veyra-model/pull/173) merged after independent approval and passing exact-head and post-merge CI.
- Phase 1 remains blocked on attributable current game-side PvP browser source/build or a sanitized current live state/action capture ([Issue #152](https://github.com/AEG-1/veyra-model/issues/152)). The owner-supplied Veyra userscript is integration evidence, not the game's client or a live capture. The owner-authorized read-only capture harness merged in PR #175. Its credentialed workflow is manual `workflow_dispatch` only and requires both the original actor and rerun initiator to be `AEG-1` on `main`. PRs [#178](https://github.com/AEG-1/veyra-model/pull/178) and [#180](https://github.com/AEG-1/veyra-model/pull/180) close the rerun privilege gap and test owner dispatch/rerun acceptance plus collaborator, unreviewed-ref and non-dispatch rejection. PR [#182](https://github.com/AEG-1/veyra-model/pull/182) pins the checkout, setup-node and artifact-upload actions to verified signed commit SHAs, disables persisted checkout credentials, and tests against mutable action refs/credential persistence. Post-merge main validation [#47757000294](https://github.com/AEG-1/veyra-model/actions/runs/47757000294) passed preflight and modular build/smoke checks; the absent legacy suite was skipped. No authenticated capture has been run.
- Phase 2 historical-corpus conversion remains deferred. The archive is available, but the first full-corpus conversion failed family/schema acceptance; do not resume before Phase 1 is accepted.

## Product and technical boundaries

Build decisions for the exact controlled actor using only its same-response private inventory and verified public state. Preserve unknowns and provenance; distinguish recommendations, user-executed actions, server acceptance and resulting state transitions.

R508 is the historical cumulative Engine/reference baseline: 12,785,202 bytes, SHA-256 `23560fa07ae659bebecc97913ea730bdb33fae6ba6456aa7d46dad7969d1ec79`. The modular Engine is the forward implementation architecture for the browser userscript. Headless/offline components are development and evaluation tools, not the primary deployed product. The owner-supplied Veyra userscript v2.9.28-dev.8 is useful integration evidence, but not the game's own client source or proof of the current server contract.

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
- `main` is protected by active ruleset 28909127. It requires PRs, one approving review, dismissal of stale approvals, and the exact modular checks `Repository preflight` and `R508 modular integrity, builds and smoke tests`; deletion and force-pushes are blocked. [Issue #3](https://github.com/AEG-1/veyra-model/issues/3) is complete. PR [#179](https://github.com/AEG-1/veyra-model/pull/179) ensures Repository preflight verifies the active Plan 07 identity and SHA-256 on every required run.

## Current work

- **Complete:** [Phase 0](docs/PRODUCT_CHARTER.md) — owner-approved charter merged in PR #173; exact-head and post-merge CI passed.
- **Blocked:** [Issue #152 — current client roles, state visibility and action outcomes](https://github.com/AEG-1/veyra-model/issues/152), pending attributable game-side client source or a sanitized current live state/action capture. The owner-approved capture harness is merged in PR #175, but no authenticated dispatch or evidence capture has occurred; the uploaded Veyra userscript alone does not provide the required game-side source/response evidence.
- **Deferred:** [Issue #148 / draft PR #155 — historical corpus Work Package A](https://github.com/AEG-1/veyra-model/pull/155), until Phase 1 is accepted and its corpus acceptance criteria can be met.
- **Completed, modeled-only:** [PR #154](https://github.com/AEG-1/veyra-model/pull/154), the R245 adapter contract. It is not live-client verification.

## Start here

- [Operating Plan 07](PLAN.md)
- [Owner-approved Phase 0 product charter](docs/PRODUCT_CHARTER.md)
- [Current work status](work/STATUS.md)
- [Product reality and observability](docs/PRODUCT_REALITY_AND_OBSERVABILITY.md)
- [Contributor rules](CONTRIBUTING.md)
- [Evidence interpretation](docs/EVIDENCE_AND_QUALIFICATION.md)
- [Modeled client/API contract](docs/ENGINE_AND_SOURCE_CONTRACT.md)
- [Current Engine manifest](work/CURRENT_ENGINE.json)
