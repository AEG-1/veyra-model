# Raw embedded event to standalone log-row shape linkage

**Status:** implementation, synthetic regression and protected-main pinned-corpus receipt are complete for this bounded shape-linkage extension. The result is structural same-match candidate linkage, not event identity or semantics.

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

## Pinned provenance

- Protected-main analyzer workflow: [#48237786427](https://github.com/AEG-1/veyra-model/actions/runs/48237786427); aggregate artifact: [16252972439](https://github.com/AEG-1/veyra-model/actions/runs/48237786427/artifacts/16252972439), `veyra-pinned-raw-cursor-log-linkage`.
- Source Parquet artifact/run: [16062205690 / #47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681).
- Source archive SHA-256 (from the maintained `PINNED_ARCHIVE_SHA256`): `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`.
- Artifact ZIP SHA-256 (matching GitHub artifact metadata): `a82c8cba983eaa6395fc36b62102ae6618c4d9dc9df56e51905bc465c2487828`.
- Parser manifest SHA-256: `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`.
- Raw Parquet: 42,296 rows, 25,628,590 bytes, SHA-256 `766137234de96b43ec684702299c6f8cd14c57b52bbe1e67f87d565b9a5d7d1c`.
- Standalone logs Parquet: 7,016,751 rows, 559,525,865 bytes, SHA-256 `a994910a2c5cfeabcabda7e4c6ba29025672a1786dea3693e8c7fa513869a90d`.

These identities bind the aggregate to the accepted pinned source and protected-main analysis artifact. The receipt contains aggregate categories/counts only; no raw candidate keys or event rows are persisted here.

## Protected-main pinned-corpus result

The extension completed on protected `main` in workflow [#48237786427](https://github.com/AEG-1/veyra-model/actions/runs/48237786427), using the already accepted Parquet artifact from source run `47816824681`. The analyzer reused the pinned raw family (42,296 rows; 25,628,590 bytes) and logs family (7,016,751 rows; 559,525,865 bytes). It did not reconvert, replace or redownload either family. The workflow uploaded aggregate receipt [16252972439](https://github.com/AEG-1/veyra-model/actions/runs/48237786427/artifacts/16252972439), `veyra-pinned-raw-cursor-log-linkage`.

### Candidate and event denominators

The raw family contained 42,296 snapshots. The nested `new_logs` collection was absent in 30,161 snapshots and nonempty in 12,135 snapshots. Those nonempty arrays contained 455,233 embedded event occurrences; all 455,233 had a valid positive numeric candidate `id` and a valid same-row nonempty `matchId`.

The analyzer groups the transient typed key `(raw d.matchId, raw d.state.new_logs[].id)`, then looks it up against `(logs d.matchId, logs d.logId)`. It never coerces string and numeric IDs. The resulting distinct candidate-pair and event-occurrence outcomes are:

| Join outcome | Distinct typed same-match candidate pairs | Embedded event occurrences |
|---|---:|---:|
| Exactly one standalone `logs.d.logId` row | 442,178 | 442,178 |
| No standalone `logs.d.logId` row | 13,055 | 13,055 |
| More than one standalone `logs.d.logId` row | 0 | 0 |
| **Total with a valid raw candidate** | **455,233** | **455,233** |

These are separate denominators even though their totals and outcome counts happen to be equal in this pinned corpus. The analyzer retains both counters independently. A repeated embedded occurrence may resolve to the same typed candidate pair/standalone row; it is not evidence of one-to-one event identity.

The alias check also remains important: in the pinned standalone-log family, `d.id` and `d.logId` differ on all 7,016,751 rows. `d.id` is not used as a fallback for this comparison. The older candidate census's distinct `last_log_id` and `new_logs[].id` results remain separate from the shape-joined denominator.

### Joined same-match shape signatures

Exactly **14** bounded signatures were observed among the 442,178 uniquely linked embedded event occurrences. The table preserves embedded kind, standalone top-level kind and standalone `details.kind` as separate categories; these labels are not asserted to have a common semantic contract. Shape pairs use `embedded__standalone` ordering. Actor/target side labels are the fixed R246 `ally`/`enemy` vocabulary or bounded missing/not-applicable categories.

| Embedded kind | Standalone top-level kind | Standalone details kind | Details shape | Actor shape / side pair | Target shape / side pair | Skill shape | Formula shape | Event occurrences | Candidate-pair signature memberships |
|---|---|---|---|---|---|---|---|---:|---:|
| `advanced_resource` | `other_kind` | `other_kind` | nonempty_object__nonempty_object | nonempty_object__nonempty_object / missing__missing | absent__absent / not_applicable__not_applicable | nonempty_object__nonempty_object | nonempty_object__nonempty_object | 79,390 | 79,390 |
| `attack` | `attack` | `attack` | nonempty_object__nonempty_object | nonempty_object__nonempty_object / ally__ally | nonempty_object__nonempty_object / ally__ally | nonempty_object__nonempty_object | nonempty_object__nonempty_object | 14 | 14 |
| `attack` | `attack` | `attack` | nonempty_object__nonempty_object | nonempty_object__nonempty_object / ally__ally | nonempty_object__nonempty_object / enemy__enemy | nonempty_object__nonempty_object | nonempty_object__nonempty_object | 48,409 | 48,409 |
| `attack` | `attack` | `attack` | nonempty_object__nonempty_object | nonempty_object__nonempty_object / enemy__enemy | nonempty_object__nonempty_object / ally__ally | nonempty_object__nonempty_object | nonempty_object__nonempty_object | 44,605 | 44,605 |
| `attack` | `attack` | `attack` | nonempty_object__nonempty_object | nonempty_object__nonempty_object / enemy__enemy | nonempty_object__nonempty_object / enemy__enemy | nonempty_object__nonempty_object | nonempty_object__nonempty_object | 9 | 9 |
| `heal` | `heal` | `heal` | nonempty_object__nonempty_object | nonempty_object__nonempty_object / missing__missing | nonempty_object__nonempty_object / missing__missing | nonempty_object__nonempty_object | nonempty_object__nonempty_object | 2,645 | 2,645 |
| `other_kind` | `other_kind` | `other_kind` | nonempty_object__nonempty_object | nonempty_object__nonempty_object / missing__missing | absent__absent / not_applicable__not_applicable | absent__absent | nonempty_object__nonempty_object | 26 | 26 |
| `other_kind` | `other_kind` | `other_kind` | nonempty_object__nonempty_object | nonempty_object__nonempty_object / missing__missing | nonempty_object__nonempty_object / missing__missing | absent__absent | nonempty_object__nonempty_object | 6,726 | 6,726 |
| `passive` | `passive` | `passive` | nonempty_object__nonempty_object | nonempty_object__nonempty_object / missing__missing | nonempty_object__nonempty_object / missing__missing | absent__absent | nonempty_object__nonempty_object | 53,293 | 53,293 |
| `revive` | `revive` | `revive` | nonempty_object__nonempty_object | nonempty_object__nonempty_object / missing__missing | nonempty_object__nonempty_object / missing__missing | nonempty_object__nonempty_object | nonempty_object__nonempty_object | 38 | 38 |
| `splash` | `other_kind` | `other_kind` | nonempty_object__nonempty_object | nonempty_object__nonempty_object / missing__missing | nonempty_object__nonempty_object / missing__missing | absent__absent | nonempty_object__nonempty_object | 244 | 244 |
| `status` | `status` | `status` | nonempty_object__nonempty_object | nonempty_object__nonempty_object / missing__missing | absent__absent / not_applicable__not_applicable | absent__absent | nonempty_object__nonempty_object | 53,099 | 53,099 |
| `support` | `other_kind` | `other_kind` | nonempty_object__nonempty_object | nonempty_object__nonempty_object / missing__missing | absent__absent / not_applicable__not_applicable | nonempty_object__nonempty_object | nonempty_object__nonempty_object | 490 | 490 |
| `untyped` | `other_kind` | `parent_not_object` | null__null | not_applicable__not_applicable / not_applicable__not_applicable | not_applicable__not_applicable / not_applicable__not_applicable | not_applicable / not_applicable | not_applicable / not_applicable | 153,190 | 153,190 |
| **Total** |  |  |  |  |  |  |  | **442,178** | **442,178** |

The signature membership total reconciles to the unique one-row candidate-pair denominator. Occurrence counts reconcile independently to uniquely linked event occurrences. The per-kind joined occurrence totals are: `advanced_resource` 79,390; `attack` 93,037; `heal` 2,645; `other_kind` 6,752; `passive` 53,293; `revive` 38; `splash` 244; `status` 53,099; `support` 490; and `untyped` 153,190.

### Reconciliation to the earlier embedded same-row census

The accepted #430 receipt [16252530872](https://github.com/AEG-1/veyra-model/actions/runs/48235673535/artifacts/16252530872) independently counts all 455,233 embedded event occurrences before standalone-row matching. Subtracting this #439 receipt's joined occurrence counts from the #430 kind totals gives exactly the 13,055 no-row event occurrences:

| Embedded kind bucket | All embedded occurrences (#430) | Uniquely linked occurrences (#439) | No-row occurrences by difference |
|---|---:|---:|---:|
| `advanced_resource` | 81,830 | 79,390 | 2,440 |
| `attack` | 96,028 | 93,037 | 2,991 |
| `heal` | 2,817 | 2,645 | 172 |
| `other_kind` | 6,885 | 6,752 | 133 |
| `passive` | 54,697 | 53,293 | 1,404 |
| `revive` | 41 | 38 | 3 |
| `splash` | 274 | 244 | 30 |
| `status` | 54,402 | 53,099 | 1,303 |
| `support` | 548 | 490 | 58 |
| `untyped` | 157,711 | 153,190 | 4,521 |
| **Total** | **455,233** | **442,178** | **13,055** |

This is a denominator reconciliation across two accepted aggregate receipts. The no-row column is a difference, not a second direct scan or a new classification.

### Scope and interpretation

The protected-main analyzer job and aggregate upload both succeeded; the sibling analyses in workflow #48237786427 also produced their own receipts. This publication documents the raw/log linkage extension only.

The output emits fixed category labels and counts, not raw identifiers or values. The join is transient and same-match only. Similarity of embedded/standalone shapes does not prove record identity, chronology/order, durable cursor semantics, replay completeness, actor identity, formula equality, event semantics, action legality or server authorization. Raw `actor.side` is not viewer-relative or turn-owner evidence. The results do not establish mechanics support or current-client/server parity.

## Privacy and interpretation limits

The extension emits only fixed allowlist categories, field-state labels and integer counts. It does not emit raw IDs, match IDs, participant names/keys, skill IDs/names, event text, timestamps, formula keys/values or unknown enum strings. The join is transient and only same-match.

A unique same-match candidate link plus similar field shapes does not prove that two records represent the same event, establish event order/chronology, a durable cursor, replay completeness, participant identity, viewer perspective, actor/turn ownership, formula equality, action legality, applied mechanics, server semantics or authorization. Shape agreement is not semantic equivalence. The standalone and embedded event-kind labels are reported in separate columns and are not asserted to share a canonical meaning.

The full-corpus aggregate is generated by the existing protected-main raw cursor/log analysis workflow using the accepted pinned artifact. PR checks run synthetic fixtures; no raw Parquet reread, reconversion, new artifact download, new workflow job or additional source family is introduced.
