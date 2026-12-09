# Plan 07 — historical roster effect-object signature crosswalk

**Status:** bounded analyzer and synthetic tests are merged; the pinned raw-family scan completed on protected `main` and published the aggregate-only receipt documented below. The result is historical structural co-occurrence only. No historical effect identity, semantic, ownership, lifecycle or clock mapping is claimed.

## Source and method

This analysis reuses the existing pinned raw-family Parquet artifact and the original JSON iterator from `summarize_raw_misc_schema.py`. The source is run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), archive SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`, parser manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`. The expected raw family denominator remains 42,296 snapshot rows. No Parquet reconversion or new source download is required.

The analyzer walks the same response's `d.state.teams.ally.players_by_num.*.effects[]` and `d.state.teams.enemy.players_by_num.*.effects[]` objects. Dynamic roster keys are traversal-only and never emitted. For each actual effect object it records only the fixed R244 diagnostic member fields `key`, `kind`, `label`, `turns`, and `value`, represented as source-state labels, plus a bucket for the count of unmodeled member keys.

## Signature and denominator contract

A signature consists of roster side, the five fixed member-state labels, and the unmodeled-member-count bucket (`zero`, `one`, `two_to_four`, `five_plus`). Field-state labels follow the maintained R244 observer: absent, null, trimmed empty/nonempty string, negative/zero/positive/non-finite number, false/true boolean, empty/nonempty array, empty/nonempty object, or malformed type. Unknown field names are counted only; names and values are discarded before aggregation.

The report preserves separate denominators:
- raw snapshots per side (42,296);
- per-snapshot team and `players_by_num` container shape counts;
- valid roster-unit object count;
- `effects` array shape counts over those roster-unit objects;
- actual effect-object occurrences (one count per object);
- snapshots with at least one effect object on that side;
- non-object roster values and non-object array items;
- for each signature, effect-object occurrences and snapshots containing at least one matching object.

Repeated identical effect objects in one snapshot increase the occurrence count but increment that signature's snapshot-row count only once for that side and snapshot. Array-container states are not mixed into the effect-object signature denominator. The output is limited to fixed categories and bounded counts; it emits no raw effect key, kind string, label, turn count, value, roster slot key, unit ID, dynamic member name, or dynamic value. The analyzer fails closed if the distinct signature set exceeds 2,048.

## Reconciliation to R244

The current adapter exposes diagnostic-only `effectMemberFieldObservations` for the same five allowlisted fields. It captures source member shape and a count of unmodeled members; it does not forward those diagnostics into the native Engine roster. The current R244 implementation and regression remain the authoritative code for those diagnostic labels:
- [R244 state adapter](../runtime/adapters/game_client_state_adapter_research244.js)
- [R244 effect field-state regression](../tests/game-client-effects-field-state.cjs)

The existing [historical roster effect-member shape crosswalk](PLAN07_RAW_EFFECT_MEMBER_SHAPE_CROSSWALK.md) reports independent field-path marginals. This new same-object signature census adds a bounded co-occurrence view without promoting a historical field name into a semantic rule.

## Pinned-corpus result

