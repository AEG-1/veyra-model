# Raw embedded event to standalone log-row shape linkage

**Status:** bounded cross-family analyzer, synthetic regressions and protected-main full-corpus receipt are complete. The pinned scan produced 455,233 embedded event occurrences: 442,178 candidates linked to exactly one same-match `logs.d.logId` row, 13,055 with no row and zero ambiguous; 14 bounded joined shape signatures. See the protected-main receipt below. This is structural candidate linkage and shape co-occurrence only.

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

## Protected-main pinned-corpus result

The merged #439 analyzer ran on protected main using the accepted pinned Parquet inputs. Protected-main workflow [#48237786427](https://github.com/AEG-1/veyra-model/actions/runs/48237786427) completed successfully; both the sanitized test job and the existing pinned-artifact analysis job passed. The joined-shape receipt was uploaded as artifact [`veyra-pinned-raw-cursor-log-linkage` (ID `16252972439`)](https://github.com/AEG-1/veyra-model/actions/runs/48237786427).

The ZIP archive SHA-256 is `a82c8cba983eaa6395fc36b62102ae6618c4d9dc9df56e51905bc465c2487828`, matching the GitHub artifact metadata. The contained report JSON SHA-256 is `2117e38dd23607bc8868d60f310b133aabb5fc67d2fb76179acc92480d8d2082`; the Markdown receipt SHA-256 is `24ae6ec6504d2d69fc984c1af9592aa9965451c3ba2ebac3c78aae6ce42d5cc9`.

### Corpus denominators and typed candidate outcomes

| Input / candidate | Denominator | no matching row | exactly one same-match row | ambiguous multiple rows |
|---|---:|---:|---:|---:|
| Raw snapshots | 42,296 | — | — | — |
| Standalone log rows | 7,016,751 | — | — | — |
| Raw `last_log_id` → `logs.d.logId` | 42,296 | 474 | 41,822 | 0 |
| Embedded `new_logs[].id` → `logs.d.logId` | 455,233 | 13,055 | 442,178 | 0 |
| Raw `last_log_id` → `logs.d.id` (alias diagnostic only) | 42,296 | 42,296 | 0 | 0 |
| Embedded `new_logs[].id` → `logs.d.id` (alias diagnostic only) | 455,233 | 455,233 | 0 | 0 |

All 42,296 raw rows contain a nonempty string `d.matchId`; all 455,233 embedded event objects have a positive numeric `id`. A total of 30,200 distinct raw match IDs were observed, 29,794 also present in the standalone log family; 41,823 raw rows had a match ID represented in logs. The `logs.d.id` and `logs.d.logId` values differ on all 7,016,751 standalone log rows, confirming why the typed alias distinction must be maintained.

For the joined-shape projection, the candidate pair is the typed same-match key `(d.matchId, new_logs[].id)`. The 455,233 embedded occurrences split into 13,055 with no same-match `logs.d.logId` row and 442,178 with exactly one such row; ambiguous multi-row matches are zero. No identifier type coercion or `logs.d.id` fallback is used.

### Bounded joined signature result

The scan produced **14** distinct joined shape signatures, below the fail-closed ceiling of 512. Their embedded occurrence counts and candidate-pair/signature memberships each reconcile to 442,178 for this corpus. The two fields remain distinct denominators in the report: candidate-pair membership is one per pair/signature, while event occurrences preserve repeated embedded events. A repeated embedded ID may refer to one standalone log row and is not treated as proof of one-to-one event identity.

| Embedded kind | Standalone top-level kind | Standalone details kind | Actor side pair | Target side pair | Embedded occurrences | Candidate-pair/signature memberships |
|---|---|---|---|---|---:|---:|
| advanced_resource | other_kind | other_kind | missing/missing | n/a | 79,390 | 79,390 |
| attack | attack | attack | ally/ally | ally/ally | 14 | 14 |
| attack | attack | attack | ally/ally | enemy/enemy | 48,409 | 48,409 |
| attack | attack | attack | enemy/enemy | ally/ally | 44,605 | 44,605 |
| attack | attack | attack | enemy/enemy | enemy/enemy | 9 | 9 |
| heal | heal | heal | missing/missing | missing/missing | 2,645 | 2,645 |
| other_kind | other_kind | other_kind | missing/missing | n/a | 26 | 26 |
| other_kind | other_kind | other_kind | missing/missing | missing/missing | 6,726 | 6,726 |
| passive | passive | passive | missing/missing | missing/missing | 53,293 | 53,293 |
| revive | revive | revive | missing/missing | missing/missing | 38 | 38 |
| splash | other_kind | other_kind | missing/missing | missing/missing | 244 | 244 |
| status | status | status | missing/missing | n/a | 53,099 | 53,099 |
| support | other_kind | other_kind | missing/missing | n/a | 490 | 490 |
| untyped | other_kind | parent_not_object | n/a | n/a | 153,190 | 153,190 |

For all 14 groups, embedded/standalone `details`, `actor`, `skill` and `formula` shapes are reported explicitly in the artifact as bounded state pairs. The table above summarizes kind and side categories; it does not imply the two kind labels have a common semantic contract. In particular, `advanced_resource`, `splash` and `support` mapping to the standalone `other_kind` bucket is a structural category observation only.

### Pinned input provenance

- Source artifact run: `47816824681`; source archive SHA-256: `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3a3be0053`.
- Parser manifest SHA-256: `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`.
- Raw Parquet: 42,296 rows, 25,628,590 bytes, SHA-256 `766137234de96b43ec684702299c6f8cd14c57b52bbe1e67f87d565b9a5d7d1c`.
- Standalone logs Parquet: 7,016,751 rows, 559,525,865 bytes, SHA-256 `a994910a2c5cfeabcabda7e4c6ba29025672a1786dea3693e8c7fa513869a90d`.
- Analyzer code SHA-256: `8199afa4db3c40b0d846ec5e472fa52d95fc92505dd81c8984b756fbd102d71f`.

The receipt is aggregate-only. No raw match IDs, candidate IDs, event IDs, names, timestamps, skill identifiers, raw event text, formula keys/values or unknown enum strings are emitted.

## Privacy and interpretation limits

The extension emits only fixed allowlist categories, field-state labels and integer counts. It does not emit raw IDs, match IDs, participant names/keys, skill IDs/names, event text, timestamps, formula keys/values or unknown enum strings. The join is transient and only same-match.

A unique same-match candidate link plus similar field shapes does not prove that two records represent the same event, establish event order/chronology, a durable cursor, replay completeness, participant identity, viewer perspective, actor/turn ownership, formula equality, action legality, applied mechanics, server semantics or authorization. Shape agreement is not semantic equivalence. The standalone and embedded event-kind labels are reported in separate columns and are not asserted to share a canonical meaning.

The full-corpus aggregate is generated by the existing protected-main raw cursor/log analysis workflow using the accepted pinned artifact. PR checks run synthetic fixtures; no raw Parquet reread, reconversion, new artifact download, new workflow job or additional source family is introduced.
