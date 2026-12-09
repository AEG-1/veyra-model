# Raw embedded event to standalone log-row shape linkage

**Status:** implementation and synthetic regression are merged. The protected-main full-corpus analysis completed and published the aggregate receipt documented below. The result is bounded same-match structural candidate linkage and shape co-occurrence only; it does not prove event identity or semantics.

## Join boundary

This extension reuses the accepted #421 input and one-pass raw/log Parquet scan. The only linkage key is the pair:

- raw `d.matchId` plus the typed `d.state.new_logs[].id`;
- standalone log `d.matchId` plus the typed `d.logId`.

String and numeric IDs are never coerced into one another. `logs.d.id` remains a separate alias in the existing candidate-linkage report and is not used for this extension. A pair with no matching standalone row remains `no_log_row`; more than one standalone row for the same typed same-match pair remains `ambiguous_multiple_log_rows` and is excluded from the shape comparison. No first-row-wins fallback is allowed.

The analyzer counts both raw event occurrences and distinct match-scoped candidate pairs. If two embedded event occurrences reuse one candidate ID and that pair resolves to one standalone log row, both occurrences are compared to that row; the output explicitly does **not** claim one-to-one event identity.

## Bounded shape projection

For each unique standalone log row, the comparison uses only static categories:

| Dimension | Embedded raw event | Standalone log row |
|---|---|---|
| Event kind | R246 ten-kind allowlist; missing/null/empty/malformed/untyped and `other_kind` buckets | Existing fixed match-log event categories; missing/null/empty/malformed and `other_kind` buckets |
| Details | absent/null/empty-object/nonempty-object/malformed/not-applicable | same |
| Actor / target / skill / formula | absent/null/empty-object/nonempty-object/malformed/not-applicable | same |
| Actor / target side | ally/enemy/missing/null/other-string/malformed/not-applicable | same |

The aggregate groups on the paired categories, e.g. the embedded `nonempty_object` details shape with the standalone `nonempty_object` details shape. It records embedded event-occurrence counts and candidate-pair signature memberships separately. A candidate pair contributes once to a joined signature even if multiple distinct raw values (such as two unknown kind strings) collapse into that same bounded category; those raw occurrences still contribute individually to the occurrence count. A 512-distinct-joined-signature ceiling fails closed.

## Pinned-corpus receipt

