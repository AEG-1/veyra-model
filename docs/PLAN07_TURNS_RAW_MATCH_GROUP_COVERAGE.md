# Turns to raw same-match group coverage

**Status:** analyzer and synthetic contract coverage are ready; the protected-main pinned-artifact scan is the acceptance evidence source. No full-corpus cross-family counts are claimed in this implementation PR. The real-data scan is pending the merge-triggered pinned workflow.

## Purpose and input

The existing turns receipt covers within-row turn-key/roster structure. The existing raw receipt classifies player-context and spectator-context snapshots. Both Parquet families contain a match-ID candidate, but the accepted crosswalks had not reported how many exact typed match groups overlap between those families.

The analyzer reuses the accepted full-corpus artifact from workflow run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), reading only its turns (492,520 rows) and raw (42,296 rows) Parquet members. It verifies the existing pinned manifest digest, source archive digest, family row counts, and each Parquet file's declared byte count and SHA-256. No conversion or second download is introduced.

## Join and output

The d.matchId field is used as an exact typed transient group key. Nonempty strings remain strings; JSON numbers remain numeric; absent, null, empty, and malformed values are counted separately and excluded from the join. No key values or key hashes are emitted.

For each raw snapshot, player context requires both viewer.is_spectator=false and me.in_match=true on that same row. Spectator context requires viewer.is_spectator=true and me.in_match=false. Missing, null, malformed, or contradictory combinations are retained as unclassified context.

The report separately counts:
- row and match-group denominators for turns and raw;
- overlapping, turns-only, and raw-only match groups;
- turns rows and raw snapshot rows inside and outside the overlap;
- for overlapping groups, the set of raw context categories present somewhere in that group and the associated turns-row totals;
- raw row-context counts in overlapping versus raw-only groups.

The protected-main workflow uploads JSON and Markdown as artifact veyra-pinned-turns-raw-match-group-coverage. It uses the established pinned-artifact workflow; PR CI runs synthetic tests only. The artifact receipt is the source for any subsequent numeric documentation update.

## Tests and boundaries

Synthetic tests cover exact typed joins (string versus number), multiple rows per group, groups with both player and spectator contexts, unclassified and contradictory viewer flags, absent/null/empty/malformed keys, privacy non-disclosure, and denominator failures.

This is match-group co-occurrence only. A turn row is not linked to an individual raw snapshot; no actor, account, viewer, owner-turn, chronology, turn-number, timestamp, cursor, or server-permission semantics are inferred. The historical turns-family perspective remains unknown. WPR no-fit status and production submission/activation locks are unchanged.
