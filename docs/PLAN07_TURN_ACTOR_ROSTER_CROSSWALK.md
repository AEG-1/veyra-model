# Plan 07 — turn, actor, roster and cursor evidence crosswalk

**Status:** bounded historical evidence-to-contract/code/test crosswalk. It is not current-client capture, cursor-protocol validation, a complete mechanics census, server-legality proof or qualification.

## Inputs and accounting boundary

This review reuses the already-published sanitized artifacts from source run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681):

- Coverage manifest: artifact `16062205698`; manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`.
- Sanitized source-content review: artifact `16086910996`; SHA-256 `6bd9e985448b8ef036ef4fbdefd9c8e04b9ef3e1079133562409dc7a299720ec`.
- Source archive validation receipt: 20 members/shards, 7,581,330 valid rows, no blank or malformed rows.

No Parquet rows were fetched, no raw source values or identifiers were reproduced, and no conversion was repeated for this crosswalk. Counts below retain their family and context denominators. Field-path overlap is not a row-level join, and equal marginals do not establish co-occurrence.

## Historical turn snapshots

The `turns` family has **492,520 rows**. The published classifier leaves perspective unknown and reports no version or match-mode value. The following are bounded observations:

| Path / observation | Count | Interpretation boundary |
|---|---:|---|
| `d.t` numeric | 492,520 / 492,520 | Timestamp candidate only; epoch, unit, timezone and ordering are unverified. |
| `d.matchId` present | 492,520 / 492,520 | Same path name in other families is not a proven identifier join. |
| `d.myTurn` true / false | 127 / 492,393 | Marginal boolean in an unknown-perspective family; not proof of the controlled account's turn. |
| `d.turnNo` nonzero numeric | 492,520 / 492,520 | A turn-number candidate; does not independently establish event chronology or actor ownership. |
| `d.turn.key` nonempty / empty | 486,416 / 6,104 | Actor-key candidate; equal counts with other fields do not prove same-row co-occurrence. |
| `d.turn.side` nonempty / empty | 486,416 / 6,104 | Side candidate, not account/permission authority. |
| `d.turn.slot` nonzero / zero | 486,416 / 6,104 | Preserve explicit zero separately from missing. |
| `d.turn.secondsLeft` nonzero / zero | 484,578 / 7,942 | Preserve explicit zero; units and client/server meaning are not established. |
| `d.me.alive` true / false | 668 / 491,852 | Marginal state only; no same-row cross-tab with `myTurn` or inventory. |
| `d.me.skills` nonempty / empty | 672 / 491,848 | The family perspective is unknown; do not attribute these inventories to the decision-making account. |

Other paths including `d.turn.{name,userId}`, `d.me.{res,resMax,tokens}` and `d.units[].side` are present in the published family coverage. Their presence does not establish a complete roster, an authenticated actor binding or the meanings of client fallbacks.

## Same-row turn/roster cross-tab — full pinned turns family

The initial table above showed only marginal counts. This bounded follow-up computes same-row co-occurrence and transient match/actor grouping with `scripts/historical_pvp_corpus/summarize_turns_same_row_control.py`, registered in the existing single-download workflow. It reads the already-pinned `turns` Parquet family; no conversion or new source artifact was produced.

- Source Parquet artifact: [`16062205690`](https://github.com/AEG-1/veyra-model/actions/runs/47816824681/artifacts/16062205690), source run [`47816824681`](https://github.com/AEG-1/veyra-model/actions/runs/47816824681).
- Turns file: 492,520 rows, 41,821,980 bytes, SHA-256 `86554db187c9b38ea24d0348680992c9b6e5791cabda1788ace62c7c5e62e650`. Source archive SHA-256: `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`; parser manifest SHA-256 remains `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`.
- Exact analysis head: [PR #378](https://github.com/AEG-1/veyra-model/pull/378), `eb6089dd8d578d7c273bdb3dfb7b28e9b5ab015f`; full-corpus run [`48134716227`](https://github.com/AEG-1/veyra-model/actions/runs/48134716227), aggregate-only receipt [`16202591541`](https://github.com/AEG-1/veyra-model/actions/runs/48134716227/artifacts/16202591541). The run reported 14 sanitized state tuples. The accompanying synthetic cross-tab tests and modular Engine validation both passed.

The source states and denominators are:

| Field | Observed states (rows / 492,520) |
|---|---|
| `d.myTurn` | boolean false 492,393; boolean true 127 |
| `d.me.alive` | boolean false 491,852; boolean true 668 |
| `d.turn.key` | nonempty string 486,416; empty string 6,104 |
| `d.turn.side` | ally 277,901; enemy 208,515; empty 6,104 |
| `d.turn.slot` | positive number 486,416; explicit zero 6,104 |
| `d.turn.secondsLeft` | positive number 484,578; explicit zero 7,942 |
| `d.me.skills` | empty array 491,848; nonempty array 672 |
| `d.units` | nonempty array 492,520 |

All eight paths are present on every row in this family; the state distinctions above preserve empty strings and numeric zero rather than treating them as missing. No null or malformed-type states occurred in this particular pinned family slice.

Same-row roster reconciliation:

| Check | Rows | Interpretation |
|---|---:|---|
| Nonempty `d.turn.key` matched exactly one `d.units[].key` | 486,416 | Unique same-row roster match |
| Turn key unavailable (empty string) | 6,104 | Lookup not attempted; side/slot comparison not assessed |
| Turn side equals the uniquely matched unit side | 486,416 | No mismatch observed |
| Turn slot equals the uniquely matched unit slot | 486,416 | No mismatch observed |
| `d.myTurn=true` with unique roster match | 127 | All 127 also have `d.me.alive=true` in the same row |
| `d.myTurn=false` with unique roster match | 486,289 | Historical boolean state only |

No duplicate roster-key match, missing roster-key match, side mismatch, or slot mismatch was observed. The 14 sanitized tuple cells account for all 492,520 rows; this is a same-row cross-tab, not a cross-family join.

Transient-only grouping adds bounded structural counts: all 492,520 rows had a valid match-key candidate; 12,028 distinct match-key candidates and 2,750 distinct turn-actor-key candidates were observed. 11,152 match-key groups contained multiple distinct actor-key candidates. For 486,416 rows with match, actor and finite turn-number candidates, the analyzer found 486,416 distinct `(match, turn number, actor)` tuples, no duplicate tuple groups, and no `(match, turn number)` group with multiple actor keys. These values and keys are not emitted; they are held only in memory to calculate counts.

**Interpretation boundary:** the turns-family perspective remains unknown. The 127 `myTurn=true` rows therefore do not establish the authenticated owner's turn, actor authority, team permission, or legal action availability. Same-row key/side/slot agreement is a structural observation, not proof of server semantics or action acceptance. Match/turn identifiers were not joined to raw, log or match-family rows. `turnNo`, `slot`, `secondsLeft`, `myTurn` and timestamp `d.t` remain semantically unverified; no chronology, clock, cursor protocol, WPR split or authorization conclusion is inferred. The aggregate receipt contains counts and fixed state labels only, never raw values, IDs, names or hashes of identifiers.

## Raw-state snapshots and viewer perspective

The `raw` family has **42,296 rows** and is stratified by the published viewer context:

| Observation | Player perspective | Spectator perspective |
|---|---:|---:|
| Snapshot rows | 56 | 42,240 |
| `viewer.is_spectator` | false on 56 | true on 42,240 |
| `viewer.side` | ally 1 / enemy 55 | spectator 42,240 |
| `me.in_match` | true on 56 | false on 42,240 |
| `me.alive` | true 41 / false 15 | false on 42,240 |
| `me.skills` | nonempty on 56 | empty on 42,240 |
| `viewer.can_act` | true 1 / false 55 | false on 42,240 |
| `viewer.can_toggle_auto` | true 1 / false 55 | false on 42,240 |
| `viewer.is_party_leader` | true 19 / false 37 | true 2,738 / false 39,502 |

The player/spectator split is established within these raw classifier contexts. It does not identify an account owner, establish a match join to the turn family, or prove that a turn snapshot belongs to the same viewer. The table above reports marginal counts only. Separate exact same-row evidence is recorded in [PR #325](https://github.com/AEG-1/veyra-model/pull/325) (aggregate artifact `16171333997`): exactly one player/ally snapshot has both `can_act=true` and `can_toggle_auto=true`; the other 42,295 snapshots have both false. The [automation-setting cross-tab](PLAN07_AUTOPLAY_CONTROL_CROSSWALK.md), integrated by [PR #331](https://github.com/AEG-1/veyra-model/pull/331) (aggregate artifact `16173518556`), further shows that all 2,282 `party_auto_play=true` rows have `is_party_leader=true` while `can_toggle_auto=false`; `match.auto_play=true` also occurs in 13,354 spectator snapshots. These are same-row historical observations only: they do not establish owner identity, match/turn joins, who set a setting, server permission or authorization. Leadership, action-control and autoplay remain distinct facts. The published `match.fully_player_controlled` observation is false on all 42,296 raw rows; it must not be substituted for any of those individual flags.

Raw-log presence is also context-skewed: `d.state.new_logs` is present on 14 player snapshots and 12,121 spectator snapshots. The nested `details.skill` descriptor occurs in 11 and 9,382 rows respectively; nested `details.formula.effect` occurs in 11 and 8,310. These are parent snapshot-row counts, not total event counts and not evidence that a turn snapshot shares the same actor or cursor interval.

## Cursor and timestamp candidates

| Family | Candidate | Observed presence | What remains unproved |
|---|---|---:|---|
| Logs | `d.logId` numeric | 7,016,751 / 7,016,751 | Equality to the live response's `new_logs[].id`, per-match ordering, density, monotonicity or inclusivity. |
| Raw | `d.state.last_log_id` numeric | 42,296 / 42,296 | Equality to a log ID, high-water-mark semantics, reset/wrap behavior or snapshot boundary. |
| Turns / matches / misc | Enumerated cursor candidates | No candidate path | No historical cursor join is available from these families. |
| Logs and matches | `d.src` nonempty string | 7,016,751 / 7,016,751 logs; 29,756 / 29,756 matches | Raw values are not published; no source-value join is proved. |
| Raw | `d.src` present | 30,161 / 42,296 | No source label or match linkage is emitted; 12,135 rows lack the path. |

The modeled R245 submission contract requires the exact original GET `since_log_id` to be passed explicitly through the direct transport boundary. The response's `last_log_id` remains a separate end/POST cursor and is never substituted when the request cursor is absent; explicit zero is valid, while missing, blank, malformed, negative or fractional cursors fail closed. This hardens repository-side request provenance only. It does not establish that historical `d.logId` or `d.state.last_log_id` matches the current endpoint protocol.

Numeric `d.t` occurs on every turn, raw and log row and on five of seven misc rows; units/epoch/timezone are unverified. String `d.dt` occurs on every log row and is timezone-naive/unverified. Nested `d.state.new_logs[].datetime` occurs in 12,135 raw parent rows (455,233 nested observations); the parent-row and nested-occurrence denominators must not be merged. No UTC conversion, timestamp sort, elapsed-time calculation or shared clock is justified.

Although `d.matchId` is present across logs, turns, raw and match summaries, the sanitized artifacts do not emit the values or a cross-family join receipt. This is schema-path overlap, not demonstrated row identity.

## Maintained contract and implementation crosswalk

| Concern | Maintained path | What the implementation does | Limit |
|---|---|---|---|
| Viewer/turn binding | `runtime/adapters/game_client_state_adapter_research244.js` — `normalizeGameClientBattleState` | Requires boolean `match.ended`, `me.in_match` and `me.alive`; retains `me.user_id`, `turn.user_id`, `turn.side` and `turn.key`; compares `turn.user_id` to page `USER_ID` with strict JavaScript equality; verifies the current turn key exists in the viewer-side roster and that its life state agrees with `me.alive`. | A modeled adapter contract, not a fresh current-client receipt. Historical `d.myTurn` does not replace these current response bindings. |
| Current inventory binding | Same R244 module — `createGameClientRuntimeSkillInventoryProvider` | Requires explicit actor ID, page/account ID and battle-key mappings and checks that page `USER_ID` matches `me.user_id`; binds `me.skills` only to the living current account turn owner. | This does not authenticate historical turn inventories or provide hidden teammate/opponent inventories. |
| Leadership and UI flags | R244 and `runtime/adapters/game_client_action_transport_research245.js` | Keeps `viewer.is_party_leader`, `viewer.can_act`, `viewer.can_toggle_auto` and `match.auto_play` distinct. Exact boolean leader status is required for team action eligibility; UI/permission/autoplay flags are not substituted for turn identity. | The historical marginals do not establish the server permission contract for shared-team controls. |
| Independent action preflight | R245 — `currentManualTurn` and request builder | Rechecks match identity, page/account identity, strict turn-owner identity, side, membership, alive status, team leadership and optional expected turn number before request construction. The action endpoint response remains the final acceptance authority. | Passing synthetic preflight tests is not server acceptance or production qualification. |
| Response cursor | `runtime/adapters/game_client_log_observation_research246.js`; R245 `requireContiguousResponseLogCursorResearch245` | Checks the exact requested cursor against the response batch; requires valid, increasing returned log IDs and a consistent `last_log_id`; a gap blocks Engine evaluation and cursor advancement. | This is a conservative modeled live-response protocol. Historical `d.logId` is not proved identical to live `new_logs[].id`, and historical aggregates cannot validate its sequence semantics. |
| Native scheduler root | `src/core/turn_scheduler.js` — `currentActorIdFromSnapshot`, `createInterleavedTurnProvider` | Reads an explicit `turn.key` actor candidate and requires a declared initial actor; it does not silently choose the first roster position. Interleaved initiative order is explicitly documented as a candidate, not a complete scheduler. | The historical turns family has unknown perspective; it cannot validate the actor identity of current offline roots. |
| Fixed roster positions | `src/core/roster_slots.js` — `buildFiveSlotCombatModel` | Requires unique IDs, explicit side and positive position; pads missing slots with explicit inert vacant records. | `d.units[].side` presence is not proof of full or correctly positioned historical rosters. |

## Existing regression evidence

- `tests/game-client-action-transport-r250-contract.cjs` uses synthetic battle payloads to test strict actor-state booleans, exact turn-user identity, side and match identity, team-leader handling, malformed optional viewer flags, target side/life checks, cursor-gap blocking, and the production POST lock. It does not replay historical turns or prove server-side acceptance.
- `tests/offline-scheduler-bound-root-r511.cjs` checks explicit actor/root/phase/cycle binding and the full-roster digest on a Tier 1 synthetic fixture. The receipt explicitly keeps root admission, Tier 0 and qualification disabled.
- `tests/offline-actor-loadout-manifest-r510.cjs` validates actor-bound synthetic loadout assumptions; it does not authenticate a real player inventory.

## Disposition and next evidence

1. **Observed:** the historical turns/raw row counts and raw player-versus-spectator co-occurrence stated above.
2. **Implemented:** modeled account/turn/side/alive/leader gates, full-roster target derivation, explicit scheduler actor roots, and contiguous-response cursor checks.
3. **Regression-tested:** the current adapter/transport and offline scheduler boundaries under synthetic fixtures.
4. **Not established:** historical turn perspective or same-actor joins; a link from `myTurn` to authenticated `me`; timestamp units/epoch/timezone; historical cursor equality/sequence/boundary semantics; shared-team permission semantics; current live client/server legality; historical formula parity; qualification.

The next upgrade requires either a current authenticated source/owner-approved read-only client receipt or a separately authorized value-level analysis that preserves raw identifiers privately and publishes only aggregate relationships. Issue [#152](https://github.com/AEG-1/veyra-model/issues/152) owns current-client capture. This crosswalk does not repeat conversion, change cursor gates, infer a new scheduler rule or promote any historical field to action authority. Production submission remains locked.
