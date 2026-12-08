# Plan 07 — effect-state snapshots and event context crosswalk

**Status:** bounded aggregate evidence and current-adapter observation crosswalk. This is not a historical effect-ID/actor join, status-clock reconstruction, formula parity, live-client capture, or qualification.

## Inputs and denominators

This review reuses the published sanitized coverage manifest from source run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), artifact **16062205698**, and parser v1.0.3. Its pinned manifest SHA-256 is **4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72**. Relevant family denominators:

| Family | Rows | Perspective/version context |
|---|---:|---|
| Turns | 492,520 | All classified as unknown perspective; version absent |
| Raw battle-state snapshots | 42,296 | 56 player-perspective / 42,240 spectator-perspective; version absent |
| Match summaries | 29,756 | Unknown perspective; 0.5.2.0 and 0.5.3.0, solo/team |
| Combat logs | 7,016,751 | Unknown perspective; version absent |

Counts retain each path's row/occurrence semantics. Parent-row presence, map-value occurrences, nested-array observations, and flattened leaf value states are different measures and must not be summed together. No raw rows, labels, effect keys, account IDs or participant names are reproduced; no Parquet reconversion or new source scan was performed.

## Historical turn FX path

| Path | Rows with path / family rows | Flattened path occurrences or leaf categories | Limit |
|---|---:|---|---|
| **d.units[].fx** | 492,520 / 492,520 | 1,565,410 path occurrences; array states: 389,203 empty / 358,366 nonempty | Turn perspective is unknown. Unit/FX element boundaries, identity and clock meanings are not emitted. |
| **d.units[].fx[]** | 358,366 / 492,520 | 358,366 rows with the nested path; nested values are arrays | This is a nested array shape, not a count of distinct effects or an effect identity. |
| **d.units[].fx[][]** | 358,366 / 492,520 | Numeric nonzero 356,666; numeric zero 41,805; empty string 55,711; nonempty string 358,366 | Flattened scalar value-state counts; actual values are withheld. They do not identify a status, application, source, actor or duration. |

The turn family's perspective classifier is unknown for every row. Presence of d.myTurn, unit FX arrays and actor/side candidates does not establish that a row belongs to the authenticated decision-making account or that an FX item belongs to a particular event.

## Raw roster display effects and badges

The raw family contains 42,296 snapshots: 56 player-perspective and 42,240 spectator-perspective. These paths use a redacted roster-map key; no underlying key is published.

| Path | Snapshot rows with path | Flattened map-value occurrences / nested rows | Interpretation |
|---|---:|---:|---|
| **d.state.teams.ally.players_by_num.{redacted_key}.effects** | 42,296 / 42,296 | 53,305 occurrences | Current roster-display array path. |
| **d.state.teams.ally.players_by_num.{redacted_key}.effects[]** | 20,351 / 42,296 | 20,351 nested path rows | Nested effect-object presence; not a distinct-effect count. |
| **d.state.teams.ally.players_by_num.{redacted_key}.effect_badge** | 42,296 / 42,296 | 53,305 occurrences | Display badge observations; labels and values are withheld. |
| **d.state.teams.enemy.players_by_num.{redacted_key}.effects** | 42,296 / 42,296 | 53,263 occurrences | Current roster-display array path. |
| **d.state.teams.enemy.players_by_num.{redacted_key}.effects[]** | 21,306 / 42,296 | 21,306 nested path rows | Nested effect-object presence; not a distinct-effect count. |
| **d.state.teams.enemy.players_by_num.{redacted_key}.effect_badge** | 42,296 / 42,296 | 53,263 occurrences | Display badge observations; labels and values are withheld. |

Both player and spectator snapshots can contain roster effects and badges. Spectator-visible roster display is not a participant's private effect-source ledger. These paths do not expose enough same-row identity and clock information to equate badge strings or generic effect objects to Engine status counters or independent shield sources.

## Match-summary badge observations

| Path | Rows with path / family rows | Occurrences |
|---|---:|---:|
| **d.roster.{redacted_key}.raw.effect_badge** | 29,756 / 29,756 | 75,310 |

Match-summary badge presence is a separate family/context. The sanitized aggregate does not establish a row-level join to raw snapshots, turn units, log events or the current authenticated viewer. Match summaries cannot fill missing actor/effect identity or expiry state.

## Event context in combat logs

