# Plan 07 — turn/actor-state source-row progression census

## Purpose and pinned input

This bounded companion analysis characterizes how `d.turnNo`, `d.turn.secondsLeft`, `d.turn.key` and `d.myTurn` appear across adjacent turns rows for the same match **in original Parquet iteration order**. The existing [same-row turns/roster crosswalk](PLAN07_TURNS_SAME_ROW_CONTROL_CROSSWALK.md) reports state marginals, unique `(matchId, turnNo, turn.key)` tuples and within-row roster binding. It does not report categorical adjacency patterns.

The analyzer reuses the accepted pinned historical corpus artifact `16062205690` from source run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681). It reads only the `turns` Parquet family and verifies the pinned archive/manifest identity, Parquet row count, byte count and SHA-256. It is registered as a sibling step in the existing one-download [pinned analysis workflow](../.github/workflows/analyze-pinned-match-log.yml); it does not create a second download or reconvert the corpus.

## Method and output

Analyzer: `scripts/historical_pvp_corpus/summarize_turn_chronology.py`  
Synthetic contract: `tests/test_historical_pvp_turn_chronology.py`  
Report schema: `veyra.historical_pvp_turn_source_row_progression.v1`

For every row, the report preserves the observed state of:
- `d.matchId` and `d.turn.key`: missing, null, exact empty string, whitespace-only string, nonempty string or malformed type;
- `d.turnNo` and `d.turn.secondsLeft`: missing, null, malformed type, malformed/non-finite number, zero, negative integer/fractional, positive integer/fractional;
- `d.myTurn`: missing, null, exact JSON boolean true/false or malformed type.

Only exact nonempty, non-whitespace string `d.matchId` values form transient grouping keys; whitespace-only values remain a separate field-state bucket. Accepted keys are never trimmed or normalized. For each match group, the analyzer compares consecutive rows in the original Parquet iterator order, even where rows from different match groups are interleaved. It emits categorical counts for `turnNo` transitions (same value, increment/decrement by one, larger integer gap, fractional change, or not both finite) and `secondsLeft` transitions (decrease, unchanged, increase, or not both finite). It also compares `d.turn.key` only for exact string equality across adjacent rows (same key, changed key, or not both nonempty non-whitespace strings), and `d.myTurn` only as an exact boolean state (same true/false, true-to-false, false-to-true, or not both booleans). A joint table counts pairs where key and boolean transitions are both assessable. Per-match outputs are aggregate flags/counts only; individual matches, keys, values and sequences are never emitted.

The output records source archive, parser-manifest and turns-file identities plus the analyzer source digest. Field-state, pair-transition and per-match denominators are checked for reconciliation. The same synthetic test job runs on pull requests; the pinned-Parquet report is generated only by the existing main-push / explicit-dispatch analysis job.

## First pinned-data result — source-row adjacency only

