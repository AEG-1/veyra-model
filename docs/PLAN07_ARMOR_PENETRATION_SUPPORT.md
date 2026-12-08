# Plan 07 — armor-penetration path support crosswalk

**Status:** bounded classification of six historical formula leaves. The current model has a scalar penetration helper and per-channel diagnostic decomposition, but the target-side application boundary remains unresolved. This is not historical value parity or a source-derived formula correction.

## Pinned source accounting

The six paths are in the 192 named scalar-leaf formula inventory from sanitized coverage artifact **16062205698**, source run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), parser v1.0.3. The manifest SHA-256 is **4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72**. No Parquet rows were re-read or reconverted, and no raw formula values or participant identifiers are emitted.

| Historical formula path | Standalone log rows with path / 7,016,751 | Standalone scalar occurrences | Log value states | Raw parent snapshots with path / 42,296 | Raw player / spectator parents | Nested raw-event occurrences |
|---|---:|---:|---|---:|---:|---:|
| `armor_penetration_pct` | 932,573 | 932,573 | nonzero 44,280; zero 888,293 | 9,382 | 11 / 9,371 | 96,028 |
| `back_stab_armor_penetration_pct` | 932,573 | 932,573 | nonzero 25,678; zero 906,895 | 9,382 | 11 / 9,371 | 96,028 |
| `true_critical_penetration_pct` | 932,573 | 932,573 | nonzero 7; zero 932,566 | 9,382 | 11 / 9,371 | 96,028 |
| `armor_penetration_core_ignored` | 932,573 | 932,573 | nonzero 43,723; zero 888,850 | 9,382 | 11 / 9,371 | 96,028 |
| `armor_penetration_eq_ignored` | 932,573 | 932,573 | nonzero 39,251; zero 893,322 | 9,382 | 11 / 9,371 | 96,028 |
| `armor_penetration_pet_ignored` | 932,573 | 932,573 | nonzero 39,356; zero 893,217 | 9,382 | 11 / 9,371 | 96,028 |

The standalone log value states are numeric zero/nonzero categories; “nonzero” does not assert positive values or reveal their magnitude. The raw family counts are parent snapshot rows, split into 56 player-context and 42,240 spectator-context snapshots. The 96,028 count is nested formula occurrences inside embedded `new_logs`, not parent rows or unique matches. Equal marginals across the six paths do not establish that all fields co-occur in the same event, share the same actor, or have a common calculation boundary. Raw nested value-state categories are not reconciled to these occurrence totals and are intentionally not collapsed into a single raw scalar denominator.

## Current source and calculator crosswalk

| Historical field | Current code analogue | Support classification | Limitation |
|---|---|---|---|
| `armor_penetration_pct` | `src/core/combat_math.js` `effectivePenetration()`; returned as `resolveAttack().armor.penetration` | Scalar output candidate | The current scalar is computed from Back Stab base penetration plus external buffs, clamped to a cap. This is a candidate correspondence; no source value or field-specific historical equation is available. |
| `back_stab_armor_penetration_pct` | `resolveAttack()` passes `attacker.backStabPenetration` as `backStabBase` to `effectivePenetration()` | Candidate skill-specific base input | The function doubles the base only for a Back Stab against a poisoned defender, then adds external armor-penetration buffs. The historical field name does not prove it is identical to the current input or conditional rule. |
| `true_critical_penetration_pct` | No current `trueCritical` or true-critical penetration consumer found in `src/core/combat_math.js` / `src/core/engine.js` | Observed, no maintained consumer | Do not alias it to ordinary Back Stab / external penetration or invent a true-critical path. |
| `armor_penetration_core_ignored` | `src/core/combat_math.js` `armorChannels().ignored.core`; returned under `resolveAttack().armor.defenderChannels.ignored.core` | Direct diagnostic-output analogue | The channel breakdown is returned as an observation/diagnostic. The computed channels are not passed into `exchangeBase()` as adjusted defense values. |
| `armor_penetration_eq_ignored` | `armorChannels().ignored.equipment`; returned under `armor.defenderChannels.ignored.equipment` | Direct diagnostic-output analogue | Same limitation: the diagnostic decomposition is not applied to the target-side exchange calculation. |
| `armor_penetration_pet_ignored` | `armorChannels().ignored.pet`; returned under `armor.defenderChannels.ignored.pet` | Direct diagnostic-output analogue | Same limitation: the diagnostic decomposition is not applied to the target-side exchange calculation. |

## Important implementation boundary for Tech Lead review

Current `src/core/engine.js` does the following:

1. Calls `effectivePenetration()` to calculate scalar `pen`.
2. Calls `armorChannels()` with the defender's current core, equipment and pet defense values, producing `raw`, `used` and `ignored` channel objects.
3. Passes `defenderWithCurrentPet` (the original current defense profile), not `defenseUsed.used`, into `exchangeBase()`.
4. Returns `defenseUsed` under `armor.defenderChannels` as part of the exchange result.
5. Passes scalar `pen` into `deterministicDamage()`; the current calculator applies this scalar to the **retaliation** base, while target-side damage stages do not consume that argument.

Consequently, the three historical per-channel ignored fields have diagnostic output analogues, but the current code does not feed the corresponding adjusted defense channels into target-side base damage. This may be an intentional model boundary or an unimplemented target-side rule; the sanitized coverage artifact has no values or source-linked event arithmetic to decide. This finding was raised in the live dispatch for Tech Lead review. No Engine formula was changed in this PR.

## Regression coverage and disposition

The existing `tests/live-combat-stat-observation-r246-contract.cjs` is extended to assert:

- all six historical field names are retained in R246 `rawFormula` and `formulaFieldsPresent`, without inventing explicit attack/exchange projection fields;
- the current Back Stab / poison / buff candidate path returns its existing capped scalar penetration;
- `armorChannels()` produces the expected core/equipment/pet `used` and `ignored` diagnostics;
- changing only `deterministicDamage().armorPenetration` leaves the target damage stages unchanged and changes the retaliation branch.

These are synthetic tests of maintained behavior, not historical replay or numerical equivalence. The 6 paths are classified as **3 diagnostic-output analogues, 1 scalar-output candidate, 1 candidate Back Stab base input, and 1 unmodeled true-critical field**. Target-side armor application remains unresolved and is not promoted to supported historical mechanics. Production submission remains locked.