| Path | Rows with path / 7,016,751 logs |
|---|---:|
| **d.kind** | 7,016,751 |
| **d.details.kind** | 4,062,165 |
| **d.details.actor**, **.key**, **.name** | 4,062,165 each |
| **d.details.actor.side** | 932,573 |
| **d.details.actor.hp_before**, **.hp_after** | 1,485,905 each |
| **d.details.actor.shield_before**, **.shield_after** | 1,457,995 each |
| **d.details.target**, **.key**, **.name** | 1,929,142 each |
| **d.details.target.side** | 932,573 |
| **d.details.target.hp_before**, **.hp_after** | 1,301,897 each |
| **d.details.target.shield_before**, **.shield_after** | 1,221,084 each |

These are independent field-path marginals within the log family. They do not prove that actor/target side, HP/shield observations, d.units[].fx, raw roster effects, or match badge fields co-occur in the same match/turn/actor/effect. No source-version or event-time join is inferred.

## Maintained code and test crosswalk

| Surface | Current behavior | Boundary |
|---|---|---|
| **runtime/adapters/game_client_state_adapter_research244.js — normalizeClientUnitMap** | Projects each current roster entry's effects[] display object into key, kind, label, turns and value. This PR adds effectsFieldPresent, effectsSourceType and effectsShapeValid to preserve absent/null/array/malformed-container distinctions without changing the projected effects value. | Shape metadata is observational only. It does not gate actor eligibility, define effect identity, or promote an entry to Engine status state. Existing malformed array entries and invalid numeric turns still fail validation. |
| **runtime/adapters/live_combat_stat_observation_research246.js — normalizeRosterState** | Retains a current response's effects field in a current_roster_display_snapshot, together with match/cursor/turn context and present combat-stat field names. | Aggregate display state is not a source-owned shield ledger, effect applier, expiry scheduler or current combat-stat profile. |
| **R246 — buildDetailedEventObservations** | For current response log kinds passive and status, emits event-scoped effect observations and candidate duration fields, labelled event_application_or_refresh_requires_lifecycle_reducer. It also retains actor/target/skill context when supplied. | Event application/refresh is not the current effect snapshot. The response-batch cursor bounds only the logs returned for that poll. |
| **R246 — buildAttackObservation** | Requires attack actor/target keys and sides and emits exchange-scoped event evidence. | Attack events do not create a general historical join from turn FX or badge labels to a current actor/status owner. |
| **src/core/effects.js and src/core/shield_ledger.js** | Model typed status fields (for example poisonTurns, bleedTurns, burnTurns, stunTurns, frostfireEffects, tauntTurnsRemaining) and source-owned shield layers with explicit validation and unresolved-overlap guards. | No automatic translation from historical FX leaves, roster display effects[], effect_badge, or R246 event snapshots into these typed clocks/layers is justified. |
| **tests/game-client-action-transport-r250-contract.cjs** | This PR adds synthetic tests for absent, null, empty, populated and malformed roster effects containers; null optional fields; coercion of the existing display turns field; invalid entries/turns; input non-mutation; and non-promotion to typed Engine status fields. It also asserts display-shape diagnostics do not alter request eligibility. | Tests validate the modeled R244 adapter contract only; they are not historical event replay or current live-client capture. |
| **Existing Engine regressions** | tests/stun-duration-boundary.cjs, tests/frostfire-state-boundary-r548.cjs and tests/independent-sibling-audit-poison-bloom-r182-r537.cjs cover selected typed status boundaries and state behaviors. | They do not validate a historical FX item or generic display label against the typed Engine representation. |

## Disposition and next evidence

1. **Observed:** family/path presence and the sanitized value-state distributions above.
2. **Implemented:** additive source-presence/type metadata for current roster display effects; existing R246 response observations distinguish current roster snapshots from event application/refresh.
3. **Regression-tested:** synthetic R244 source-shape, projection, validation, non-mutation and non-authorization behavior is added to the existing R250 smoke contract.
4. **Not established:** historical FX value meaning, stable effect identity, actor/applier/recipient mapping, co-occurrence with log events, duration units, expiry clock, stacking/refresh semantics, shield-source ownership, current-client version parity, or server legality.

Promotion of an observed effect into a typed Engine rule requires a privacy-cleared source-linked event with verified actor/applier/recipient identity, pre/post state, exact cursor and owner-turn/action boundary, duration/stack/refresh evidence, and positive/negative/boundary regressions. Until then, keep display effects, event observations and Engine status/layer state distinct. Production submission remains locked.
