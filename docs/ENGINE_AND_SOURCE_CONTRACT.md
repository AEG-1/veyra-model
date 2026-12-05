# VEYRA Engine architecture and deferred Gate D source contract

**Authority:** root [Operating Plan 06](../PLAN.md), SHA-256 `82b4c33264ecac373e300b597f4f5993b06df5fda02b84a9407ec5eb4874d08a`, is the sole requirements and qualification authority. **Scheduling: deferred reference, not the current active deliverable.** This page records client/API and source-provenance contracts for later adapter hardening and Gate D. The current design focus is Product Architecture and Gate Map (Plan 06 §§4–5). Tier 0 evidence generation/admission and Tier 1/2 research are temporarily deferred as [SKIPPED — DEFERRED RESEARCH]; definitions and gate requirements remain unchanged. Section 6 implementation phases remain defined; when resumed, Phase 1 continues to use fixed canonical rules and complete known synthetic state. Plan 06 §2.10 keeps synthetic execution independent of captures; the pinned dataset is not opened until Gate D, which follows Gate P.

## Product and logical architecture

VEYRA is one deterministic-first, headless decision Engine. The logical boundaries below describe responsibilities inside that one cumulative Engine, not separate deployable systems.

1. **Canonical rules and state:** fixed skill/class/resource rules, target rules, native state, effects, reducers and scheduler define mechanics.
2. **Decision roots and legal actions:** bind actor, side, turn, complete decision-time state, native scheduler receipt and the complete legal-action sibling set. Do not prune unresolved siblings to make a run complete.
3. **Strategic Move:** selects only from legal actions using action values, counterfactual comparisons and rollouts. R455 remains the frozen benchmark until a challenger meets Plan 06 promotion criteria.
4. **WPR:** predicts outcomes for a frozen population/policy; it is not an action selector. Calibration and evaluation do not transfer across mode, controller composition, policy or simulator identity.
5. **Evidence and qualification:** Tier 0 canonical/rule-derived evidence, Tier 1 explicit synthetic assumptions and Tier 2 alternative-mechanics hypotheses stay separate.
6. **Runtime adapter:** authenticated actor/turn authority, idempotency, expected-turn checks, safe ambiguity handling, kill switch, monitoring and rollback remain independent safety controls.

The Engine supports 1v1 and 5v5 and three distinct controller compositions: Engine vs game-managed Defense AI; Engine actor with game-managed teammates vs Defense AI; and Engine vs Engine. Strategic Move chooses actions; WPR predicts outcomes.

## Live adapter / Gate D source authority order

Use evidence in this order when implementing the live adapter or Gate D source verification. This order does not make an authenticated live actor payload a prerequisite for synthetic Phase 1 roots:

1. Canonical game rules and native Engine state/reducers/providers/schedulers define mechanics, legality, targets, costs and transitions.
2. An authenticated, same-response state payload supplies the current actor identity, decision-time state and that actor's server-returned skill inventory.
3. A successful action response or source-linked committed event establishes which selected action was accepted.
4. Browser UI state and historical spectator fields describe presentation/control affordances; they do not independently establish legality, private inventory or server acceptance.

A test, UI affordance or historical action is not a substitute for the relevant canonical rule and complete decision-time state.

## Deferred reference: recorded game API contract (adapter / Gate D)

The captured client source describes these endpoints. This is a source-derived contract, not evidence that a live endpoint was called or re-verified in this repository.

| Endpoint | Method | Recorded role |
|---|---|---|
| `pvp_battle.php` | page | Injects page `USER_ID` used by the turn-owner check |
| `pvp_battle_state.php` | GET | Current match/viewer/actor/turn/roster state; query uses `match_id`, `since_log_id`, `fresh` |
| `pvp_battle_action.php` | POST | Submit one selected skill action as `use_skill` |

The recorded action request fields are `match_id`, `since_log_id`, `action`, `skill_id`, `target_key`, `request_id`, `expected_turn` and `csrf_token`. Never store or publish live credentials, cookies, session values or CSRF tokens.