The analyzer completed on protected `main` after PR [#433](https://github.com/AEG-1/veyra-model/pull/433) merged. The protected-main run [#48233168716](https://github.com/AEG-1/veyra-model/actions/runs/48233168716) ran against merge commit `4884a14ef2b61414b5f5c5f8e5de636d5969dfea` and uploaded aggregate artifact [16251405718](https://github.com/AEG-1/veyra-model/actions/runs/48233168716/artifacts/16251405718), named `veyra-pinned-raw-effect-object-signatures`. The artifact ZIP SHA-256 recorded by GitHub is `e22c8374f465197604cf86fb1db1e8251c2bc78c7fe5ce1ea067efe7a0f906f1`; the downloaded ZIP was independently checked against that digest. The receipt's analysis code SHA-256 is `cc6c1f6d6cee7fbe1fb2d5454510a18b8c805643ec899f8a775ccc2b445030bf`.

The receipt binds the scan to the existing source run `47816824681`, source head `b517c73391f62faa79464558abb8dbaeb3dc956a`, archive SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`, parser manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`, and raw Parquet file (25,628,590 bytes; SHA-256 `766137234de96b43ec684702299c6f8cd14c57b52bbe1e67f87d565b9a5d7d1c`). The scan reused that pinned Parquet input; it did not reconvert or download a replacement corpus.

### Observed denominators

The raw family contains **42,296 snapshots**. For both sides, the team and `players_by_num` parent shapes were nonempty objects in all 42,296 snapshots. Roster-unit and effect-array denominators are:

| Roster side | Roster-unit objects | Empty effects arrays | Nonempty effects arrays | Effect-object occurrences | Snapshots with at least one effect object |
|---|---:|---:|---:|---:|---:|
| ally | 53,305 | 29,789 | 23,516 | 34,953 | 20,351 |
| enemy | 53,263 | 28,596 | 24,667 | 35,823 | 21,306 |

No missing, null or malformed `effects` arrays, non-object roster values, or non-object effect-array items were observed among these roster-unit objects. The empty/nonempty array counts reconcile to each side's roster-unit denominator. The signature occurrence counts reconcile to 34,953 ally and 35,823 enemy effect objects.

### Distinct same-object signatures

The scan found **six** distinct signatures. In every one, `key`, `kind` and `label` had the source-state label `nonempty_string`, and the unmodeled-member-count bucket was `zero`.

| Roster side | `turns` state | `value` state | Effect-object occurrences | Snapshot rows |
|---|---|---|---:|---:|
| ally | `number_positive` | `empty_string` | 1,774 | 1,632 |
| ally | `number_positive` | `nonempty_string` | 30,571 | 19,817 |
| ally | `number_zero` | `nonempty_string` | 2,608 | 2,267 |
| enemy | `number_positive` | `empty_string` | 1,637 | 1,513 |
| enemy | `number_positive` | `nonempty_string` | 31,153 | 20,563 |
| enemy | `number_zero` | `nonempty_string` | 3,033 | 2,528 |

The total is **70,776 effect-object occurrences**. Occurrence counts count every effect object; snapshot-row counts count each signature at most once per snapshot and roster side. A snapshot may contain multiple signatures, so snapshot-row counts across different signatures are not mutually exclusive and must not be summed as unique snapshots.

The downloaded aggregate JSON was checked independently for the pinned row count, per-side parent-shape denominators, roster-unit/effect-array reconciliation, per-side signature-occurrence reconciliation and the upper bound of one raw snapshot per signature-row count. Those checks passed. The artifact contains only fixed state labels, side labels, counts and source digests—not effect values, raw keys, roster slots, unit identifiers, names, timestamps or raw records.

This is the completed bounded result for the enumerated raw roster-effect path, not an exhaustive mechanic census. The remaining interpretation limits below still apply. The broader protected-main analysis workflow's other family analyses are independent; their completion is not implied by the success of this signature scan and receipt upload.

## Interpretation limits

- A signature is a source-shape tuple from one raw effect object. It does not identify an effect or a unit and cannot be joined to a durable actor/slot identity.
- Ally/enemy are raw roster-side containers, not applier/recipient, viewer-relative, or turn-owner relations.
- Co-occurring fields do not prove that `key`, `kind`, or `label` is a canonical effect identifier, or that `turns` is a duration, expiry, action clock, or turn count.
- The additional redacted member count is not evidence that the extra field is named `value`; the actual unknown key is never emitted.
- This is not a historical event/log join, current-client capture, mechanic-support qualification, server legality result, WPR result, or production authorization.

The bounded pinned-corpus aggregate is recorded above. Synthetic tests and this real-data receipt establish the analyzer's counting/privacy contract and observed structural distribution only; they do not promote source labels to effect semantics or establish mechanics support.
