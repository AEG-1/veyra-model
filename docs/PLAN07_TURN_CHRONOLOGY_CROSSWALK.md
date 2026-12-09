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

## Interpretation limits

**Parquet row order is not asserted to be chronology.** The report does not sort by `turnNo` or `d.t`, and does not infer a timestamp unit, epoch, timezone or event order. A numeric increase, repeat, decrease, gap, or `secondsLeft` change is only a property of adjacent stored rows within a transient match group.

The exact semantics of `d.turnNo` and `d.turn.secondsLeft` remain unknown. The turns-family perspective is unknown. A changed `d.turn.key` does not identify a human/account or prove a turn-owner transition; a `d.myTurn` transition is not an assertion about the controlled account or permission. This analysis does not establish a turn counter, countdown, timer reset, elapsed time, source clock, actor or viewer identity, ownership, permission, action legality, historical event identity, cross-family row join, mechanics support, WPR suitability or qualification.

No raw values, match IDs, turn keys, hashes of identifiers, names, account identifiers, row-level sequences or per-match records are published. The analyzer does not read, emit or sort by `d.t`; raw input rows remain transient in memory for the single aggregate pass.
