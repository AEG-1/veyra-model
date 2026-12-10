# Engine architecture and modeled game-client contract

**Status:** implementation reference under the Plan 07 successor rebaseline. This document describes current repository adapter behavior and owner-supplied client context; modeled contracts are not automatically a fresh verification of the live game.

## Logical components

- **Client/state adapter:** normalizes one battle-state response and records viewer/actor identity, turn, roster, returned skill descriptors and UI diagnostics.
- **Decision/action layer:** constructs bounded candidates from the controlled actor's returned inventory plus supported rules/state. It does not manufacture hidden teammate/opponent inventory or establish server legality.
- **Strategy layer:** scores supported candidates. Research/counterfactual runners have narrower validated domains and must state exclusions.
- **Transport/safety layer:** maps one selected action to the client request contract, checks actor/turn/leader conditions, correlates request IDs and fails closed on ambiguous responses. The production submission lock remains disabled.
- **Observation/evidence layer:** records raw response, event cursor, perspective, version, timestamps and resulting state separately from reconstructed/derived values.

These are logical responsibilities within the approved installable browser userscript, backed by the maintained modular Engine. Headless components remain development and evaluation tools.

## Modeled endpoints and current-client claims

The repository adapters model these client endpoints:

| Endpoint | Modeled role |
|---|---|
| `pvp_battle.php` | Page and injected account identity |
| `pvp_battle_state.php` | Current match, viewer, actor, turn, roster and logs since a cursor |
| `pvp_battle_action.php` | Submit one selected skill action and receive accepted/rejected/ambiguous response |

The modeled action request includes match ID, log cursor, action type, skill ID, target key, request ID, expected turn and CSRF token. Never store credentials, CSRF values or session material in repository evidence.

Treat this as a source-contract record to be rechecked against the supplied client and a read-only runtime observation. Do not state that the live endpoint is currently verified solely because the repository tests pass.

## Actor and viewer perspective

- In a player-side state response, `me` and `me.skills` refer to the authenticated current viewer/controlled actor for that decision. An R244 inventory-provider receipt with `complete: true` means only that this same-response inventory was bound to the current actor/account/turn; it does not establish a complete legal-candidate set, an action submission or action acceptance. The action endpoint's response is a separate subsequent fact, and no such response is available to the inventory read.
- In spectator state, `me` is the spectator account. Participant private inventories are hidden; empty spectator `me.skills` must not be reinterpreted as a missing player read.
- Never infer a teammate/opponent private inventory from class, role, historical skill use, a spectator record or an offline reference kit.
- Public roster observations, aggregate shield display and effect labels may be useful inputs, but they do not automatically supply owner/layer/scheduler/expiry state.
- Preserve exact field presence and type. In particular, client fallbacks such as `value || 0` must retain a fallback-applied marker and must not be reclassified as an observed zero.

## Turn, leadership, autoplay and timeout behavior

The owner reports that the current game client supports role-aware controls:
- a spectator cannot enable autoplay;
- the authorized attacking-side team leader can set autoplay through the client;
- the client may let its own AI act after a player turn times out, with a possible timeout/AI-defense cycle.

