# Plan 07 — historical roster effect-object signature crosswalk

**Status:** bounded analyzer and synthetic tests implemented; pinned-corpus aggregate output is pending the protected-main analysis run. No historical effect identity, semantic, ownership, lifecycle or clock mapping is claimed.

## Source and method

This analysis reuses the existing pinned raw-family Parquet artifact and the original JSON iterator from `summarize_raw_misc_schema.py`. The source is run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), archive SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3a3be0053`, parser manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`. The expected raw family denominator remains 42,296 snapshot rows. No Parquet reconversion or new source download is required.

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

## Interpretation limits

- A signature is a source-shape tuple from one raw effect object. It does not identify an effect or a unit and cannot be joined to a durable actor/slot identity.
- Ally/enemy are raw roster-side containers, not applier/recipient, viewer-relative, or turn-owner relations.
- Co-occurring fields do not prove that `key`, `kind`, or `label` is a canonical effect identifier, or that `turns` is a duration, expiry, action clock, or turn count.
- The additional redacted member count is not evidence that the extra field is named `value`; the actual unknown key is never emitted.
- This is not a historical event/log join, current-client capture, mechanic-support qualification, server legality result, WPR result, or production authorization.

The pinned-corpus aggregate and its final signature counts remain pending until the protected-main analysis workflow runs after integration. Synthetic tests establish the analyzer's counting and privacy contract only.
