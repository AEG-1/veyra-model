# Plan 07 — armor-penetration formula support classification

**Status:** bounded per-path classification of six of the 192 named historical formula leaves. This identifies current calculation analogues and an important target/retaliation asymmetry; it does not establish historical formula parity or prescribe a runtime rule change.

## Pinned historical evidence

The six fields are part of the 192-leaf inventory and disjoint from the merged 43 attack/exchange fields, the 31 R246 resolution fields, the ten post-multiplier stage fields, and Dusk's 17 effect/proc/duration/tick fields.

Source: sanitized coverage artifact **16062205698** from [run #47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), parser v1.0.3, manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`.

Each of the six fields is present on **932,573 / 7,016,751** standalone combat-log rows (one occurrence per parent row). Each is also present in **9,382 / 42,296** raw parent snapshots (11 player-context and 9,371 spectator-context parents), with **96,028** nested observations per field. Parent-row counts and nested occurrences are distinct denominators. They do not establish 96,028 distinct events, matches or actors, or a join to the standalone logs.

| Historical formula leaf | Standalone log parent rows / 7,016,751 | Sanitized value states | Raw snapshot parents / 42,296 | Raw nested occurrences | Current model support classification |
|---|---:|---:|---:|---:|---|
| `armor_penetration_core_ignored` | 932,573 / 7,016,751 | 43,723 nonzero / 888,850 zero | 9,382 (11 player / 9,371 spectator) | 96,028 | Structural output analogue: `armorChannels().ignored.core`; returned diagnostically under `resolveAttack().armor.defenderChannels.ignored.core`. |
| `armor_penetration_eq_ignored` | 932,573 / 7,016,751 | 39,251 nonzero / 893,322 zero | 9,382 (11 player / 9,371 spectator) | 96,028 | Structural output analogue: `armorChannels().ignored.equipment`; returned diagnostically under `resolveAttack().armor.defenderChannels.ignored.equipment`. |
| `armor_penetration_pet_ignored` | 932,573 / 7,016,751 | 39,356 nonzero / 893,217 zero | 9,382 (11 player / 9,371 spectator) | 96,028 | Structural output analogue: `armorChannels().ignored.pet`; returned diagnostically under `resolveAttack().armor.defenderChannels.ignored.pet`. |
| `armor_penetration_pct` | 932,573 / 7,016,751 | 44,280 nonzero / 888,293 zero | 9,382 (11 player / 9,371 spectator) | 96,028 | Candidate aggregate scalar for `effectivePenetration()` / `resolveAttack().armor.penetration`; numeric source equivalence is unverified. |
| `back_stab_armor_penetration_pct` | 932,573 / 7,016,751 | 25,678 nonzero / 906,895 zero | 9,382 (11 player / 9,371 spectator) | 96,028 | Possible `backStabBase` input component; current helper returns a combined poisoned-skill base plus armor buff, not this component separately. |
| `true_critical_penetration_pct` | 932,573 / 7,016,751 | 7 nonzero / 932,566 zero | 9,382 (11 player / 9,371 spectator) | 96,028 | Observed but unsupported: no true-critical penetration input, output, or rule exists in the current Engine calculation path. |

No raw numeric formula values, skill labels, participant names, IDs or private values are emitted. Numeric values are reduced to nonzero/zero states. No Parquet rows were re-read and no conversion was repeated.

## Current model calculation trace

### Effective scalar and Back Stab component

`src/core/combat_math.js` `effectivePenetration({ skillName, backStabBase, poisoned, armorPenBuff, cap })` computes:

- a skill-specific base only when the skill name is exactly `Back Stab`;
- doubles that base when the defender is poisoned;
- adds `armorPenBuff`;
- clamps the combined result to the supplied cap (default 0.95).

`src/core/engine.js` builds the buff from the actor's direct penetration buff, modifiers and active additive `armor_penetration` modifiers, then calls this helper. The returned value is exposed as `resolveAttack().armor.penetration`.

This gives `armor_penetration_pct` a **candidate aggregate scalar analogue**. It does not prove that the historical number equals the current helper output. `back_stab_armor_penetration_pct` is only a **candidate input component**: the current helper does not emit the Back Stab base separately, and its combined scalar also includes poison doubling and the armor buff. The historical field cannot be mapped one-to-one without a source-linked fixture.

### Core/equipment/pet ignored channels

`armorChannels(raw, penetration)` clamps penetration to 0–0.95, normalizes the three raw channel values to nonnegative finite numbers, then returns `raw`, `used` and `ignored` core/equipment/pet channel breakdowns. The three historical ignored leaves have structural counterparts in `armorChannels().ignored.{core,equipment,pet}`; the current Engine exposes those values under `resolveAttack().armor.defenderChannels`.

**Important limitation:** the Engine's `defenseUsed` value is assigned from `armorChannels()` and is returned in the `armor` diagnostic object. It is not passed into `exchangeBase()` or `deterministicDamage()` as adjusted defender channels. These fields are therefore supported as **diagnostic output analogues**, not evidence that the current model applies the ignored core/equipment/pet amounts to target-side damage.

### Target/retaliation asymmetry

`deterministicDamage()` accepts an `armorPenetration` parameter but uses it in `retaliationAfterTurnBonus` to scale `retalBase`. The target-side stages (`afterSkill`, `afterOutgoing`, `afterPowerSlash`, `afterTurnBonus`, `afterGlobal`, `afterExchangeBuff` and `preCritTarget`) do not use that parameter. As currently implemented, increasing `armorPenetration` leaves target-side deterministic damage unchanged while reducing retaliation damage.

This is now explicitly tested. The test does not declare this asymmetry to be the historical server rule or a bug; it records the current model contract so it cannot be mistaken for target-side armor application. Any correction requires a corroborated source-linked equation and regression evidence; field-name similarity alone is insufficient.

### True-critical penetration

The historical `true_critical_penetration_pct` path is present on every observed log parent, but only **7** rows have a nonzero numeric state. The current Engine/combat-math path has critical chance/trigger/multiplier handling, but no true-critical penetration input or separate rule. This field is **observed but unsupported** in the current model. Do not fold it into `criticalChance`, `criticalMultiplier`, `effectivePenetration` or the generic `armorPenBuff` without new source evidence.

## R246 adapter boundary

The six fields are not named in R246's `ACTOR_ATTACK_FIELDS`, `TARGET_DEFENSE_FIELDS`, `EXCHANGE_FIELDS` or `RESOLUTION_FIELDS` projections. R246 nevertheless preserves them in the current attack observation's complete `rawFormula` and `formulaFieldsPresent` list. The new contract verifies this raw preservation and asserts that the six fields are not silently promoted into an invented typed projection.

## Regression evidence

Added `tests/armor-penetration-formula-support.cjs` to `npm run test:smoke`. It verifies:

- all six historical field names survive R246 raw formula observation and remain absent from the typed actor/target/exchange/resolution maps;
- Back Stab gating, poison doubling, additive buff, lower clamp and 95% cap for `effectivePenetration()`;
- core/equipment/pet `armorChannels().ignored` and `.used` values at ordinary, capped and negative penetration inputs;
- with identical target/retaliation inputs, changing `deterministicDamage().armorPenetration` leaves target damage unchanged and reduces the retaliation branch, including the cap boundary.

These are current helper/adapter regressions, not historical replay or value-level equivalence.

## Disposition

| Field(s) | Support class |
|---|---|
| `armor_penetration_core_ignored`, `armor_penetration_eq_ignored`, `armor_penetration_pet_ignored` | Diagnostic output analogues to current ignored channel calculations |
| `armor_penetration_pct` | Candidate combined scalar output; not value-verified |
| `back_stab_armor_penetration_pct` | Candidate Back Stab input component; not separately output by current helper |
| `true_critical_penetration_pct` | Observed but unsupported; no current true-critical penetration rule |

No historical row join, exact numeric parity, target-side armor application, or true-critical penetration implementation is established. Production submission remains locked.
