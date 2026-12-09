# Raw nested-event same-row signature crosswalk

**Status:** bounded analyzer, synthetic regression and protected-main pinned-corpus receipt are complete. The aggregate contains 455,233 nested-event occurrences across 42,296 snapshots and 14 bounded signatures; only structural co-occurrence is claimed.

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

The PR workflow runs these synthetic tests only. The protected-main `analyze-pinned-artifact` job reads the existing pinned Parquet artifact and uploads `veyra-pinned-raw-event-same-row-signatures`.

## Pinned-corpus result

The protected-main analysis completed after PR #430 merged. Run [#48235673535](https://github.com/AEG-1/veyra-model/actions/runs/48235673535) completed successfully; its analysis job passed and uploaded artifact [`veyra-pinned-raw-event-same-row-signatures`](https://github.com/AEG-1/veyra-model/actions/runs/48235673535). Artifact ID: `16252530872` (3,146 bytes; artifact SHA-256 `8d9f01eac947be0344de6dfd0f237b572c85927ede77371f47816cebd327d0ea`).

| Measure | Observed |
|---|---:|
| Raw snapshots | 42,296 |
| Snapshots with nonempty `new_logs` | 12,135 |
| Nested event-object occurrences | 455,233 |
| Distinct bounded same-row signatures | 14 of 512 maximum |

`new_logs` parent states reconcile as 30,161 missing and 12,135 nonempty arrays; null, empty-array, malformed-type and parent-not-object states were zero. Event-kind buckets reconcile exactly to 455,233 occurrences:

| Fixed event-kind bucket | Occurrences |
|---|---:|
| attack | 96,028 |
| advanced_resource | 81,830 |
| passive | 54,697 |
| status | 54,402 |
| other_kind | 6,885 |
| heal | 2,817 |
| support | 548 |
| splash | 274 |
| revive | 41 |
| untyped | 157,711 |

Within the attack bucket, ally-to-enemy signatures account for 49,869 occurrences across 9,324 snapshots; enemy-to-ally for 46,136 across 8,655 snapshots. Same-side ally-to-ally and enemy-to-enemy shapes are rare (14 and 9 occurrences, respectively, five snapshots each). These are raw side labels and not viewer-relative or turn-owner identities.

**Pinned input provenance:** source artifact run `47816824681`; archive SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3a3be0053`; parser manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`; raw Parquet SHA-256 `766137234de96b43ec684702299c6f8cd14c57b52bbe1e67f87d565b9a5d7d1c` (25,628,590 bytes); analyzer code SHA-256 `b2e7335c615c70ccfb33b2fc1a9c0c56ecd16a89ebfb1ee5b5577ea1f6590034`.

All counts above are aggregate-only. The event-kind and side labels follow the bounded R246 allowlists; unknown values are collapsed. No raw event text, participant data, identifiers, timestamps, skill identifiers, formula keys or values were emitted.

## Additional receipt reconciliation

The downloaded JSON report SHA-256 is `41eb612ac3efb8833f8d7df9966dcb49715f8326e00cd763fefc953bf3c2ccf5`. The artifact ZIP SHA-256 was checked locally against the GitHub artifact digest recorded above.

The `new_logs` parent-shape denominator is complete: 12,135 snapshots had nonempty arrays and 30,161 had the member missing. Empty arrays, null arrays, malformed-type arrays and non-object parents were all zero in this corpus. Per-kind event occurrences and per-signature event occurrences each reconcile exactly to the 455,233 nested event-object total.

Signature snapshot-row memberships are counted once for each signature within each raw snapshot. Several signatures can occur in the same snapshot, so these values overlap and must not be summed as distinct raw snapshots:

| Fixed event-kind bucket | Signature snapshot-row memberships |
|---|---:|
| `advanced_resource` | 8,760 |
| `attack` | 17,989 |
| `heal` | 679 |
| `other_kind` | 2,847 |
| `passive` | 7,936 |
| `revive` | 33 |
| `splash` | 56 |
| `status` | 7,136 |
| `support` | 195 |
| `untyped` | 12,135 |
| **Total memberships (overlapping)** | **57,766** |

The receipt validation also checked schema/version, exact raw-row and parent-shape denominators, the fixed event-kind occurrence reconciliation, the 14-signature cardinality, signature occurrence reconciliation, per-signature snapshot-row upper bounds, and the report's explicit privacy flags. It records no raw event values, event text, identifiers, actor/target names or keys, skill identifiers, formula values or timestamps.

## Interpretation limits

This is historical same-row structural co-occurrence only. It does not establish event order, chronology, causality, actor ownership, viewer perspective, action legality, effect application, mechanics support, formula correctness, replay continuity, server acceptance or current-client behavior. R246 deliberately classifies non-attack records as raw event observations that require type-specific projection; this census does not upgrade them into mechanic outcomes. WPR qualification and production submission/activation remain separate and locked.
