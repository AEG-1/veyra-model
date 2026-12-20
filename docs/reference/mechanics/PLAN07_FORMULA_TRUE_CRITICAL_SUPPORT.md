# Plan 07 — true-critical observation support

**Status:** bounded three-path historical shape inventory and raw-preservation contract. No true-critical mechanics, event joins, or numeric formula parity are inferred.

## Scope and pinned evidence

This slice covers exactly:

- `true_critical_hit`
- `true_critical_pet_def_ignored`
- `true_critical_streak`

It is separate from the already documented `true_critical_penetration_pct` path in [the armor/penetration crosswalk](PLAN07_FORMULA_ARMOR_PENETRATION_SUPPORT.md), and from the ordinary `critical_chance`, `critical_triggered`, `critical_multiplier` and retaliation-critical fields in the [resolution crosswalk](PLAN07_FORMULA_RESOLUTION_SUPPORT.md). The fields are not treated as aliases.

Source: sanitized coverage artifact **16062205698** from run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), parser v1.0.3, source archive SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3a3be0053`, manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`. Only aggregate counts and type/shape summaries are used; no raw values, names, identifiers or event bodies are reproduced.

The standalone log denominator is **7,016,751** rows. The raw snapshot-parent denominator is **42,296** rows (56 player-perspective and 42,240 spectator-perspective). The raw nested log occurrences are a separate observation unit and are not joined to standalone log rows.

## Field-level presence and value shape

| Historical formula leaf | Standalone log rows present / 7,016,751 | Sanitized value states | Raw snapshot parents present / 42,296 (player / spectator) | Nested raw-log occurrences |
|---|---:|---|---:|---:|
| `true_critical_hit` | 932,573 | boolean false: 932,566; boolean true: 7 | 9,382 (11 / 9,371) | 96,028 |
| `true_critical_pet_def_ignored` | 932,573 | numeric zero: 932,566; numeric nonzero: 7 | 9,382 (11 / 9,371) | 96,028 |
| `true_critical_streak` | 932,573 | numeric zero: 932,279; numeric nonzero: 294 | 9,382 (11 / 9,371) | 96,028 |

The equal 932,573 standalone row marginals do **not** establish same-row event co-occurrence or that a true hit, ignored pet defense, and streak value describe the same attack. In particular, the two fields with seven nonzero rows have matching counts, but count equality is not evidence that those seven rows are the same rows.

For raw snapshot context, each path is present in 9,382 parent snapshots (11 player-perspective and 9,371 spectator-perspective), with 96,028 nested occurrences counted separately. Parent value-state aggregates are not a row-level link to standalone logs and should not be subtracted from or reconciled against nested occurrence counts.

## Current implementation boundary

The current Engine has an explicit ordinary critical lane: `src/core/engine.js` derives an attack critical chance from the actor and known riders, calls the deterministic `trigger(..., 'critical')` path, and records ordinary critical outputs. R246 projects `critical_chance`, `critical_triggered` and `critical_multiplier` into the typed resolution observation.

The current source does not expose a separate `trueCriticalHit`, `trueCriticalPetDefenseIgnored` or `trueCriticalStreak` input/output contract. The armor crosswalk also documents `true_critical_penetration_pct` as observed but unsupported: there is no current true-critical penetration input or rule. The normal critical trigger/multiplier and the separate penetration observation do not establish a true-critical implementation.

Consequently these three paths remain generic R246 `rawFormula` observations. They are not projected into the ordinary `RESOLUTION_FIELDS` or `EXCHANGE_FIELDS`, and are not used to mutate model state. No rule is inferred for the seven true-hit rows, the seven nonzero ignored-pet-defense rows, or the 294 nonzero streak rows. No true-critical eligibility, probability, streak reset, target-defense bypass, owner, trigger order, or formula parity is established.

## Regression evidence and disposition

`tests/true-critical-observation-formula-support.cjs`, registered in `npm run test:smoke`, verifies that:

- all three paths remain in complete raw formula observations and `formulaFieldsPresent`;
- none is silently added to the ordinary exchange or resolution projection;
- boolean false/true stays boolean and numeric zero/nonzero stays numeric;
- the existing ordinary critical fields continue to project through their separate resolution contract without fabricating any true-critical field;
- non-attack rows retain the three paths as generic formula data and do not enter the attack projection; and
- the read-only adapter does not mutate its synthetic input.

These are Tier 1 synthetic adapter-contract tests. They prove preservation and separation only; they do not reconstruct historical rare-event rows, join the similar rare marginals, validate any numeric value, or implement a true-critical rule.

| Evidence layer | Result |
|---|---|
| Historical inventory | **3 / 3 paths observed** with distinct standalone-log, raw-parent and nested-occurrence denominators |
| Value shape | **1 boolean field; 2 numeric fields**, preserving false/zero states |
| Current ordinary critical support | **Separate typed lane**; no true-critical semantic equivalence established |
| R246 preservation | **3 / 3 raw-preserved**; no ordinary critical/exchange mapping added |
| Historical event linkage / true-critical arithmetic | **Unverified / unsupported** |
| Production behavior | **Unchanged; submission remains locked** |

Production submission and activation remain locked.
