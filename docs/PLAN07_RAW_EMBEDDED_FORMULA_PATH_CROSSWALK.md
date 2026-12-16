# Plan 07 — raw embedded formula-path census

**Status:** bounded historical schema-path accounting with exact one-to-one documentation coverage for 192 named documented paths (190 scalar leaves plus two array-valued parents). This is not formula semantics, mechanics qualification or parity.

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

## Canonical per-path documentation reconciliation

The 192 named documented paths in the raw embedded formula subtree comprise **190 scalar leaves and two array-valued parents** (`attack_notes` and `defense_notes`). All 192 are covered exactly once by the existing path-level PLAN07 crosswalk tables. A fail-closed check in `scripts/historical_pvp_corpus/summarize_raw_embedded_formula_paths.py` reads only those fixed table sections and verifies their union against the accepted sanitized raw path receipt, including the pinned JSON type for each documented scalar or array parent. The check emits the document membership for each path in the generated aggregate JSON and Markdown; no additional source-data scan is required.

| Existing canonical crosswalk | Named documented paths |
|---|---:|
| [Attack, defense and exchange](PLAN07_FORMULA_ATTACK_EXCHANGE_SUPPORT.md) | 43 |
| [Damage resolution and critical stages](PLAN07_FORMULA_RESOLUTION_SUPPORT.md) | 31 |
| [Post-multiplier damage stages](PLAN07_FORMULA_DAMAGE_STAGE_OUTPUT_SUPPORT.md) | 10 |
| [Advanced-retaliation score](PLAN07_FORMULA_ADVANCED_RETALIATION_SCORE_SUPPORT.md) | 5 |
| [Armor penetration](PLAN07_FORMULA_ARMOR_PENETRATION_SUPPORT.md) | 6 |
| [Auxiliary observations](PLAN07_FORMULA_AUXILIARY_OBSERVATION_SUPPORT.md) | 15 |
| [Cost, resource and cooldown](PLAN07_FORMULA_COST_RESOURCE_COOLDOWN_SUPPORT.md) | 12 |
| [Counter and splash](PLAN07_FORMULA_COUNTER_SPLASH_SUPPORT.md) | 5 |
| [Exchange participant snapshots](PLAN07_FORMULA_EXCHANGE_PARTICIPANT_SUPPORT.md) | 16 |
| [Healing and Revive](PLAN07_FORMULA_HEALING_REVIVE_SUPPORT.md) | 13 |
| [Mana Shield inputs](PLAN07_FORMULA_MANA_SHIELD_INPUT_SUPPORT.md) | 3 |
| [Retaliation](PLAN07_FORMULA_RETALIATION_SUPPORT.md) | 2 |
| [Shield and damage application](PLAN07_FORMULA_SHIELD_DAMAGE_SUPPORT.md) | 11 |
| [True-critical observations](PLAN07_FORMULA_TRUE_CRITICAL_SUPPORT.md) | 3 |
| [Effect, proc, duration and tick](PLAN07_EFFECT_PROC_DURATION_CROSSWALK.md) | 17 |
| **Total** | **192** |

The check requires 192 unique raw named documented paths (190 scalar leaves plus two array-valued parents), 192 unique table memberships, 15 documents, and zero missing, unexpected or duplicate memberships. Both named array parents are type-checked as arrays and included in the documentation denominator. The formula object root, the two string array-item markers (`attack_notes[]`, `defense_notes[]`), and the single numeric `{redacted_key}` dynamic-member marker remain separate from that denominator.

This closes documentation-path accounting only. It does not turn a path's appearance in a crosswalk into an implemented or tested mechanic; each document retains its own field-level classification and explicit support limitations. Field names, source-shape counts and documentation membership do not establish event co-occurrence, actor ownership, formulas, parity, server behavior or action legality.

## Interpretation limits and next work

This is an expansion of the raw path inventory in [PLAN07 raw mechanics path index](PLAN07_RAW_MECHANICS_PATH_INDEX.md), not a semantic crosswalk. The selected log-family duration/proc fields in [the effect/proc/duration crosswalk](PLAN07_EFFECT_PROC_DURATION_CROSSWALK.md) are a separate data family; similar suffixes do not establish a join or prove same event/source version.

No raw values, event bodies, IDs, identifier hashes, account/player/match names or dynamic key names are emitted. No chronology, ownership, actor/target relationship, formula interpretation, formula parity or action legality is inferred. This deliverable accounts for the sanitized field paths only; it does not classify a mechanic as supported or change code/runtime behavior. Unknown semantics remain unresolved and fail closed.
