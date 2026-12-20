# Plan 07 — advanced-retaliation score path support

**Status:** five-path historical field accounting and raw-preservation regression. This is not a reconstruction of an advanced-retaliation score, an activation rule, or a parity claim.

## Scope and pinned evidence

This slice covers exactly:

- `advanced_retaliation_score_attacker`
- `advanced_retaliation_score_defender`
- `advanced_retaliation_score_advantage`
- `advanced_retaliation_score_winner`
- `advanced_retaliation_uses_own_stats`

These are distinct from the ordinary exchange fields `exchange_attacker_score`, `exchange_defender_score`, `exchange_advantage_score`, and `exchange_winner`, which are already accounted for by the 43-path attack/exchange crosswalk. They are also distinct from the 31-path resolution fields `retaliation_token_multiplier` and `clash_retaliation_token_multiplier`; those are damage multipliers, not score values.

Source: sanitized coverage artifact **16062205698** from run [#47816824681](https://github.com/Aeg-1/veyra-model/actions/runs/47816824681), parser v1.0.3, source archive SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`, manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`. Only sanitized aggregate counts and type/shape states are used. No raw source values, names, IDs, match identifiers or event bodies are reproduced.

Denominators are **7,016,751** standalone log rows and **42,296** raw state snapshot parents, split **56 player-perspective** and **42,240 spectator-perspective** parents. Raw nested log occurrences are counted separately from snapshot parents.

## Field-level presence

All five paths are present on **932,573 / 7,016,751** standalone log rows. Each is also present in **9,382 / 42,296** raw snapshot parents (**11 player / 9,371 spectator**) and has **96,028** nested raw-log occurrences. Equal marginals do not establish that these paths co-occur on the same nested event or describe the same score calculation.

| Historical formula leaf | Standalone log value-state counts |
|---|---|
| `advanced_retaliation_score_attacker` | nonzero number: 23,889; zero number: 908,684 |
| `advanced_retaliation_score_defender` | nonzero number: 23,888; zero number: 908,685 |
| `advanced_retaliation_score_advantage` | nonzero number: 23,889; zero number: 908,684 |
| `advanced_retaliation_score_winner` | nonempty string: 23,889; empty string: 908,684 |
| `advanced_retaliation_uses_own_stats` | nonzero number: 23,889; zero number: 908,684 |

The field-specific state buckets are mutually exclusive within each standalone-log path and sum to its row-presence count. The sanitized output provides only zero/nonzero numeric classes and empty/nonempty string classes, not the underlying score values, winner labels, or the numeric encoding of `advanced_retaliation_uses_own_stats`. In particular, `advanced_retaliation_uses_own_stats` is serialized as a **number** in this manifest, not a JSON boolean. Do not convert it to true/false or infer the meaning of a nonzero value.

## Current model boundary

The maintained ordinary scoring path is deliberately narrower:

- `src/core/combat_math.js:50` defines `clashScore(core, equipment) = core + 0.5 × equipment`.
- `src/core/combat_math.js:52-83` implements `exchangeBase()` for the ordinary, defense and Magic Knight families. It returns `targetBase` and `retalBase`; the retaliation base uses the defender's defense core/equipment/pet-defense contribution with a branch on the ordinary `attackerWins` result.
- `src/core/engine.js:471-488` derives ordinary `attackerWins` and `defenseWins` from `clashScore()`, then calls `exchangeBase()`. The emitted `clash` result exposes ordinary attacker/defender scores and those two booleans.

This code demonstrates ordinary attack/defense score comparison and an ordinary retaliation damage base. It does **not** implement a named advanced-retaliation score family, consume any of these five historical fields, select an `advanced_retaliation_uses_own_stats` mode, or establish a source-to-target event binding. The existing adapter's `EXCHANGE_FIELDS` and `RESOLUTION_FIELDS` likewise contain the ordinary exchange and damage-retaliation paths only. The five paths therefore remain raw formula observations and are not projected into either typed object.

No inferred alias is made between the historical advanced-retaliation fields and `clashScore()`, `exchangeBase()`, or the ordinary `exchange_*_score` paths. The matching 932,573-row marginals are not an event-level join.

## Regression evidence and disposition

`tests/advanced-retaliation-score-formula-support.cjs`, registered in `npm run test:smoke`, verifies:

- all five fields remain unchanged in R246 `rawFormula` and `formulaFieldsPresent`;
- none is included in the adapter's named `EXCHANGE_FIELDS` or `RESOLUTION_FIELDS`;
- ordinary exchange and resolution projections remain empty for a synthetic row containing only these five fields;
- numeric zero values, the empty winner string, and the numeric type of `advanced_retaliation_uses_own_stats` survive without coercion;
- a non-attack row retains the same source formula in its generic raw log observation and does not enter the attack projection; and
- extraction does not mutate either synthetic source payload.

These are Tier 1 synthetic adapter-contract tests. They validate preservation and non-mapping, not historical formula arithmetic, winner semantics, whether scores are compared or how ties resolve, actor/defender ownership, the `uses_own_stats` flag semantics, event activation, or parity against Engine output.

| Evidence layer | Result |
|---|---|
| Historical inventory | **5 / 5 paths observed** with distinct log-row, raw-parent and nested-occurrence denominators |
| Existing ordinary scoring | **Related helper surface only**; not evidence of advanced-retaliation equivalence |
| R246 preservation | **5 / 5 raw-preserved**; no ordinary exchange or resolution mapping added |
| Numeric `uses_own_stats` semantics / score winner rules | **Unresolved** |
| Historical event linkage / arithmetic parity | **Unverified** |
| Production behavior | **Unchanged; submission remains locked** |

Production submission and activation remain locked.