These game-client behaviors remain **owner-reported and unverified against current client source/runtime**. The owner-approved manual DevTools receipt accepted for Plan 07 §10 item 1 ([#490](https://github.com/AEG-1/veyra-model/issues/490), implemented by [PR #503](https://github.com/AEG-1/veyra-model/pull/503)) records bounded logged-in page/script signals and one same-origin GET state shape. It does not inspect the timeout/autoplay controls or verify their trigger, owner/turn behavior, scheduler cycle, or reliability; it also does not establish party-leader semantics. The earlier HTTP 403 capture attempts are historical diagnostics, not the current evidence state. Do not treat the owner report or the bounded receipt as proof of a current-client timeout/autoplay implementation or guaranteed behavior.

**What VEYRA currently observes:** R439 detects the exact log text `runs out of time and lets the battle AI act`, groups following observed actions beneath preceding `takes the turn` markers, and classifies timeout-associated action/no-action observations. Repeated skill or owner-order sequences are chronology hypotheses only. R439 explicitly does not establish a configured AI rotation, blank rotation slots, authoritative scheduler order, future opponent actions, backend availability, or server action legality; its owner-turn segmentation is not an authoritative scheduler turn.

**Runtime integration status:** R249 can expose the R439 ledger from same-response cursor batches through an observation callback. Its output is explicitly observation-only and does not authorize strategic decisions or production. The installed userscript/browser shadow host (`src/userscript/entry.js`, `ui/src/browser-shadow-host.mjs`) does not instantiate or consume R249/R439 in its decision loop. Therefore VEYRA currently has no browser decision-path implementation that detects, predicts, or handles a configured timeout/AI-defense cycle. The R439/R249 observer must not be described as an AI-defense controller.

Keep `match.auto_play`, any team autoplay setting, `viewer.can_toggle_auto`, `viewer.is_spectator`, `viewer.side`, `viewer.is_party_leader`, `turn.user_id` and `turn.side` distinct. Bind each setting to its viewer/role context. Autoplay is optional match/team flow control; it does not establish action legality, action acceptance or turn/scheduler truth and is not a prerequisite for the core decision path.

The R244 adapter and R245 transport bind a personal character action to the same-response page-account identity, own turn and side, living actor, and non-ended match. Both the native bridge and shared R245 eligibility boundary require `turn.key` to resolve exactly once in the same-response roster and to a row on that authenticated turn side, before the current turn is considered eligible. The Engine runner independently rechecks the selected actor's mapped live row against the same turn side before accepting the native roster. R244 accepts only canonical decimal roster slots 1 through 5 and rejects malformed or out-of-range slot keys. Party leadership is retained as a separate diagnostic for team-wide controls; it is not a prerequisite for the account's own-turn action. `viewer.can_act` and `match.auto_play` remain diagnostics rather than substitutes for those identity and state checks, and the action endpoint remains the final request-acceptance authority.

**Explicit account-pin type at Start:** the userscript's `prompt()` returns text even when the page's numeric `USER_ID` and the state response's `me.user_id` / `turn.user_id` are JSON numbers. The bootstrap restores numeric type only for canonical nonnegative decimal input (`0` or a nonzero decimal without leading zeros) that round-trips to a JavaScript safe integer. Nonnumeric IDs remain strings; noncanonical numeric text (for example, leading zeros) and unsafe integers also remain strings. The live response is never coerced: R245 continues to require strict `turn.user_id === pageUserId` type/value equality, while the same-response `me.user_id` check remains an explicit value-identity comparison. Therefore a numeric response turn cannot be matched by a string pin, and a leading-zero or unsafe value is not guessed into a number; ambiguous type/value inputs fail closed before candidate generation. This conversion restores the type of explicit user input only; it is not authentication, a source-field default, or permission to act for another account.

For actor eligibility, `match.ended`, `me.in_match` and `me.alive` must be present JSON booleans; missing, null, string and numeric lookalikes are not coerced into authorization state. In team matches, team-wide controls require both `viewer.is_party_leader === true` and the specific server permission (for example, `viewer.can_toggle_auto === true`). Numeric or string encodings remain unknown and fail closed. Those controls never broaden character-action authority beyond the authenticated account's own fresh turn. Optional `viewer.can_act`, `viewer.is_spectator` and `viewer.can_toggle_auto` indicators preserve malformed/missing values as unknown rather than truthy diagnostics.

## Request outcome and reconciliation

The current R245 transport model distinguishes:
- explicit acceptance (the modeled response contains `ok: true` and a match payload);
- explicit rejection (`ok: false`);
- ambiguous response (timeout, malformed or incomplete response).

An ambiguous outcome must trigger a fresh state read and reconciliation before retry. The exact request outcome is not enough to establish all resulting mechanics; correlate it with the returned match/state/log transition. The R245 polling shell requires `readBattleState()`, `reconcileFreshState()` and `submit()`; it stops before Engine/provider evaluation while the R459 ledger reports an unresolved, accepted-on-this-turn, rejected-on-this-turn or reconciliation-blocked outcome. After an accepted, rejected or ambiguous submission, the poller retains the original GET `since_log_id` recorded with that outcome until a fresh same-match contiguous response from that exact cursor proves advancement. Production submission remains hard-locked. The cursor receipt is bound to the `turnNo` observed in that same R246 response, and the R459 ledger requires exact equality between that embedded turn and the turn being reconciled. A prior-turn contiguous cursor cannot be relabeled as a newer snapshot; missing, malformed, stale-turn, cross-match, gapped or mismatched-cursor evidence leaves the outcome blocked. R250 direct-transport and lifecycle regressions cover these cases. This is a client-side evidence-binding contract, not proof of server-side request idempotency, POST acceptance or live match chronology.

## Staged rollback contract (R459)

R459 can pin a candidate release and a distinct prior release using the Engine, policy, WPR and config SHA-256 set. Its rollback-manifest verifier now accepts only the canonical six-step procedure and exact order: engage the kill switch, stop pollers, restore the previous hash set, verify those hashes, run offline health/shadow smoke checks, and keep live action submission disabled pending R461 authorization. Candidate/previous identity comparison is field-based after hash normalization; object-key insertion order cannot make an identical release appear distinct.

The maintained R459 self-test is included in the action/runtime contract suite. Negative tests reject a procedure that skips kill-switch engagement, reorders steps, or identifies the candidate release as its own rollback target even when JSON object key order differs. This validates a staged rollback *manifest*, not execution of a production rollback. R459 still has no kill-switch release operation; the production submission hard lock remains disabled and R461 Gate E is the only separate activation authority.

## Limits

- UI button availability is not a complete server legal-action list.
- Spectator-visible roster fields are not private actor inventory.
- Event logs are only complete for their verified cursor interval.
- Current display effects and aggregate shields do not necessarily carry source owner, independent layer identity or scheduler expiry.
- Historical R508 behavior and reconstructed skill catalogues are not current rules authority.
- A synthetic canary proves only its tested behavior and exact assumptions.


## Current-client roster effects versus the Engine modifier ledger

The R244 normalized observation projection may retain the page roster's `teams.{side}.players_by_num.*.effects` array (the bounded `key`, `kind`, `label`, `turns` and `value` display fields) for UI/diagnostic use. This does **not** establish the semantics needed by the Engine's internal `unit.effects` contract. The native R244-to-Engine bridge therefore preserves only `effectsFieldPresent` / `effectsFieldState` metadata and initializes the Engine-owned `effects` ledger to an empty array; it does not copy page effect records into that ledger.

The Engine uses `unit.effects` as mutable simulator-owned status state: modifier helpers expect internal numeric `multiplier` records for keys such as `damage_taken` and `outgoing_damage`, combat branches inspect explicit `buff` / `debuff` flags, and owner/action-turn transitions advance internal `turns` clocks. A page observation with the same key or label is not a validated internal modifier, and its display `value` is not an established multiplier, owner, applier or expiry clock. Keeping the two arrays separate prevents an unverified source record from changing candidate calculations or being decremented as if it were an Engine-created effect.

The normalized page observation remains available outside the native Engine input. This is a conservative boundary, not a claim that the game has no active effects. Any future promotion requires a versioned source-backed mapping for the exact effect kind, value, ownership and clock, with independent positive/negative/boundary tests. Until then, unsupported or ambiguous client effects do not enter Engine mechanics.


## Historical turn, actor and cursor evidence

The pinned historical turns family has 492,520 rows but its perspective remains unknown. In particular, historical `d.myTurn`, `d.turn.key`, `d.turn.side` and numeric `d.t` are not interchangeable with current page-account turn ownership, a verified actor binding or a UTC clock. The 42,296 raw snapshots do stratify into 56 player-perspective and 42,240 spectator-perspective rows; the corresponding `me.skills`, alive and permission observations are context-specific and must not be pooled across viewers. Historical `d.logId` and `d.state.last_log_id` are cursor candidates only: their values are not correlated in the sanitized aggregate and neither is proved identical to the current response's `new_logs[].id` protocol. See [the turn/actor/roster/cursor evidence crosswalk](PLAN07_TURN_ACTOR_ROSTER_CROSSWALK.md) for denominators, exact code/test references and unresolved limits. The modeled R244/R245/R246 gates remain authoritative only as repository contract behavior pending current-client verification; do not relax them using historical marginals.


## Current target-domain completeness and skill-local quarantine

The current R244-to-R423 target provider preserves HP source presence and wire type during native-ID/battle-key roster reconciliation. Numeric JSON values are recorded as `number_zero` or `number_positive`; numeric strings, booleans, null, own-property `undefined`, and genuinely absent fields retain distinct source states even when R244 keeps a normalized numeric display projection. Only an explicit JSON-number HP value can establish target-domain life state. A coercible non-number value may remain comparable to the normalized same-response roster for reconciliation, but R423 returns `status: unresolved` with `targetSideLifeState` when that row is in the actual target-side partition. Unknown HP is never coerced to zero or promoted from a display projection. Before R423 returns `complete: true`, every non-vacant combatant in the actual target-side partition must have an explicit boolean `alive`, JSON-number `hp` that is finite and nonnegative, and consistent `alive === (hp > 0)` state. R244 also preserves the raw `alive` flag representation: only JSON booleans and exact numeric 0/1 are established encodings (`boolean_true`, `boolean_false`, `number_zero`, `number_one`). Truthy strings (including `"false"`), numeric values other than 0/1, missing/null and malformed encodings cannot establish target-domain completeness, even though the normalized `Boolean(raw.alive)` projection remains available for page-compatible reconciliation. Unknown or nonnumeric HP in that relevant partition remains unresolved; unknown HP outside an attack's target-side partition does not make the attack's candidate set incomplete. Self-target Heal has an actor-only target domain, and same-side non-actor rows are excluded as `not_self_target`, not mislabeled as defeated.

R244 also preserves the JSON wire type of the current viewer's `advanced_resource` and `advanced_resource_max` on the native roster. The normalized numeric projection remains available for diagnostics, but R385 resource-readiness and `readAdvancedResource()` require an explicit numeric source state before using a live balance or maximum. A Boolean, numeric string, empty/nonempty array, or other coercible value cannot become a meter balance merely through `Number(value)`; missing/null/undefined remain distinct unknown states. A maximum must be an explicit positive JSON number when a resource transition consumes it. Offline/simulator actors without browser source provenance retain their existing numeric contract. This closes source-type loss at the shared R244 boundary rather than duplicating parsing in each action family.

The native catalog treats incomplete Revive recipient state as a skill-local unresolved disposition. Missing/inconsistent same-side `alive`/`hp`, or missing/non-finite/nonpositive defeated-recipient `maxHP` / missing or invalid `shield`, quarantines Revive with explicit unresolved inputs while independently validated sibling actions remain available. For R244 current-viewer rows, the normalized numeric projections for `hp_max` and `shield` are not sufficient: Revive also requires original JSON-number source states (`number_positive` for `hp_max`; `number_zero` or `number_positive` for `shield`). Numeric strings, booleans and coercible arrays therefore remain unresolved even when their compatibility projections look numeric. Offline/simulator actors without the R244 HP source-state marker (including callers that carry only unrelated token provenance) retain the established in-memory numeric contract. It does not abort the whole legal-action provider or invent recipient state.

These are current repository contract semantics with synthetic R250/R423 regressions, not proof of live server authorization or historic formula parity. The original R244 source projection, current turn/side/actor gates, explicit target descriptor, native identity binding and final server acceptance boundary remain in force. See `current_viewer_target_provider_r423.js`, `native_action_catalog.js` and `game-client-action-transport-r250-contract.cjs`; current-client behavior remains subject to authenticated evidence and production submission remains locked.

## Historical target and match-result evidence

The sanitized corpus exposes candidate target fields in match/turn/raw skill descriptors and combat logs, plus match-summary result/winner and raw snapshot winner-side fields. These observations do not establish a target-type translation or a current terminal-result encoding. Current R244/R245 target selection must continue to use the authenticated live skill descriptor, complete current roster, explicit target type, native-ID-to-battle-key mapping, and side/life checks; historical labels do not replace these gates.

The terminal predicate `src/core/terminal_state.js::evaluateTerminalState()` is **not** wired into the ordinary `src/core/engine.js` exchange path. It is consumed by the bounded R173 complete-branch simulator and `runEngineSelfPlayMatch()` in `src/strategy/strategic_counterfactual_runner_research173.js`; the adjacent `resolveKnownTerminalOutcome()` gate requires a literal terminal/known-outcome tuple and rejects simultaneous elimination or missing/contradictory outcomes. A captured draw is explicit: the predicate returns `winnerSide: null`, `draw: true`, `reason: 'captured_match_draw'`, and R173 normalizes that tuple to `winnerSide: 'draw'` only after validating the reason and complete tuple. Simulated R173 branches currently derive terminal state from validated ally/enemy elimination; this is a bounded research-simulator contract, not a live-client adapter or a full game-rules proof. R244 exposes `match.ended` and a string `match.winnerSide`, but no evidence maps historical result/winner strings to the predicate's canonical input or proves a current-client draw encoding. See [the target and result crosswalk](PLAN07_TARGET_RESULT_CROSSWALK.md) for family denominators and exact limitations. No historical result strings or target values are published, and production submission remains locked.
## Historical viewer skill-descriptor crosswalk

The accepted [#383 viewer skill-descriptor crosswalk](PLAN07_SKILL_DESCRIPTOR_CROSSWALK.md) reconciles the historical `d.state.me.skills[]` family to the maintained R244/R420/R385/R245 adapter surfaces and the registered R250/R420 regression. The accepted aggregate-only receipt contains 42,296 raw snapshot rows: 56 player-perspective rows with 448 descriptor objects across eight name-only historical labels, and 42,240 spectator-perspective rows with empty `me.skills`. The 448 objects expose 21 observed member paths; the family table's 22 paths includes the array/container path and must not be mistaken for 22 descriptor members.

The crosswalk distinguishes the decision-critical current-response fields (`id`, `name`, `target`, `cost`, `resource_cost`, and `requires_full_resource`) from metadata preserved for traceability only. R244 retains source presence and normalized inventory data; R420 preserves the full raw descriptor and typed metadata binding; R245 resolves a selected action to exactly one live descriptor from that same response; R385 uses explicit same-response resource and full-resource state. The synthetic R250/R420 regression checks the 21-field rich descriptor and explicit-zero behavior; metadata-only members do not create candidates or change formulas.

Historical IDs remain separate identity domains: raw `me.skills[].id` is a nonempty string, while event `d.details.skill.id` is numeric, and no join is available. Name matches against the reference skill book are not stable identity or authenticated loadout evidence. Historical cost values do not authorize requests or establish a cost equation, and the separate historical `full` flag is not proven equivalent to `requires_full_resource`. The 56/42,240 perspective split does not identify an account owner or turn permission. Current decision authority still requires the exact authenticated current response and all existing actor/turn/target/cost checks; the action endpoint remains the final acceptance authority.

The owner-supplied manual DevTools receipt from [issue #329](https://github.com/AEG-1/veyra-model/issues/329), accepted for Plan 07 §10 item 1 through [#490](https://github.com/AEG-1/veyra-model/issues/490) and [PR #503](https://github.com/AEG-1/veyra-model/pull/503), names only a bounded subset of current-page descriptor fields and provides logged-in GET-only page/script/state-shape evidence. It is not a credentialed Actions capture, action-protocol capture, or release-equivalent runtime validation and does not establish the omitted advanced metadata. This crosswalk adds no raw values or identifiers, performs no Parquet reread, does not validate action submission or server acceptance, and grants no production authorization.


## Historical shield and damage-application support boundary

Eleven historical formula leaves related by name to shield rates/layers and generic damage application are now accounted for with per-path standalone-log, raw player/spectator parent and nested-occurrence denominators. Current helpers distinguish aggregate shield from source-owned layers, block damage when multiple positive sources have no established absorption priority, and expose separate input/blocked/post-shield/HP-dealt/net-HP-delta fields. The historical names do not prove layer identity, rate basis, ignore-shield boolean semantics or a same-event transaction mapping. See [the 11-field shield/damage support crosswalk](PLAN07_FORMULA_SHIELD_DAMAGE_SUPPORT.md); synthetic tests pin current helper boundaries only, not historical parity.

## Per-path attack and exchange formula support

The historical 192-leaf formula inventory has been refined for a bounded 43-field attack/defense/exchange subset. These 43 paths have exact current-response projections in R246 and a new synthetic contract, while the Engine has broader deterministic attack/defense calculations but no demonstrated one-to-one historical field/equation binding. The new crosswalk distinguishes observation support from arithmetic support and keeps historical formula equivalence unverified. See [the 43-path attack/exchange support classification](PLAN07_FORMULA_ATTACK_EXCHANGE_SUPPORT.md). This work does not infer any value-level historical parity or relax current action/cursor gates.


## Per-path damage-resolution formula support

A second bounded support classification now covers the 31 historical formula leaves mapped by R246 `RESOLUTION_FIELDS`. All 31 are directly projected as current attack-response observations; the Engine provides direct calculator inputs for 12, stage-output analogues for two, critical trigger/resolver and damage-transaction paths for 12, and five fields remain ambiguous or without a direct calculator mapping. This does not establish historical arithmetic or event parity. See [the 31-field resolution-stage support crosswalk](PLAN07_FORMULA_RESOLUTION_SUPPORT.md).


## Per-path armor-penetration formula support

Six historical leaves now have an explicit support classification. Three ignored core/equipment/pet channel values have diagnostic analogues in `armorChannels()`, the total percentage and Back Stab base remain candidate scalar/input correspondences, and the sparse true-critical penetration field has no current Engine consumer. The current model's penetration scalar affects the retaliation stage, while the ignored-channel breakdown is returned diagnostically and does not feed target-side damage. This asymmetry is regression-tested and is not asserted to match the historical server rule. See [the six-field armor-penetration crosswalk](PLAN07_FORMULA_ARMOR_PENETRATION_SUPPORT.md).



## Per-path cost, advanced-resource and cooldown evidence

Twelve historical scalar leaves now have a separate path-level accounting: four skill-cost candidates, five resource transition candidates, and the free-token, cooldown and solo-rate paths. The crosswalk keeps the current skill book, the separate 2026-11-06 cost-reference cohort, same-response R245 `me.skills` descriptor evidence, explicit native token ledgers and advanced-resource replay separate. It does not infer a per-event skill-cost equation, same-row advanced-resource tuple, numeric `free_token_chance` probability, general owner-turn cooldown or solo multiplier. See [the 12-path cost/resource/cooldown support crosswalk](PLAN07_FORMULA_COST_RESOURCE_COOLDOWN_SUPPORT.md). The dedicated regression exercises current helper/transition contracts and raw-only R246 preservation; historical value parity remains unverified.

## Historical healing and Revive support boundary

Thirteen historical formula leaves related by name to healing/Revive are now accounted for with separate standalone-log, raw snapshot parent, viewer-context and nested-occurrence denominators. They remain raw R246 observations rather than typed mechanics: current Heal, passive-heal and Revive helpers have explicit state/rate/amount contracts, but no historical row/event join establishes a field-to-argument or field-to-output mapping. This subset excludes the separately owned Poison healing-reduction/effect paths. See [the 13-field healing/Revive support crosswalk](PLAN07_FORMULA_HEALING_REVIVE_SUPPORT.md). Synthetic tests cover current helper/transition boundaries only; historical value parity remains unverified.

## Historical raw roster-member and embedded-event crosswalks

The accepted aggregate-only raw evidence has now been reconciled into two bounded path-to-contract crosswalks. The [#394 roster-member crosswalk](PLAN07_RAW_ROSTER_MEMBER_CROSSWALK.md) accounts for 17 named non-effect leaves and one collapsed dynamic member on both ally and enemy roster objects across 42,296 raw snapshots (53,305 ally and 53,263 enemy object occurrences). It maps observed fields to the maintained R244/R246/R385/R423 boundaries where supported, while retaining unmapped members and key distinctions. In particular, the redacted `players_by_num` map key is not proven equal to the separate numeric `.slot` leaf; roster `tokens` are not the viewer's `me.tokens`; aggregate `shield` is not a source-owned shield-layer ledger; and `damage_dealt`, `effect_badge`, `npc_id`, `advanced_class_slug` and the dynamic member remain observational or unmapped. No names, keys or account identifiers are disclosed.

The [#393 embedded actor/target/skill crosswalk](PLAN07_RAW_EVENT_ACTOR_TARGET_SKILL_CROSSWALK.md) separately accounts for `new_logs[].details.actor`, `target` and `skill` path marginals and reconciles the current R246 observation boundary. Typed attack observations require object-valued actor/target/skill/formula details, nonempty keys, and `ally`/`enemy` side values; generic non-attack event context remains permissive. These are current adapter-contract distinctions, not proof that a historical nested object maps to an authenticated viewer, turn owner, unique participant, standalone log row or legal target. Snapshot parent counts and nested occurrences remain separate denominators.

Both crosswalks reuse the accepted sanitized receipt [artifact 16198699041](https://github.com/AEG-1/veyra-model/actions/runs/48128271294/artifacts/16198699041), derived from pinned corpus artifact `16062205690`; neither rereads or reconverts the Parquet corpus. Their completion closes only the two bounded structural/path-to-adapter accounting tasks. Historical value semantics, source-key identity, event chronology, owner binding, formula parity, server authorization and mechanics qualification remain unproven. The broader formula-path/signature census remains open. The bounded historical viewer skill-descriptor field mapping is documented in [the #383 crosswalk](PLAN07_SKILL_DESCRIPTOR_CROSSWALK.md), but historical/current descriptor-ID joins, value semantics, authenticated inventory equivalence, and action authorization remain unproven; production submission and activation remain disabled.