The full-corpus extension ran in protected-main workflow [#48237786427](https://github.com/AEG-1/veyra-model/actions/runs/48237786427) after #439 merged. Both workflow jobs completed successfully, including the sanitized analyzer tests and the existing pinned-Parquet analysis. It reused the accepted source run `47816824681`; no Parquet reconversion or replacement download was performed. Aggregate artifact [16252972439](https://github.com/AEG-1/veyra-model/actions/runs/48237786427/artifacts/16252972439) is `veyra-pinned-raw-cursor-log-linkage` and contains the JSON and Markdown reports.

### Input and receipt identity

| Item | Value |
|---|---|
| Raw snapshots | 42,296 rows |
| Standalone logs | 7,016,751 rows |
| Raw Parquet | 25,628,590 bytes |
| Logs Parquet | 559,525,865 bytes |
| Source archive SHA-256 | `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053` |
| Parser manifest SHA-256 | `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72` |
| Raw Parquet SHA-256 | `766137234de96b43ec684702299c6f8cd14c57b52bbe1e67f87d565b9a5d7d1c` |
| Logs Parquet SHA-256 | `a994910a2c5cfeabcabda7e4c6ba29025672a1786dea3693e8c7fa513869a90d` |
| Analyzer SHA-256 | `8199afa4db3c40b0d846ec5e472fa52d95fc92505dd81c8984b756fbd102d71f` |
| JSON report SHA-256 | `2117e38dd23607bc8868d60f310b133aabb5fc67d2fb76179acc92480d8d2082` |
| Artifact ZIP SHA-256 | `a82c8cba983eaa6395fc36b62102ae6618c4d9dc9df56e51905bc465c2487828` |

The downloaded ZIP digest matches the GitHub artifact digest. I independently checked the JSON schema/privacy flags and the row, event, candidate-pair, joined-signature and signature-membership denominators.

### Embedded-to-standalone join outcomes

The embedded side contains 42,296 raw snapshots. The `new_logs` parent was missing in 30,161 snapshots and a nonempty array in 12,135; no other parent state occurred. Those arrays contained 455,233 object occurrences, all with a valid typed numeric `id` and a valid same-match ID.

| Typed same-match `(matchId, new_logs[].id)` outcome against `logs.d.logId` | Distinct candidate pairs | Embedded event occurrences |
|---|---:|---:|
| Exactly one standalone log row | 442,178 | 442,178 |
| No standalone log row | 13,055 | 13,055 |
| Multiple standalone rows (ambiguous) | 0 | 0 |
| **Total with a valid same-match candidate** | **455,233** | **455,233** |

All 442,178 uniquely linked occurrences were shape-compared. No-row and ambiguous candidates were excluded. Candidate-pair and occurrence counts are kept as separate report fields even though they happen to be equal for this corpus; the synthetic regression covers repeated embedded occurrences sharing one candidate pair and verifies the distinct denominator behavior.

The existing alias census remains separate: `logs.d.id` and `logs.d.logId` differ on all 7,016,751 standalone rows. The embedded-event candidate had zero matches against `logs.d.id`; it must not be substituted for the typed `logId` join. The separate `last_log_id` candidate has 41,822 one-row matches and 474 no-row outcomes against `logs.d.logId`.

### Observed joined signatures

The unique-row join produced **14** distinct bounded shape signatures. The following table reports the embedded event occurrence count and the candidate-pair/signature membership count separately. Both sum to 442,178 in this corpus. Categories are the fixed allowlisted event/side labels and field-state pairs; no raw event values are present.

| Embedded kind | Standalone top-level / details kind | Actor side pair | Target side pair | Target shape pair | Skill shape pair | Embedded occurrences | Pair/signature memberships |
|---|---|---|---|---|---|---:|---:|
| advanced_resource | other_kind / other_kind | missing__missing | not_applicable__not_applicable | absent__absent | nonempty_object__nonempty_object | 79,390 | 79,390 |
| attack | attack / attack | ally__ally | ally__ally | nonempty_object__nonempty_object | nonempty_object__nonempty_object | 14 | 14 |
| attack | attack / attack | ally__ally | enemy__enemy | nonempty_object__nonempty_object | nonempty_object__nonempty_object | 48,409 | 48,409 |
| attack | attack / attack | enemy__enemy | ally__ally | nonempty_object__nonempty_object | nonempty_object__nonempty_object | 44,605 | 44,605 |
| attack | attack / attack | enemy__enemy | enemy__enemy | nonempty_object__nonempty_object | nonempty_object__nonempty_object | 9 | 9 |
| heal | heal / heal | missing__missing | missing__missing | nonempty_object__nonempty_object | nonempty_object__nonempty_object | 2,645 | 2,645 |
| other_kind | other_kind / other_kind | missing__missing | not_applicable__not_applicable | absent__absent | absent__absent | 26 | 26 |
| other_kind | other_kind / other_kind | missing__missing | missing__missing | nonempty_object__nonempty_object | absent__absent | 6,726 | 6,726 |
| passive | passive / passive | missing__missing | missing__missing | nonempty_object__nonempty_object | absent__absent | 53,293 | 53,293 |
| revive | revive / revive | missing__missing | missing__missing | nonempty_object__nonempty_object | nonempty_object__nonempty_object | 38 | 38 |
| splash | other_kind / other_kind | missing__missing | missing__missing | nonempty_object__nonempty_object | absent__absent | 244 | 244 |
| status | status / status | missing__missing | not_applicable__not_applicable | absent__absent | absent__absent | 53,099 | 53,099 |
| support | other_kind / other_kind | missing__missing | not_applicable__not_applicable | absent__absent | nonempty_object__nonempty_object | 490 | 490 |
| untyped | other_kind / parent_not_object | not_applicable__not_applicable | not_applicable__not_applicable | not_applicable__not_applicable | not_applicable__not_applicable | 153,190 | 153,190 |
| **Total** |  |  |  |  |  | **442,178** | **442,178** |

For all 13 non-`untyped` signatures, the details and actor shape pairs were `nonempty_object__nonempty_object`; formula shape was also `nonempty_object__nonempty_object`. The `untyped` signature has a null embedded details value and a standalone `parent_not_object` details bucket; its other shape dimensions are not applicable. The table keeps standalone top-level and details kinds distinct from the embedded allowlist kind.

These are occurrence-weighted counts over uniquely linked candidate occurrences, not counts of verified identical events. Repeated embedded occurrences can attach to one standalone row; this dataset happened to have equal candidate-pair and occurrence totals. A matching field-state shape does not prove matching field contents or event semantics.

## Privacy and interpretation limits

The extension emits only fixed allowlist categories, field-state labels and integer counts. It does not emit raw IDs, match IDs, participant names/keys, skill IDs/names, event text, timestamps, formula keys/values or unknown enum strings. The join is transient and only same-match.

A unique same-match candidate link plus similar field shapes does not prove that two records represent the same event, establish event order/chronology, a durable cursor, replay completeness, participant identity, viewer perspective, actor/turn ownership, formula equality, action legality, applied mechanics, server semantics or authorization. Shape agreement is not semantic equivalence. The standalone and embedded event-kind labels are reported in separate columns and are not asserted to share a canonical meaning.

The full-corpus aggregate is generated by the existing protected-main raw cursor/log analysis workflow using the accepted pinned artifact. PR checks run synthetic fixtures; no raw Parquet reread, reconversion, new artifact download, new workflow job or additional source family is introduced.
