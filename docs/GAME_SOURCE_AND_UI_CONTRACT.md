# Game API, browser UI and source-evidence contract

**Status:** source-derived implementation reference; not proof of live-server verification.  
**Purpose:** retain the low-level game-client details needed to derive actions correctly without turning the operating plan into an API diary or treating presentation fields as game rules.

## 1. Authority order

Use these sources in this order:

1. **Canonical game rules and native Engine state/reducers/providers/schedulers** define mechanics, action legality, targets, costs and transitions.
2. **An authenticated, same-response game-state payload** supplies current actor identity, decision-time state and that actor's server-returned skill inventory.
3. **A successful server action response or source-linked committed event** establishes which selected action was accepted.
4. **Browser UI state and historical spectator fields** help interpret presentation and control affordances. They do not independently establish canonical legality, private inventory or server acceptance.

The headless Engine should preserve the game's interaction semantics while deriving legality from canonical rules and complete state. It should not copy UI visibility as its legal-action set.

## 2. Known page and endpoint surface

The R500 source contract identifies these page endpoints:

| Page/endpoint | Known role | Method and recorded fields |
|---|---|---|
| `pvp_battle.php` | Browser game page; injects page `USER_ID` used in the page's turn-owner check | Exact request URL/query is not pinned here |
| `pvp_battle_state.php` | Current match/viewer/actor/turn/roster state | GET; query fields `match_id`, `since_log_id`, `fresh`; consumed response fields include `ok`, `match`, `viewer`, `me`, `turn`, `teams`, `last_log_id`, `new_logs` |
| `pvp_battle_action.php` | Submit one selected skill action | POST; `application/x-www-form-urlencoded; charset=UTF-8`; action name `use_skill` |

The R500 client contract records the action fields as:

- `match_id`
- `since_log_id`
- `action`
- `skill_id`
- `target_key`
- `request_id`
- `expected_turn`
- `csrf_token`

The exact field values, authenticated base URL, session material and CSRF value are not stored here. Never publish credentials or live session tokens. The current transport maps the selected skill to the current actor's `me.skills[].id` and maps a single target to the page's battle key. Its known transport shape has one `target_key`; do not flatten a multi-target or multi-recipient native action into a single-target request. Unsupported envelopes must remain fail-closed until a verified transport exists.

The R500 source contract requires a cryptographically generated 32-hex-character `request_id`. It records acceptance only when the HTTP response is OK and JSON contains `data.ok === true` plus a `data.match` object. Explicit `data.ok === false` is rejection. A lost, malformed or incomplete response is **ambiguous**, not success or rejection; reread current state before any retry.

These are client/source-code contract details, not a claim that a live endpoint was called or independently verified in this repository. Production transport remains hard-locked.

## 3. Actor, turn and team-control authority

The recorded request-authority requirements are:

- The response must be successful and the account identity must match the page-injected `USER_ID`.
- The game page compares `turn.user_id === USER_ID` using strict equality. Preserve the original JSON type; do not normalize both values to strings before this comparison.
- The turn side must match the controlled side, and the expected turn number must remain current.
- `me.in_match` and `me.alive` must be true; `match.ended` must not be true.
- In team play, `viewer.is_party_leader === true` is required to control the shared team actor. Explicit false means not the match leader; absent or ambiguous means leadership is unavailable and blocks submission. Exact 1v1 does not require a party-leader field.

Do not treat `viewer.can_act`, `match.auto_play`, spectator state, visible button state or formation layout as request-authority proof. In the R500 client adapter, `canSubmitServerRequest` is separate from the frontend's `canUseTurn`/button diagnostics. A UI-disabled or UI-enabled control does not override account/turn/leadership checks or the server's final response.

## 4. Current actor inventory and complete target derivation

- A same-response `pvp_battle_state.php` payload for the authenticated current account/turn owner supplies `me.skills`. Its skill IDs/descriptors are authoritative for that actor at that decision only.
- A spectator-context `me.skills` row is not the controlled player's private inventory. Do not infer private skill inventories for opponents or teammates.
- Derive target candidates and action envelopes from canonical rules plus the complete same-response `teams.ally.players_by_num` and `teams.enemy.players_by_num` roster.
- Browser formation layout, visible cards/slots and button state are UI presentation/affordance evidence. Do not use them to prune the canonical legal-action set or decide server legality.
- Reconcile the current actor's `me` identity/resource tuple with the corresponding roster row where the source contract requires it.
- Preserve absent, explicit null, zero, false, malformed and parse-failure as distinct states. Missing role/class/resource identity, HP/maxHP, shield, tokens, alive or effects fields must not be silently filled.

The browser page can use local button/target affordances to guide interaction. Capture those affordances when reconstructing the user-facing flow, but keep them distinct from the Engine's complete rule-derived action domain.

Two additional source-level constraints are important for a faithful headless derivation:

