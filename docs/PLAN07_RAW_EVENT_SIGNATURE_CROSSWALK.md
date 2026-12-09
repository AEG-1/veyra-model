# Raw nested-event same-row signature crosswalk

**Status:** implementation and synthetic regression added; pinned-corpus aggregate is pending the protected-main analysis workflow. No corpus signature count is claimed yet.

## Source and maintained boundary

The input is the already-pinned raw snapshot Parquet family's `d.state.new_logs[]` collection. The implementation reuses the accepted manifest, original-JSON Parquet iterator and pinned artifact; it does not download, reconvert or modify source data.

The event-kind allowlist is copied from the maintained R246 event-observation projection in [`game_client_log_observation_research246.js`](../runtime/adapters/game_client_log_observation_research246.js): `attack`, `passive`, `status`, `advanced_resource`, `support`, `npc_support`, `heal`, `revive`, `splash` and `npc_skill_damage`. All other nonempty strings collapse to `other_kind`; missing, null, empty and malformed values remain separate bounded states.

Actor and target side categories use the exact R246 `SIDES` allowlist (`ally`, `enemy`). Other strings collapse to `other_string`; non-string values collapse to `malformed_type`. `ally_to_enemy`, `enemy_to_ally`, same-side and `undetermined` are raw side relations only, not viewer-relative, turn-owner or authorization conclusions.

## Signature dimensions

Each nested event is projected to a bounded tuple:

| Dimension | Categories |
|---|---|
| Event kind | R246 allowlist; `other_kind`; missing/null/empty/malformed/untyped |
| Details, actor, target, skill, formula | `absent`, `null`, `empty_object`, `nonempty_object`, `malformed_type`, `not_applicable` |
| Actor / target side | `ally`, `enemy`, `missing`, `null`, `other_string`, `malformed_type`, `not_applicable` |
| Side relation | `ally_to_ally`, `ally_to_enemy`, `enemy_to_ally`, `enemy_to_enemy`, `undetermined` |

Repeated occurrences of a signature inside one raw snapshot increment `event_occurrences` per event, but increment `snapshot_rows` only once for that signature in that snapshot. The report also carries the raw snapshot denominator, rows with nonempty `new_logs`, per-state `new_logs` shape counts and per-kind occurrence counts. A 512-signature ceiling fails closed if an unexpected shape explosion occurs.

## Privacy boundary

The JSON and Markdown receipts contain only fixed enum/shape labels, integer counts, and pinned source provenance hashes/refs. They do not emit raw values, event text, actor/target names or keys, skill IDs/names, log IDs, timestamps, formula keys or values, or unknown raw enum strings. The aggregate is not an event sequence and contains no per-row record.

## Tests and evidence

`tests/test_historical_pvp_raw_event_signatures.py` exercises same-row co-occurrence, repeated occurrences vs snapshot rows, the maintained R246 allowlists, missing/null/empty/malformed parent states, non-object event items, unknown kind/side collapsing, privacy non-disclosure, row-denominator mismatches and the signature cap.

The PR workflow runs these synthetic tests only. The protected-main `analyze-pinned-artifact` job reads the existing pinned Parquet artifact and uploads `veyra-pinned-raw-event-same-row-signatures`. Until that job has executed on main, no full-corpus count, signature distribution or event frequency is asserted.

## Interpretation limits

This is historical same-row structural co-occurrence only. It does not establish event order, chronology, causality, actor ownership, viewer perspective, action legality, effect application, mechanics support, formula correctness, replay continuity, server acceptance or current-client behavior. R246 deliberately classifies non-attack records as raw event observations that require type-specific projection; this census does not upgrade them into mechanic outcomes. WPR qualification and production submission/activation remain separate and locked.
