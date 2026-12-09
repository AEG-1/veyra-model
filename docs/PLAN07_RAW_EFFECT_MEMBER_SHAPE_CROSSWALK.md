# Plan 07 — historical roster effect-member shape crosswalk

**Status:** accepted aggregate-schema evidence compared with the current R244 diagnostic boundary. No historical effect semantics, ownership, lifecycle or clock mapping is claimed.

## Pinned source and method

This crosswalk selects paths from accepted aggregate-only raw/misc schema [artifact 16198699041](https://github.com/AEG-1/veyra-model/actions/runs/48128271294/artifacts/16198699041), analysis run [#48128271294](https://github.com/AEG-1/veyra-model/actions/runs/48128271294). Input JSON SHA-256: `90a46099a994a21ca77dd90c37e51b743cce47ed5e40a1f73285615ac3bcb714`. Source Parquet run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), archive SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`, parser manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`.

The raw-family receipt contains a complete, non-truncated path inventory over 42,296 snapshot rows. This deterministic selection does not reread/reconvert Parquet, publish raw values/IDs, join logs/turns, or reconstruct dynamic member names.

## Observed historical raw paths

All row counts use **42,296 raw snapshot rows**. “Rows present” means at least one matching nested path occurrence in that snapshot; “nested occurrences” counts values across redacted roster slots and can exceed snapshot rows. Child-member rows absent are snapshots without matching effect entries, not a per-effect count of missing fields.

### Ally-side roster

| Path suffix | Rows present | Rows absent | Nested occurrences | Type / shape |
|---|---:|---:|---:|---|
| `effects` | 42,296 | 0 | 53,305 | array: empty 29,789; nonempty 23,516 |
| `effects[]` | 20,351 | 21,945 | 34,953 | object: nonempty 34,953 |
| `effects[].key` | 20,351 | 21,945 | 34,953 | string: nonempty 34,953 |
| `effects[].kind` | 20,351 | 21,945 | 34,953 | string: nonempty 34,953 |
| `effects[].label` | 20,351 | 21,945 | 34,953 | string: nonempty 34,953 |
| `effects[].turns` | 20,351 | 21,945 | 34,953 | number: positive 32,345; zero 2,608 |
| `effects[].{redacted_key}` | 20,351 | 21,945 | 34,953 | string: empty 1,774; nonempty 33,179 |

### Enemy-side roster

| Path suffix | Rows present | Rows absent | Nested occurrences | Type / shape |
|---|---:|---:|---:|---|
| `effects` | 42,296 | 0 | 53,263 | array: empty 28,596; nonempty 24,667 |
| `effects[]` | 21,306 | 20,990 | 35,823 | object: nonempty 35,823 |
| `effects[].key` | 21,306 | 20,990 | 35,823 | string: nonempty 35,823 |
| `effects[].kind` | 21,306 | 20,990 | 35,823 | string: nonempty 35,823 |
| `effects[].label` | 21,306 | 20,990 | 35,823 | string: nonempty 35,823 |
| `effects[].turns` | 21,306 | 20,990 | 35,823 | number: positive 32,790; zero 3,033 |
| `effects[].{redacted_key}` | 21,306 | 20,990 | 35,823 | string: empty 1,637; nonempty 34,186 |

These are independent per-side marginals, pooled over all roster slots. They do not identify unique players/units, prove same-unit member co-occurrence, or join a historical effect to an event or actor.

## Follow-up same-object census — fifth field-name reconciliation

The protected-main scan [#48397025128](https://github.com/AEG-1/veyra-model/actions/runs/48397025128) uploaded same-object receipt [16332380581](https://github.com/AEG-1/veyra-model/actions/runs/48397025128/artifacts/16332380581), reusing the exact pinned raw Parquet file from [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681) (42,296 snapshots; raw file SHA-256 `766137234de96b43ec684702299c6f8cd14c57b52bbe1e67f87d565b9a5d7d1c`).

The analyzer counts signatures within each actual effect object. Across 70,776 objects (34,953 ally and 35,823 enemy), it found exactly six signatures. In all six:
- `key`, `kind`, and `label` are nonempty strings;
- `turns` is a positive or zero number;
- `value` is a present empty or nonempty string;
- `unmodeled_member_count_bucket` is `zero`.

The side-specific `value` counts reconcile to the older redacted path marginals:
| Side | Empty-string `value` | Nonempty-string `value` | Total objects |
|---|---:|---:|---:|
| ally | 1,774 | 33,179 | 34,953 |
| enemy | 1,637 | 34,186 | 35,823 |
| **Total** | **3,411** | **67,365** | **70,776** |

This establishes the fifth field **name** as `value` within the fixed five-field observed object shape and explains the older path-only `{redacted_key}` path. It does not reveal any raw value string. The values are strings throughout this corpus, including empty strings; this is not evidence of a numeric modifier, magnitude, percentage, stack count, duration, owner, applier, recipient, expiry or clock. The earlier field-path receipt remains a marginal path inventory; the separate object census supplies the same-object co-occurrence and fixed-key count.

The Engine boundary in [PR #455](https://github.com/AEG-1/veyra-model/pull/455) therefore remains unchanged: page effects stay diagnostic-only and are not forwarded to simulator-owned native `unit.effects`.

## Reconciliation to current R244

Merged [PR #386](https://github.com/AEG-1/veyra-model/pull/386) adds `effectMemberFieldObservations` on the R244 current-client normalized roster. Its fixed `EFFECT_SOURCE_FIELDS` allowlist is `key`, `kind`, `label`, `turns`, and `value`. For each element in a nonempty effects array, the adapter records source-shape labels and an `unmodeledMemberCount`; it does not publish unknown member names or values.

The adapter shape labels distinguish absent/undefined/null, whitespace-trimmed empty/nonempty strings, numeric negative/zero/positive/non-finite, boolean true/false, empty/nonempty arrays, empty/nonempty objects and malformed types. The [R244 regression](../tests/game-client-effects-field-state.cjs) covers missing/null/empty/nonempty containers; absent/null/empty/zero/false/wrong-type element fields; a redacted unmodeled member count; suppression of unknown names/values; and the invariant that diagnostic observations are not forwarded into native Engine roster input.

| Historical observation | R244 diagnostic relationship | Evidence status |
|---|---|---|
| `key`, `kind`, `label` are nonempty strings across all 34,953 ally and 35,823 enemy effect-object occurrences in the receipt | Same three names are fixed observation fields; normalized display strings are separate | Field-name/type-shape correspondence only |
| `turns` is numeric for all counted objects; explicit zero occurs on both sides | Same name is observed with source-state labels; normalized adapter accepts finite values `>= 0` | Type/shape compatibility only; no unit/clock/owner/expiry meaning established |
| The fifth historical member path was redacted in the path-only receipt; a separate same-object census finds exactly the five fixed fields and zero other member keys | R244 allowlists `key`, `kind`, `label`, `turns`, and `value` for source-shape observation | **Field-name reconciliation only:** the redacted fifth path is `value` by the same-object fixed-field census; no value semantics are established |
| The historical named member paths show string/string/string/number distributions | R244 tests also exercise null, undefined, boolean, array, object and malformed member shapes | Those extra states are current fixture coverage, not observed historical states in these paths |

The historical nested occurrence count for each child path equals the corresponding effect-object count. This is consistent with those paths being observed at each nested occurrence in the receipt, but the aggregate does not disclose per-object bodies or preserve cross-field co-occurrence keys. The separate R244 fixture is proof of the adapter's diagnostic behavior, not a historical schema join.

**Native Engine boundary:** the normalized R244 projection retains the bounded page effects for display/diagnostic observation, but `buildGameClientNativeEngineInputResearch244()` does not copy that array into native `unit.effects`. The Engine property is reserved for simulator-owned modifier/clock records, whose numeric multipliers, ownership/applier and expiry behavior have separate internal contracts. The bridge carries only the source container's presence/state metadata and starts the Engine ledger empty. This prevents a page display `kind`, `key` or `value` from being interpreted as a validated `buff`/`debuff`, internal multiplier or Engine clock. It does not assert that the page has no effects; the source observations remain available in the normalized projection, and any later mapping requires effect-specific current-source evidence and tests.

## Interpretation limits and next work

- The older path-only receipt redacted its fifth field name. The subsequent same-object census reconciles that field to `value` by elimination from the exact five-field object shape; this is a field-name observation only, not a semantic interpretation.
- Path row absence is a snapshot-level denominator, not a missing/null count inside each effect object. The historical source receipt cannot provide that per-member state breakdown.
- Observed `key/kind/label/turns` fields do not establish canonical effect identity, applier, recipient, owner, stack policy, lifecycle, expiry boundary, action phase or clock.
- Equal nested counts do not establish actor ownership, event joins, or equivalence with similarly named log-family `d.details.formula.*` paths.
- R244's per-member source-shape observations remain diagnostic-only and are not passed into the native Engine roster. This crosswalk does not qualify mechanics, alter runtime behavior or prove server legality.

This closes only the bounded schema-to-diagnostic-shape reconciliation. It complements [the raw mechanics path index](PLAN07_RAW_MECHANICS_PATH_INDEX.md) and the separate log-family effect/proc/duration crosswalk.
