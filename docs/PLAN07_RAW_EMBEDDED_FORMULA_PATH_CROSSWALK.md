# Plan 07 — raw embedded formula-path census

**Status:** bounded historical schema-path accounting, not formula semantics, mechanics support or parity.

## Input and reproducibility

This increment reuses the accepted aggregate-only raw/misc schema receipt [artifact 16198699041](https://github.com/AEG-1/veyra-model/actions/runs/48128271294) from run #48128271294. Its input JSON SHA-256 is `90a46099a994a21ca77dd90c37e51b743cce47ed5e40a1f73285615ac3bcb714`. That receipt is based on pinned source run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), archive SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`, manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`.

The analyzer consumes only the sanitized JSON field-path receipt; it does not reread Parquet, reconvert source data or perform another corpus download. Its validation pins the input receipt hash, source identities, raw-family row/byte/hash values, path inventory completeness, and the embedded formula subtree counts. The workflow uploads a machine-readable JSON receipt and a complete 196-row Markdown path table as `veyra-pinned-raw-embedded-formula-paths`.

## Bounded result

The `d.state.new_logs[].details.formula` subtree contains **196 paths including the object root** (195 member/item paths), drawn from **42,296 raw snapshot rows**. The root is present on **9,393** rows and absent on **32,903**; its nested object-occurrence count is **297,522**.

| Distinct JSON type among paths | Path count |
|---|---:|
| array | 2 |
| boolean | 4 |
| number | 179 |
| object | 1 |
| string | 10 |

There are **11 distinct type/shape signatures** across these paths. One path contains the fixed `{redacted_key}` marker for a dynamic member and accounts for **1,152,336** nested numeric occurrences; the original dynamic key is unavailable and is not reconstructed.

The generated artifact includes every path's independent row-presence count, absence count, nested value-occurrence count and sanitized type/shape distribution. Row presence and nested occurrences are separate denominators: arrays may yield many occurrences within one parent snapshot. Counts across paths are not event counts, and this analysis does not claim that paths co-occur within the same event.

## Interpretation limits and next work

This is an expansion of the raw path inventory in [PLAN07 raw mechanics path index](PLAN07_RAW_MECHANICS_PATH_INDEX.md), not a semantic crosswalk. The selected log-family duration/proc fields in [the effect/proc/duration crosswalk](PLAN07_EFFECT_PROC_DURATION_CROSSWALK.md) are a separate data family; similar suffixes do not establish a join or prove same event/source version.

No raw values, event bodies, IDs, identifier hashes, account/player/match names or dynamic key names are emitted. No chronology, ownership, actor/target relationship, formula interpretation, formula parity or action legality is inferred. This deliverable accounts for the sanitized field paths only; it does not classify a mechanic as supported or change code/runtime behavior. Unknown semantics remain unresolved and fail closed.
