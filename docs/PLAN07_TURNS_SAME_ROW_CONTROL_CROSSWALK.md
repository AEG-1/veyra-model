# Plan 07 same-row turns and roster control crosswalk

## Accepted source and analysis receipt

This is an aggregate-only historical turns-family cross-tab. It checks whether the current turn key resolves into the roster embedded in the same source row, and measures co-occurrence of turn/viewer/roster state fields. It is not authenticated current-client evidence, owner/permission evidence, chronology validation or WPR qualification.

- Pinned corpus artifact: `16062205690`, source run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681)
- Source archive SHA-256: `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`
- Parser manifest SHA-256: `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`
- Turns Parquet: 492,520 rows; 41,821,980 bytes; SHA-256 `86554db187c9b38ea24d0348680992c9b6e5791cabda1788ace62c7c5e62e650`
- Initial v1 analyzer code SHA-256: `c84562eefadc9e32c24c01d895b22b67b40f490b87b621e8cdbc09559e983b08` (superseded by the v2 field-name clarification described in the #378 PR discussion).
- Exact PR-head pinned-analysis run: [#48134716227](https://github.com/AEG-1/veyra-model/actions/runs/48134716227), head `eb6089dd8d578d7c273bdb3dfb7b28e9b5ab015f`
- Exact PR-head Engine validation: [#48134716279](https://github.com/AEG-1/veyra-model/actions/runs/48134716279), same head
- Aggregate-only output: artifact `16202591541` (`veyra-pinned-turns-same-row-control`), ZIP SHA-256 `5e4cbbb46d6713cee63072d5908fa2bb7ac50d89488cba7dee29698fcc385f7c`, 3,784 bytes

The analysis reuses the existing one-download workflow. It reads only the pinned `turns` Parquet family; no re-conversion or second download occurred.

## Same-row turn-key to roster binding

| Same-row check | Rows | Denominator |
|---|---:|---:|
| Nonempty `d.turn.key` resolves to exactly one `d.units[].key` | 486,416 | 492,520 |
| Turn key unavailable because it is empty | 6,104 | 492,520 |
| Unique key matches with same allowlisted side | 486,416 | 486,416 assessed |
| Unique key matches with same numeric slot | 486,416 | 486,416 assessed |
| Missing, duplicate or unmatched roster key among nonempty turn keys | 0 | 486,416 |
| Malformed roster unit items | 0 | 1,565,410 unit occurrences |

All 486,416 rows with a nonempty turn key resolve uniquely inside the same row's nonempty roster. In those rows, the turn side and numeric slot equal the matched roster unit's side and slot. The remaining 6,104 rows have an empty turn key; their turn side is empty and slot/seconds-left are zero, so side/slot agreement is not assessed for them. The equality is a within-row structural observation only; it does not prove authenticated actor identity or an authorized current turn.

## Turn/viewer state marginals and same-row co-occurrence

| Field/state | Rows | Denominator |
|---|---:|---:|
| `d.myTurn = true` | 127 | 492,520 |
| `d.myTurn = false` | 492,393 | 492,520 |
| `d.me.alive = true` | 668 | 492,520 |
| `d.me.alive = false` | 491,852 | 492,520 |
| `d.me.skills` nonempty array | 672 | 492,520 |
| `d.me.skills` empty array | 491,848 | 492,520 |
| `d.turn.key` nonempty string | 486,416 | 492,520 |
| `d.turn.key` empty string | 6,104 | 492,520 |
| `d.turn.side = ally` | 277,901 | 492,520 |
| `d.turn.side = enemy` | 208,515 | 492,520 |
| `d.turn.side` empty string | 6,104 | 492,520 |
| `d.turn.slot` positive number | 486,416 | 492,520 |
| `d.turn.slot = 0` | 6,104 | 492,520 |
| `d.turn.secondsLeft` positive number | 484,578 | 492,520 |
| `d.turn.secondsLeft = 0` | 7,942 | 492,520 |

**Important interpretation warning:** all 127 rows with `myTurn=true` also have `me.alive=true`, a nonempty `me.skills` array, a uniquely matched roster key, and `turn.side=enemy`. The turns-family perspective is unknown. This makes it unsafe to treat `myTurn` as an assertion that the controlled account owns the current turn. The 541 rows with `me.alive=true`, nonempty skills and `myTurn=false` also show that the inventory's presence is not equivalent to current-turn status. These are historical tuple observations, not semantics or permission.

The cross-tab has 14 distinct sanitized state tuples. Their counts sum to all 492,520 turns rows. Every field-state count, row-presence/absence denominator, roster status, side/slot agreement and roster-side count bucket independently reconciles to 492,520.

## Roster and transient match/turn-key-value cardinality

- Total nested `d.units[]` object occurrences: 1,565,410.
- The per-row ally-side unit-count marginal is one on 419,842 rows and two-to-five on 72,678 rows. The enemy-side marginal has the same counts; the receipt stores these distributions independently and does not establish same-row pairing between them.
- No unit-side value outside the allowlisted `ally`/`enemy` set or malformed unit item was observed in this scan.
- 12,028 distinct `d.matchId` grouping keys were counted transiently; all 492,520 rows had a valid grouping key.
- 2,750 distinct nonempty literal `d.turn.key` string values across the corpus were counted transiently.
- 11,152 match groups contain multiple distinct `d.turn.key` string values.
- Across 486,416 rows with match-key candidate, finite numeric `turnNo` and nonempty `d.turn.key`, all 486,416 `(matchId, turnNo, turn.key)` tuples are distinct; no duplicate tuple group or `(matchId, turnNo)` group with multiple distinct turn-key values was observed.

Match identifiers and literal turn-key strings are discarded after aggregation. No raw key, identifier hash, participant/account value or row-level event sequence is emitted. The groupings do not prove cross-family joins, timestamp ordering or stable identity beyond the source row.

## Companion source-row progression census

The [turn/actor-state source-row progression crosswalk](PLAN07_TURN_CHRONOLOGY_CROSSWALK.md) is a separate aggregate-only analysis of adjacent rows within exact nonempty-string `d.matchId` groups in original Parquet iteration order. It adds state-preserving `d.turnNo`, `d.turn.secondsLeft`, `d.turn.key` and `d.myTurn` transition categories plus bounded per-match aggregate flags. Turn-key comparisons expose equality/change only, never keys; `myTurn` remains an unknown-perspective boolean. It is run by the same one-download pinned-analysis workflow; it does not modify this same-row roster receipt or infer chronology, clock semantics, countdown/reset behavior, actor ownership or turn legality. The aggregate artifact is generated by the pinned-data job, not by this documentation-only reference.

## Interpretation limits and next work

- The turns family perspective is unknown. `myTurn` is not treated as the controlled account's turn, and `me` is not joined to a named account.
- Turn-key/roster equality is a same-row structural relationship; it does not establish authenticated actor identity, owner binding, server permission, action eligibility or request acceptance.
- `turnNo`, `slot`, `secondsLeft` and numeric `d.t` semantics remain unverified. The existing classifier found no supported cursor candidate paths; no cursor, timestamp unit, timezone or event order is inferred.
- No row-level joins to raw snapshots, logs, match summaries, accounts or participants were made. The separate turns/raw match-group receipt reports exact-typed d.matchId group overlap only; it does not link turn rows to snapshots or actors.
- This is not WPR fit evidence, does not create holdouts, and does not change `not_fit_shared_root_ancestry_unverified`.
- Continue the broader #252 actor/roster chronology and mechanic-bearing path/signature census. This cross-tab closes only the bounded same-row turn/roster structural slice.
- Production submission and activation remain disabled.