Protected-main run [#48427536476](https://github.com/AEG-1/veyra-model/actions/runs/48427536476) executed the analyzer against the existing pinned artifact, without reconversion. The aggregate receipt is [artifact #16345772393](https://github.com/AEG-1/veyra-model/actions/runs/48427536476/artifacts/16345772393), schema \`veyra.historical_pvp_turn_source_row_progression.v1\`. The 4,512-byte ZIP SHA-256 is \`8f7b345fcd338de1363cde868829d91b90d0d0b15a945a2d52d3672569e4dcbc\`, matching the GitHub artifact metadata digest. The receipt source binds to source run \`47816824681\`, archive SHA-256 \`0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053\`, manifest SHA-256 \`4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72\`, and the \`turns\` Parquet file (492,520 rows, 41,821,980 bytes).

### Field states

| Field | State | Rows | Denominator |
|---|---|---:|---:|
| \`d.matchId\` | nonempty non-whitespace string | 492,520 | 492,520 |
| \`d.turnNo\` | positive integer | 492,520 | 492,520 |
| \`d.turn.secondsLeft\` | zero | 7,942 | 492,520 |
| \`d.turn.secondsLeft\` | positive integer | 484,578 | 492,520 |
| \`d.turn.key\` | exact empty string | 6,104 | 492,520 |
| \`d.turn.key\` | nonempty string | 486,416 | 492,520 |
| \`d.myTurn\` | boolean true | 127 | 492,520 |
| \`d.myTurn\` | boolean false | 492,393 | 492,520 |

All 492,520 rows have a valid exact-typed match grouping key. There are 12,028 distinct match groups, producing 480,492 adjacent same-match source-row pairs. The grouping rule excludes empty and whitespace-only keys; identifiers remain transient and are not emitted.

### Adjacent source-row transitions

| \`turnNo\` category | Adjacent pairs |
|---|---:|
| increase by one | 145,686 |
| increase by more than one | 300,826 |
| decrease by one | 8 |
| decrease by more than one | 33,972 |
| **Total** | **480,492** |

| \`secondsLeft\` category | Adjacent pairs |
|---|---:|
| decrease | 95,788 |
| unchanged | 278,978 |
| increase | 105,726 |
| **Total** | **480,492** |

| \`turn.key\` category | Adjacent pairs |
|---|---:|
| not both nonempty strings | 10,279 |
| same exact key | 220,213 |
| changed exact key | 250,000 |
| **Total** | **480,492** |

| \`myTurn\` category | Adjacent pairs |
|---|---:|
| same false | 480,289 |
| same true | 44 |
| false to true | 79 |
| true to false | 80 |
| **Total** | **480,492** |

The complete joint finite \`turnNo\` × \`secondsLeft\` transition table also reconciles to all 480,492 pairs. Notable cells: \`turnNo\` increase-by-one with \`secondsLeft\` decrease/increase/unchanged = 49,039 / 50,303 / 46,344; increase-by-more-than-one with decrease/increase/unchanged = 39,673 / 45,653 / 215,500; decrease-by-more-than-one with decrease/increase/unchanged = 7,076 / 9,762 / 17,134; decrease-by-one with seconds increase = 8. For pairs where both key and boolean transitions are assessable (470,213 pairs), changed-key transitions include false→true = 78, same-false = 249,843, true→false = 79; same-key includes same-false = 220,169 and same-true = 44.

### Per-match aggregates

| Measure | Match groups |
|---|---:|
| groups with more than one distinct numeric \`turnNo\` | 11,958 |
| groups with repeated \`turnNo\` values | 0 |
| groups with any \`turnNo\` decrease | 9,200 |
| groups with any \`turnNo\` forward gap over one | 11,722 |
| groups where every adjacent pair increases by exactly one | 102 |
| groups with multiple distinct nonempty \`turn.key\` values | 11,152 |
| groups with any \`turn.key\` change in source order | 11,101 |
| groups with any \`myTurn=true\` row | 13 |
| groups with any boolean \`myTurn\` transition | 13 |
| groups with any \`secondsLeft\` decrease | 10,578 |
| groups with any \`secondsLeft\` increase | 9,646 |
| groups with any unchanged adjacent \`secondsLeft\` | 11,138 |

Per-match measures can overlap; they are not independent partitions.

### Interpretation

These real-data results make the limitations more concrete, not weaker. In particular, the source row order often has increasing \`turnNo\`, but also contains decreases and gaps within a match group; \`secondsLeft\` can decrease, remain unchanged or increase in that same stored-row adjacency. This does **not** establish that the Parquet iterator order is chronological, that \`turnNo\` is a turn counter, or that \`secondsLeft\` is a countdown/reset clock. The \`turn.key\` and \`myTurn\` observations do not establish actor/account identity, controlled perspective, active-turn ownership or action permission. The analyzer does not read or order by \`d.t\`, and its receipt emits no values, IDs, keys, row sequences or per-match records.

This is a reproducible structural census only. It does not establish mechanics support, event identity, server acceptance, current-client behavior or WPR suitability/qualification.

## Interpretation limits

**Parquet row order is not asserted to be chronology.** The report does not sort by `turnNo` or `d.t`, and does not infer a timestamp unit, epoch, timezone or event order. A numeric increase, repeat, decrease, gap, or `secondsLeft` change is only a property of adjacent stored rows within a transient match group.

The exact semantics of `d.turnNo` and `d.turn.secondsLeft` remain unknown. The turns-family perspective is unknown. A changed `d.turn.key` does not identify a human/account or prove a turn-owner transition; a `d.myTurn` transition is not an assertion about the controlled account or permission. This analysis does not establish a turn counter, countdown, timer reset, elapsed time, source clock, actor or viewer identity, ownership, permission, action legality, historical event identity, cross-family row join, mechanics support, WPR suitability or qualification.

No raw values, match IDs, turn keys, hashes of identifiers, names, account identifiers, row-level sequences or per-match records are published. The analyzer does not read, emit or sort by `d.t`; raw input rows remain transient in memory for the single aggregate pass.
