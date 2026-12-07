# VEYRA — decision engine and game-client tooling

VEYRA is being rebaselined around decisions for the actor it is explicitly authorized to control, the information actually visible to that actor, and verifiable outcomes.

## Governing plan and current priorities

- [Operating Plan 07](PLAN.md) is the sole active priority authority. [Plan 06](history/PLAN_06_LOCKED.md) is preserved as history; its old gates and work queue are not active.
- [Current work status](work/STATUS.md) is an operational snapshot subordinate to `PLAN.md`, not an independent queue.
- **Phase 0 — COMPLETE.** The owner-approved product charter is recorded in [docs/PRODUCT_CHARTER.md](docs/PRODUCT_CHARTER.md).
- **Phase 1 — ACTIVE; EVIDENCE BLOCKED.** [Issue #152](https://github.com/AEG-1/veyra-model/issues/152) is the single current-client evidence lane. The missing item is attributable current game-side PvP browser-client source/build or sanitized live evidence. Repository-modeled R244–R250 adapters and the owner-supplied Veyra userscript are not substitutes.
- **Phase 2 — ACTIVE IN PARALLEL; WORK PACKAGE A ONLY.** [Issue #148 / draft PR #155](https://github.com/AEG-1/veyra-model/pull/155) is the single historical-corpus parser/report lane. Owner direction and merged PR #202 explicitly authorize it to proceed concurrently with Phase 1. This is not Phase 2 acceptance.
- **Phases 3–7 — DEFERRED.** Phase 3 requires independent acceptance of both active evidence lanes. No vertical-slice expansion, mechanics promotion, training, calibration, holdout, qualification or deployment work is active ahead of those gates.

## Current evidence

### Phase 1 — current client

The owner-approved capture path is lobby-only and read-only. The allowlisted actors are `WerewuIf`, `replithater` and `dusk-wolf`; collaborator dispatches must originate from `main`, use a fresh `workflow_dispatch`, satisfy actor/trigger equality and attempt 1, and set `capture_battle_page=false`. The separately gated battle-page opt-in remains owner-only. PR #203 merged fail-closed transport guards into `main` and its post-merge checks passed, but no credentialed capture has been dispatched and no attributable current-client artifact exists. The first permitted artifact is fingerprint/schema discovery only; it cannot prove role authority, live match/turn identity, cursor progression or action outcomes.

### Phase 2 — historical corpus Work Package A

The pinned archive was processed by parser v1.0.3 in [run #47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681) at exact source head `b517c73391f62faa79464558abb8dbaeb3dc956a`. The run verified the pinned archive SHA-256, all 20 ZIP member CRCs and all 20 NDJSON shards; it parsed 7,581,330 rows with zero blank or malformed lines. Family totals are logs=7,016,751; matches=29,756; turns=492,520; raw=42,296; misc=7.

The inspected report keeps match-summary `d.ver` observations separate: 0.5.2.0 (10,191) and 0.5.3.0 (19,565); neither is claimed to be the current live game version. Perspective is explicit only on raw rows (56 player, 42,240 spectator); logs, turns and matches remain unknown. Log timestamps are timezone-naive, turn/raw numeric timestamp units are unverified, and matches have no timestamp candidate. Cursor candidates are present for logs and raw only. These unknowns remain unknown.

All 7,581,330 Parquet rows were independently mapped exactly once to source ZIP lines in [lineage run #47826188036](https://github.com/AEG-1/veyra-model/actions/runs/47826188036), including byte offsets, source-line hashes, family Parquet hashes/sizes and ZSTD descriptors. Its compact receipt is artifact `16063370512`.

**Still pending:** full raw-field privacy review, second independent full-data review, and durable shared distribution with independently verified asset hashes/access. [PR #215](https://github.com/AEG-1/veyra-model/pull/215) is a separate one-off read-only heuristic privacy audit over the existing Parquet; it is not a converter rerun and cannot authorize publication. Parquet and compact review outputs remain temporary Actions staging. Keep PR #155 Draft and Issue #148 open until the exact acceptance gates in [PLAN.md](PLAN.md) are met. Do not rerun this corpus absent a material, justified change.

## Product and safety boundaries

Build decisions for the exact controlled actor using only its same-response private inventory and verified public state. Preserve unknowns and provenance; distinguish recommendations, user-executed actions, server acceptance and resulting state transitions.

R508 is the historical cumulative Engine/reference baseline. The modular Engine is the forward implementation architecture for the browser userscript. Headless/offline components are development and evaluation tools, not the primary deployed product. The owner-supplied Veyra userscript v2.9.28-dev.8 is integration evidence, not the game's own client source or proof of the current server contract.

Owner-confirmed behaviors to preserve include role-authorized autoplay control (an attacking-side team leader may set it; a spectator may not) and existing AI-defense/timeout-cycle handling. Autoplay is not a prerequisite for core decision-making.

Historical logs are observational development evidence, not current canonical rules. Spectator rows do not expose participant private skill inventories. A player-side `me.skills` field applies only to that authenticated current actor. Never infer teammate/opponent inventory or complete legality from spectator data, skill frequency, visible buttons or a reconstructed catalogue. Preserve absent, null, empty, zero, false, malformed, stale and not-emitted as distinct observations.

Programmatic live action submission remains locked pending Phase 1 and Phase 4 behavioral proof and the separate release/production gates in Plan 07. Production activation requires a separate explicit owner decision. `main` is protected by ruleset 28909127; changes require a PR, one approving review and the two required modular checks.

## Start here

- [Operating Plan 07](PLAN.md)
- [Owner-approved Phase 0 product charter](docs/PRODUCT_CHARTER.md)
- [Current work status](work/STATUS.md)
- [Product reality and observability](docs/PRODUCT_REALITY_AND_OBSERVABILITY.md)
- [Contributor rules](CONTRIBUTING.md)
- [Evidence interpretation](docs/EVIDENCE_AND_QUALIFICATION.md)
- [Modeled client/API contract](docs/ENGINE_AND_SOURCE_CONTRACT.md)
- [Current Engine manifest](work/CURRENT_ENGINE.json)