The recorded request authority checks include successful state response, exact account/page identity (preserving the original JSON type for strict `turn.user_id === USER_ID` comparison), current turn/side, `me.in_match === true`, `me.alive === true`, and a non-ended match. In team play, `viewer.is_party_leader === true` is required; explicit false or absent/ambiguous leadership does not authorize team submission. Exact 1v1 does not require a party-leader field.

The recorded client requires a cryptographically generated 32-hex-character request ID. Acceptance is only an HTTP-OK response with JSON `data.ok === true` and a `data.match` object. Explicit `data.ok === false` is rejection. A lost, malformed or incomplete response is ambiguous; reread current state before retrying. Production submission remains hard-locked by Plan 06.

## Actor inventory, targets and UI boundary

- A same-response state payload for the authenticated current account/turn owner supplies `me.skills`. Those descriptors apply to that actor at that decision only.
- A spectator-context `me.skills` row is not another actor's private inventory. Do not infer hidden inventories for opponents or teammates.
- Derive candidate targets from canonical rules and the complete current roster, not visible cards, formation layout, page slots or enabled buttons.
- Reconcile the `me` identity/resource tuple with the matching roster row when required by the source contract.
- Preserve absent, explicit null, zero, false, malformed and parse failure as distinct states. Do not silently default missing class, role, resource, HP/maxHP, shield, tokens, alive or effects.
- Do not require an exhaustive server legal-action dump as a substitute for the Engine's own rules and complete roster. Server acceptance remains the final transport authority.
- Missing, duplicate or malformed browser formation/layout metadata must not block rule-derived skill binding, targets or request eligibility.

Preserve `match.auto_play`, `match.party_auto_play`, `viewer.can_act`, `viewer.can_toggle_auto`, `viewer.is_spectator` and `viewer.is_party_leader` with their response context. These fields have distinct presentation/control meanings; none except explicit team-leader true is a team request-authority input. Button state and autoplay state do not define canonical legality.

## Deferred reference: cursor, event and capture provenance (Gate D)

- Bind a state GET to endpoint, `match_id`, `since_log_id`, `fresh=1`, side/mode and exact page `USER_ID` type/value.
- Hash raw response bytes before parsing. Validate response match identity, roster identity and same-response `me`/roster reconciliation.
- R497's recorded HAR linker derives request URL and response body from the same HAR entry. A HAR is not a cryptographic browser signature or proof of backend authorship; a body hash proves integrity relative to the supplied HAR/export representation.
- Cursor progression must be monotonic and contiguous for a certified range, with stable roster identity and no conflicting duplicate rows. Cursor-linked `new_logs[]` are observations, not native scheduler truth or proof of a complete simulator root.
- R439 owner-order chronology remains an observed hypothesis, not backend scheduler truth.
- For an approved local HAR extraction, retain only the selected response body and minimum linked request metadata. Strip cookies, authorization headers, CSRF values and unrelated requests from shared evidence.

## UI fidelity

The preserved UI contract is interaction semantics: represented actor, turn ownership/team leadership, skill and target presentation, enabled controls, autoplay permission vs state, and one-target transport. No authoritative screenshot/CSS/DOM bundle pins visual styling. Pixel fidelity is not a prerequisite for the headless legal-action domain and must not be invented.

## Provenance

- Original LOCKED-05 source plan SHA-256: `b44a41e5c1e627e90f72ca3a168365539c3cf1596d5b26642837f18ca2f34e8c`.
- Operating Plan 06 SHA-256: `82b4c33264ecac373e300b597f4f5993b06df5fda02b84a9407ec5eb4874d08a`.
- Game endpoint/API semantics and R496/R497 intake behavior are derived from the supplied source-contract records. The intake self-tests are synthetic; the recorded intake contains zero raw HAR/JSON captures, zero manifest-backed identity snapshots and zero cursor-linked source matches. Those are Gate D/source-verification inputs, not a Phase 1 blocker. Tier 0 roots are currently zero because complete action-domain/root acceptance has not yet been completed; absence of live captures is not the reason to pause offline work.
