# Phase 1 evidence baseline and acceptance ledger

**Authority:** [Operating Plan 07](../PLAN.md), §0 and Phase 1  
**Status:** **BLOCKED — baseline only; no current-client capture artifact has been reviewed**  
**Snapshot commit:** [`1cdab199f15028ea35b79704559a131879585443`](https://github.com/AEG-1/veyra-model/commit/1cdab199f15028ea35b79704559a131879585443)  
**Tracking:** [Issue #152](https://github.com/AEG-1/veyra-model/issues/152)

This document separates (a) owner-attested facts, (b) the owner-supplied Veyra integration source, (c) repository-modeled adapter behavior, (d) synthetic/no-network contract tests, and (e) current game-side behavior that has not been observed. It is an execution/evidence ledger, not Phase 1 acceptance and not authorization to send a gameplay action.

## 1. Evidence inventory

| Evidence item | Exact reference | What it supports | What it does not establish |
|---|---|---|---|
| Owner-supplied Veyra userscript snapshot | `==UserScript==.txt`, Veyra 2.9.28-dev.8, 386,890 bytes, SHA-256 `f55f79b99bfc09153a6788e95a2be2ce95a0e7de8f775bb03e3edc23cc27b140`; summarized in [Product Reality §4](PRODUCT_REALITY_AND_OBSERVABILITY.md#L71-L86) | The supplied Veyra integration's own adapter/runtime design, its modeled state/action endpoints and the stated account/leader/autoplay gaps | The game's own current browser-client source/build, live server schema, actual role values, request acceptance or applied transitions |
| Owner-attested perspective and autoplay behavior | [Product Reality §§1 and 3](PRODUCT_REALITY_AND_OBSERVABILITY.md#L5-L68) | Spectator `me` is the spectator; spectator private inventory is unavailable; the attacking-side authorized leader can set autoplay; existing client AI/timeout-cycle handling should be preserved | Current client serialization or current live server behavior without attributable current evidence |
| R244 modeled state adapter | [R244 identity and skill mapping](https://github.com/AEG-1/veyra-model/blob/1cdab199f15028ea35b79704559a131879585443/runtime/adapters/game_client_state_adapter_research244.js#L81-L211); [actor/role normalization](https://github.com/AEG-1/veyra-model/blob/1cdab199f15028ea35b79704559a131879585443/runtime/adapters/game_client_state_adapter_research244.js#L284-L365); [normalized viewer/me/turn output](https://github.com/AEG-1/veyra-model/blob/1cdab199f15028ea35b79704559a131879585443/runtime/adapters/game_client_state_adapter_research244.js#L478-L515) | How the repository validates model payload identity, reads same-response `me.skills`, preserves cost-field presence, and represents viewer/leader/turn diagnostics | That the live game currently emits those exact fields/types or that those fields authorize a server action |
| R245 modeled action transport | [cursor gate and current-turn guard](https://github.com/AEG-1/veyra-model/blob/1cdab199f15028ea35b79704559a131879585443/runtime/adapters/game_client_action_transport_research245.js#L143-L242); [request construction and transport](https://github.com/AEG-1/veyra-model/blob/1cdab199f15028ea35b79704559a131879585443/runtime/adapters/game_client_action_transport_research245.js#L243-L640) | The intended request fields, current actor/turn/leader preconditions, match/cursor checks, explicit rejection/ambiguity handling and fresh-state reconciliation design | That the current server accepts this request or applies the modeled transition |
| R246/R248 observation adapters | [R248 same-response match/turn/cursor binding](https://github.com/AEG-1/veyra-model/blob/1cdab199f15028ea35b79704559a131879585443/runtime/adapters/live_decision_observation_research248.js#L53-L110); [response timestamp limitation and qualification boundary](https://github.com/AEG-1/veyra-model/blob/1cdab199f15028ea35b79704559a131879585443/runtime/adapters/live_decision_observation_research248.js#L212-L295) | Repository logic for binding observations from one supplied payload, detecting cursor gaps/mismatches and preserving incomplete-evidence blockers | Live cursor continuity, server timestamps, full-history completeness or current client semantics |
| Injected contract tests | [R250 contract test](https://github.com/AEG-1/veyra-model/blob/1cdab199f15028ea35b79704559a131879585443/tests/game-client-action-transport-r250-contract.cjs#L1-L433) | Synthetic payload identity/cost/cursor cases; explicit lock test; injected response-classification and reconciliation cases | Real network acceptance or the game's current behavior; tests intentionally keep production submission locked |
| Read-only collector | [collector source](https://github.com/AEG-1/veyra-model/blob/1cdab199f15028ea35b79704559a131879585443/scripts/phase1/readonly-game-client-capture.mjs) and [capture workflow](https://github.com/AEG-1/veyra-model/blob/1cdab199f15028ea35b79704559a131879585443/.github/workflows/phase1-readonly-client-capture.yml) | Lobby-only, minimized script fingerprints/boolean API signals and JSON schema paths/types/coarse cost classes; all WebSockets are blocked before remote connection | Source paths/excerpts, ordinary viewer/leader/autoplay values, raw match/account IDs, cursor values, action requests/results or a full source/build identity |

### Interpretation rules

- Repository adapter code is **MODELED_ONLY** until bound to attributable current game-side evidence.
- The userscript snapshot is **OWNER_SUPPLIED_INTEGRATION_SOURCE**, not game-owned source.
- Tests in `tests/game-client-action-transport-r250-contract.cjs` are injected/synthetic contract tests. Their success is not evidence that an HTTP POST was made or accepted.
- A script boolean means a token was found in the fetched script text. It does not mean the API was invoked, and it does not establish that the transport is safe.
- A field path/type proves only that the collector observed that shape in that response. It does not prove the field's value or authority.
- Missing, null, empty, zero, false, malformed, stale, truncated and not-emitted must remain distinct.

## 2. Field / role / authority map

| Field or behavior | Intended perspective and owner rule | Existing modeled handling | Current-client evidence status |
|---|---|---|---|
| `me.user_id` / `turn.user_id` | Authenticated pinned owner account and only that account's own current turn | R244 compares turn user to page-injected identity using strict equality; R245 checks current account/turn eligibility per supplied state | **INCOMPLETE** — no attributable current response; persistence of one immutable owner account identity across the run is not established by this capture |
| Match identity | Same requested/configured match throughout one decision | R244 accepts `season_match.id`, `match_id`, `match.match_id`; all populated values must be valid and agree, and an expected ID must match | **MODELED_ONLY** — no live response to confirm which identity fields current server emits |
| `me.skills` | Private inventory only for the authenticated current actor, from the same response | R244 reads the `me.skills` array and preserves descriptor-field presence; R245 resolves exactly one live skill ID/name before constructing a request | **INCOMPLETE** — current player-side payload not collected; spectator empty arrays must not be interpreted as player inventory |
| `viewer.is_spectator`, `viewer.can_act`, `viewer.is_party_leader`, `viewer.can_toggle_auto` | Preserve exact viewer perspective; spectator cannot toggle autoplay; authorized attacking-side leader can | R244 normalizes these as viewer diagnostics; team-match shared actor readiness requires `is_party_leader === true`; `can_act` is diagnostic | **INCOMPLETE** — real values and their current role semantics not captured |
| Team-wide autoplay control | Require both explicit leader identity and the matching server permission; default party autoplay off | Supplied userscript snapshot's party-autoplay branch checks `can_toggle_auto` but does not explicitly require `is_party_leader`; see [Product Reality lines 73–79](PRODUCT_REALITY_AND_OBSERVABILITY.md#L73-L79). R244 surfaces both flags but does not constitute live proof of their combined authority | **GAP — DO NOT USE** until exact current source/permission semantics are reviewed and both gates are enforced |
| Match side / turn / actor alive state | Account must be in match, alive, on expected side, and be the strict current turn owner | R244/R245 model checks `me.in_match`, `me.alive`, `turn.user_id`, `turn.side`, `turn.key`, match end and leader requirement in team matches | **MODELED_ONLY** — no current live actor payload |
| Cost fields | Raw presence/type/value retained; missing/null/empty/false must not become factual zero | R244 records source-field presence and UI fallback; R245 refuses selected skills whose live cost used a fallback | **MODELED_ONLY** — exact current response cases not captured |
| Freshness / log cursor | Poll bound to the exact `since_log_id`; prove continuity before relying on absence or reconciliation | R245 requires the requested cursor and a contiguous response batch; R248 cross-checks R244/R246 match, turn and last-log cursor | **INCOMPLETE** — no current live cursor progression, no server response timestamp; R248 explicitly has `observedAtMs: null` |
| Action request schema | Current actor/turn is checked before request construction; the modeled form body carries match/turn/skill/target/request correlation, not an explicit actor-ID field | R245 gates on the supplied state and maps `turn.key`; the form body carries `match_id`, `since_log_id`, `action`, `skill_id`, `target_key`, `request_id`, `csrf_token`, `expected_turn` | **MODELED_ONLY** — no live request submitted; credentials/tokens must never be included in the evidence artifact |
| Accepted / rejected / ambiguous outcome | Server response classifies one exact request; fresh correlated state/log proves applied transition | R245 models explicit reject and ambiguous states and requires fresh-state reconciliation; R459 classification is exercised with injected responses | **NOT_RUN** — no live action submission is authorized in Phase 1 |
| AI-defense / timeout-cycle handling | Preserve existing game-client behavior; autoplay is not a prerequisite for the core decision loop | Owner-attested in Product Reality §3 | **OWNER_ATTESTED; CURRENT SOURCE NOT independently verified** |

## 3. Acceptance ledger

Update this table only after inspecting the exact sanitized artifact and linking the evidence. Until then, statuses below are the baseline disposition.

| Plan 07 Phase 1 acceptance dimension | Baseline status | Evidence required to change status |
|---|---|---|
| Current game-owned browser-client source/build and source paths | **INCOMPLETE** | Attributable game-owned build/source or sanitized source/network evidence with stable build identity and exact path/line references |
| Viewer role and actual permission values | **NOT_RUN** | Sanitized current player/spectator observations with field values, source perspective and role attribution; do not infer from field presence |
| Same-response actor identity and private inventory | **NOT_RUN** | Current controlled-player response proving the pinned actor and same-response `me.skills`; no teammate/opponent inventory inference |
| Requested/configured match identity consistency | **NOT_RUN** | Actual current response identity fields and safe comparison result against the requested match |
| Cost presence/type/value semantics | **NOT_RUN** | Current response samples distinguishing explicit zero, missing, null, empty, false and malformed |
| Freshness, cursor progression and completeness | **NOT_RUN** | Sanitized request-cursor/result-cursor continuity evidence and timestamp/freshness semantics; raw IDs need not be retained |
| Team leader and autoplay authority | **NOT_RUN** | Current source plus current role/permission values demonstrating both leader identity and matching server permission |
| Action request schema and client handling | **INCOMPLETE** | Attributable current source lines for request construction and response handling; this phase must not send a gameplay action |
| Action acceptance/rejection/ambiguous result and applied transition | **NOT_RUN** | Remains outside a lobby-only capture; do not claim this from UI/schema evidence or send a programmatic action as part of this audit |
| AI-defense/timeout-cycle behavior | **OWNER_ATTESTED; SOURCE REVIEW INCOMPLETE** | Current attributable client source references or separately reviewed owner-supplied evidence |

**The first lobby-only capture is a fingerprint/schema-discovery receipt.** Its successful completion can move only the dimensions actually represented by that artifact from NOT_RUN/INCOMPLETE to a narrower supported status. It cannot, by itself, complete Phase 1.

## 4. Minimal actor-bound decision contract (target, not live-verified)

Before any later recommendation or controlled decision workflow:

1. Pin the one owner account identity at run start; never silently adopt a changed page identity after account switch, navigation or refresh.
2. Bind every observation to one requested match. Reject missing, malformed, conflicting or mismatched populated match identities.
3. Require same-response actor identity, `me.in_match`, alive state, expected side and strict current turn ownership. Use only that response's `me.skills` for that controlled actor.
4. In team matches, require explicit `is_party_leader === true` before any shared team actor operation. For team-wide autoplay setting, require both leader identity **and** `can_toggle_auto === true`; false, missing or unknown means no change. Party autoplay remains off by default.
5. Preserve raw cost presence/type/value separately from display fallback. An unverified/missing cost cannot authorize a candidate.
6. Require exact requested cursor and contiguous response evidence before treating logs as complete or reconciling an unknown outcome.
7. Distinguish explicit server rejection from ambiguous response/timeout. Never retry an ambiguous turn until fresh matching state/cursor evidence reconciles it.
8. Keep the production submission lock disabled. Phase 1 is source/observability audit; no programmatic live action is part of this phase.

## 5. Required post-capture handling

- Bind artifact to the GitHub workflow run ID, the reviewed `main` commit and the artifact's own checksum.
- Confirm `capture_battle_page=false`, actor/trigger equality and attempt 1 for collaborator dispatch.
- Record script fingerprint inventory and state schema paths/types actually observed.
- Treat boolean API signals as static source-presence only; do not infer invocation.
- Complete §3 row by row with `SUPPORTED`, `PARTIAL`, `INCOMPLETE`, or `NOT_RUN`, exact evidence references and limitations.
- Independent reviewer records the evidence boundary; Tech Lead reconciles gaps and scopes only the smallest privacy-preserving follow-up.
- Do not retain credentials, cookies, authorization headers, CSRF values, raw account/match identifiers, raw HAR, raw response bodies, source excerpts or gameplay submissions in this artifact.

**Phase gate:** This baseline does not accept Phase 1. Phase 1 remains BLOCKED until the governing Plan's source/field/role map, gaps and minimal actor-bound decision contract are supported by attributable evidence and accepted under its stated criteria.