- Do **not** require a separate exhaustive server legal-action dump or action-set hash parity as a precondition. The recorded client derives candidate requests from the authenticated current actor's server-returned `me.skills`, the complete roster and canonical Engine rules; the successful server response or source-linked committed event is the acceptance authority.
- Missing, duplicate or malformed browser formation/page-layout metadata must not block skill binding, target generation or request eligibility. The recorded client contract explicitly treats page-layout targets as presentation-only (`pageLayoutTargetsOnly: false`) and does not use browser button state to define legality (`browserButtonStateUsedForLegality: false`). Complete server roster data, not displayed cards or slots, drives target enumeration.

## 5. UI control and presentation fields

Preserve these fields with their original response context when present:

| Field | Recorded meaning | What it must not be used to claim |
|---|---|---|
| `match.auto_play` | Match-level autoplay state observed by the client | Not controller attribution or canonical action legality |
| `match.party_auto_play` | Party/team autoplay state observed by the client | Not proof of which actor owns the current turn |
| `viewer.can_act` | Client-visible permission/affordance diagnostic | Not server request authority |
| `viewer.can_toggle_auto` | Permission to toggle autoplay | Not the current autoplay setting |
| `viewer.is_spectator` | Viewer-context diagnostic | Not the controlled actor's identity or private inventory |
| `viewer.is_party_leader` | Shared team-control ownership signal | Only explicit true authorizes the recorded team-control path; false/unknown do not |
| Formation/page layout and enabled buttons | What the page presents as visible/clickable | Not the complete roster or canonical legal-action domain |

There is an important distinction in the recorded client implementation: frontend button affordances may consider `viewer.can_act`, autoplay state, displayed resources and visible target choices, while request authority is based on authenticated account/turn ownership, actor life/match state and team leadership. Keep both records if reproducing the original UI, but do not collapse them into one rule.

## 6. Cursor, event and source-capture provenance

The R496/R497 source-admission specifications record the following contract:

- A state GET is bound to `pvp_battle_state.php`, `match_id`, `since_log_id` and `fresh=1`; the context manifest preserves side, solo/team mode and exact page `USER_ID` type/value.
- Raw response bytes are hashed before parsing. The response's match identity and roster identity are checked, and the current actor's `me` resource/token state is reconciled against the matching roster row.
- R497 derives request URL and response body from the **same HAR entry**. It checks the GET method, endpoint, match and cursor, response status/body and supported encoding before passing the body to R496.
- Cursor progression must be monotonic and internally contiguous for a certified range, with stable roster identity and no conflicting duplicate rows. A full match-start event-history claim additionally requires the required start-to-final log coverage.
- Cursor-linked `new_logs[]` is observational history, not proof of native scheduler state, a complete simulator root or a complete legal-action sibling set. R439 owner-order chronology remains an observed hypothesis, not backend scheduler truth.
- A HAR is not a cryptographic browser signature and does not prove backend authorship. The body hash proves integrity relative to the supplied HAR/export representation, not necessarily the compressed wire bytes.

For an approved local HAR extraction, retain only the selected state-response body and the minimum linked request metadata needed for provenance (method, URL, entry index, body hash and timing/context metadata). Do not retain cookies, authorization headers, CSRF values or unrelated requests in a shared evidence package.

## 7. Original UI design intent: what is and is not captured

For a headless Engine, the enduring UI requirement is the **interaction contract**: which actor the page represents, how turn ownership and team leadership are conveyed, how skills and targets are presented, which controls are visibly enabled, how autoplay permission differs from autoplay state, and how the page's one-target transport maps the selected skill/target.

Pixel styling (colors, typography, spacing, artwork, animation and exact screen composition) is not a game-mechanics source. The source materials used for this contract do not include an authoritative screenshot/CSS/DOM bundle that pins those visual details. Therefore the original visual style is **not yet documented or verified**. Do not invent it. Capture an approved screenshot/DOM/CSS reference only if a later UI-reproduction requirement needs pixel-level fidelity; it is not a prerequisite for deriving canonical legal actions in the headless Engine.

## 8. Evidence provenance and current status

This contract is grounded in these supplied source artifacts:

- LOCKED-05 source plan SHA-256: `b44a41e5c1e627e90f72ca3a168365539c3cf1596d5b26642837f18ca2f34e8c`.
- R500 cumulative Engine SHA-256: `7fb359c817af4e2d1d55a70ea15afd96f71d577f8f0888fdbecf88a896842da0`.
- R500 package ZIP SHA-256: `04ee0b199113d0d1dd80e3634f6c6eafc8c71b748ffdd678d8feeebf50aceeb2`.
- R496 source-capture specification SHA-256: `95e2ab9224227eccfc3c5a3c8fad3d045d097cb61763429112d26439bb76ee18`.
- R497 HAR-linker specification SHA-256: `0d2fd29d7d8780ea1053b09eca5ba87885a8b5ad07661306f267a2e620f6717d`.

The supplied R496/R497 receipts report successful synthetic self-tests, but zero actual HAR files, zero raw response captures, zero manifest-backed identity snapshots, zero cursor-linked source matches and zero admitted Tier 0 roots. Those synthetic checks validate only the tested intake code paths. They do not prove that a live server, current UI or production action endpoint has been verified.
