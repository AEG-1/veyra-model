# Turns to raw same-match group coverage

**Status:** v2 corrects the viewer-field path to the accepted raw contract; the corrected protected-main pinned scan completed in run #48397025128 and published receipt #16331237600. The first v1 scan receipt is rejected: it reported all 42,296 raw viewer flags as missing because it read noncanonical paths. No v1 context counts are accepted.

## Purpose and input

The existing turns receipt covers within-row turn-key/roster structure. The existing raw receipt classifies player-context and spectator-context snapshots. Both Parquet families contain a match-ID candidate, but the accepted crosswalks had not reported how many exact typed match groups overlap between those families.

The analyzer reuses the accepted full-corpus artifact from workflow run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), reading only its turns (492,520 rows) and raw (42,296 rows) Parquet members. It verifies the existing pinned manifest digest, source archive digest, family row counts, and each Parquet file's declared byte count and SHA-256. No conversion or second download is introduced.

## Join and output

## First pinned result — structural group coverage only

The protected-main scan [#48393602347](https://github.com/AEG-1/veyra-model/actions/runs/48393602347) read the already-accepted pinned Parquet source from run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681). Aggregate receipt artifact [16330117566](https://github.com/AEG-1/veyra-model/actions/runs/48393602347/artifacts/16330117566) confirms these **group-only** results:

| Measure | Turns | Raw |
|---|---:|---:|
| Rows | 492,520 | 42,296 |
| Rows with valid nonempty string `d.matchId` | 492,520 | 42,296 |
| Distinct exact-typed match groups | 12,028 | 30,200 |

All 12,028 turns groups overlap a raw group; there are no turns-only groups. The 30,200 raw groups comprise those 12,028 overlapping groups and 18,172 raw-only groups. The overlapping groups contain all 492,520 turns rows and 24,029 raw snapshots; raw-only groups contain 18,267 raw snapshots. Row and group denominators reconcile.

**Receipt quarantine:** the v1 implementation used the wrong paths for raw viewer flags, so it classified all 42,296 raw rows as missing/unclassified. Do not use any v1 raw player/spectator or overlap-context breakout. PR #456 changes the classifier to the accepted `d.state.viewer.is_spectator` boolean and bumps the receipt schema to v2. The structural group totals above depend only on the independently verified `d.matchId` family rows and are retained; v1 viewer-context fields are rejected.

## Corrected v2 pinned viewer-context result

The corrected analyzer completed on protected `main` in run [#48397025128](https://github.com/AEG-1/veyra-model/actions/runs/48397025128), reusing the original Parquet artifact from [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681) without reconversion. Aggregate receipt [#16331237600](https://github.com/AEG-1/veyra-model/actions/runs/48397025128/artifacts/16331237600) has schema `veyra.historical_pvp_turns_raw_match_group_coverage.v2`.

### Raw viewer-state denominator

| Raw `d.state.viewer.is_spectator` state | Rows | Denominator |
|---|---:|---:|
| Explicit boolean `false` (player context) | 56 | 42,296 |
| Explicit boolean `true` (spectator context) | 42,240 | 42,296 |
| Missing / null / malformed | 0 | 42,296 |

The field path and classification match the existing accepted viewer-permission crosswalk. No `d.viewer` decoy or `d.me.in_match` condition is used. Turns rows still have unknown perspective.

### Overlap-group context and row denominators

| Measure | Player-context-only groups/rows | Spectator-context-only groups/rows | Total |
|---|---:|---:|---:|
| Raw snapshots in turns/raw overlapping groups | 28 | 24,001 | 24,029 |
| Raw snapshots in raw-only groups | 28 | 18,239 | 18,267 |
| Turns rows in overlapping groups by raw group context | 672 | 491,848 | 492,520 |
| Overlapping exact-typed match groups | 14 | 12,014 | 12,028 |

All 12,028 turns match groups overlap a raw group; there are zero turns-only groups. The raw family has 30,200 distinct valid groups, of which 18,172 are raw-only. Among the 12,028 shared groups, 14 contain player-context raw snapshots only and 12,014 contain spectator-context snapshots only. There are zero mixed player/spectator groups and zero unclassified-context groups in this pinned cohort. The player/spectator row totals reconcile to all 42,296 raw snapshots; the overlapping/raw-only and turns-row denominators reconcile independently.

These categories describe the raw snapshot contexts observed somewhere within a same-`matchId` group. A `player-context-only` group does not make its turns rows player-perspective: turns perspective remains unknown. The 672 turns rows in those 14 groups and 491,848 in the spectator-context groups are group-membership counts, not row-to-row links.

These are aggregate exact-typed group co-occurrences. They are not turn-to-snapshot row links, actor/viewer identity, chronological linkage or proof of a common session lifecycle.


The d.matchId field is used as an exact typed transient group key. Nonempty strings remain strings; JSON numbers remain numeric; absent, null, empty, and malformed values are counted separately and excluded from the join. No key values or key hashes are emitted.

For each raw snapshot, player context is classified only when the accepted same-row field `d.state.viewer.is_spectator` is explicitly boolean `false`; spectator context requires it to be explicitly boolean `true`. Missing, null, or malformed values remain unclassified. This reuses the established raw viewer-perspective crosswalk; it does not add the unverified `me.in_match` condition or read the noncanonical `d.viewer` path.

The report separately counts:
- row and match-group denominators for turns and raw;
- overlapping, turns-only, and raw-only match groups;
- turns rows and raw snapshot rows inside and outside the overlap;
- for overlapping groups, the set of raw context categories present somewhere in that group and the associated turns-row totals;
- raw row-context counts in overlapping versus raw-only groups.

The protected-main workflow uploads JSON and Markdown as artifact `veyra-pinned-turns-raw-match-group-coverage`; corrected v2 receipt [#16331237600](https://github.com/AEG-1/veyra-model/actions/runs/48397025128/artifacts/16331237600) is the completed pinned result. PR CI runs the synthetic tests only; the numeric results above come from the protected-main full-corpus run.

## Tests and boundaries

Synthetic tests cover exact typed joins (string versus number), multiple rows per group, groups with both player and spectator contexts, unclassified and contradictory viewer flags, absent/null/empty/malformed keys, privacy non-disclosure, and denominator failures.

This is match-group co-occurrence only. A turn row is not linked to an individual raw snapshot; no actor, account, viewer, owner-turn, chronology, turn-number, timestamp, cursor, or server-permission semantics are inferred. The historical turns-family perspective remains unknown. WPR no-fit status and production submission/activation locks are unchanged.
