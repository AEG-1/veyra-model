# Plan 07 — Last Dawn retaliation formula support

**Status:** bounded two-path historical inventory crosswalk and synthetic current-helper contract. This is not historical event linkage, source-value parity, or evidence of an activated Engine path.

## Scope and source

This slice covers exactly:

- `retaliation_base`
- `retaliation_rate`

These are separate from the resolution crosswalk's `retaliation_token_multiplier` and `clash_retaliation_token_multiplier`. The latter remain separate fields and are not aliases for either input below.

The pinned sanitized evidence is coverage artifact **16062205698**, generated from parser v1.0.3 and source archive SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3a3be0053`; manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`. No raw values, names, account/player IDs, match identifiers, or event bodies are reproduced.

The standalone log denominator is **7,016,751** rows. The raw snapshot-parent denominator is **42,296** rows, split into **56 player** and **42,240 spectator** parents. Nested log occurrences are counted separately from parent rows.

## Field-level presence

| Historical formula leaf | Standalone log rows present | Present-value state | Raw parent rows present (player / spectator) | Nested occurrences |
|---|---:|---|---:|---:|
| `retaliation_base` | 182,480 | nonzero number: 182,480 | 1,261 (6 / 1,255) | 8,733 |
| `retaliation_rate` | 182,480 | nonzero number: 182,480 | 1,261 (6 / 1,255) | 8,733 |

For the two raw paths, the present-parent state bucket is also `number:number_nonzero`. The identical path marginals do **not** prove that the two fields co-occur on the same log row, belong to the same action, or describe the same actor/recipient pair. Raw player/spectator counts classify snapshot perspective, not event ownership. Nested occurrences are not independent parents, and no per-match join or raw numeric value was used.

## Current maintained helper boundary

`src/core/effects.js:953-966` exports `kaelanHealRetaliation(target, inputs)`. It requires finite nonnegative `retaliationBase`, `retaliationRate`, `globalDamageMultiplier`, and `targetDamageTakenMultiplier`; missing or invalid inputs return `unknown_retaliation_inputs` without applying damage. The maintained helper computes:

`jsRound(retaliationBase × retaliationRate × globalDamageMultiplier × targetDamageTakenMultiplier)`

and passes that amount to `applyDamage()` with the `Kaelan's Last Dawn` / `heal_retaliation` source/tag. The defaults are `globalDamageMultiplier = 0.5` and `targetDamageTakenMultiplier = 1`. The source comment explicitly distinguishes the `retaliation_base` input from the recipient's max HP.

This is an explicit standalone helper. A static inspection of `src/core/engine.js` finds no call to `kaelanHealRetaliation()`; therefore this helper is not evidence of an integrated attack/Heal lifecycle, skill activation, trigger probability, target selection, or a historical event mapping. The two historical names are **candidate input analogues only**. They are not converted into Engine state or model behavior.

## Regression evidence and disposition

`tests/retaliation-formula-support.cjs`, registered in `npm run test:smoke`, checks:

- explicit helper arithmetic with supplied base/rate/global/recipient multipliers and the resulting target HP change;
- the helper's two multiplier defaults;
- missing and negative inputs fail closed without mutating target HP;
- both historical path names remain in R246 `rawFormula` / `formulaFieldsPresent` for a synthetic attack but are not added to typed exchange/resolution fields;
- the same two fields remain generic effect observations on a non-attack event; and
- the read-only adapter does not mutate its input payload.

These are Tier 1 synthetic helper and adapter contracts. They do not validate historical numeric values, same-row co-occurrence, source/recipient roles, event activation, or formula parity.

| Evidence layer | Result |
|---|---|
| Historical inventory | **2 / 2 paths observed** with distinct standalone-log and raw-parent/nested denominators |
| Current helper arithmetic | **Direct helper contract tested**; standalone only |
| R246 preservation | **2 / 2 raw-preserved**; no typed mapping added |
| Historical event binding / source-value parity | **Unverified** |
| Engine activation / production behavior | **Not established; unchanged** |

Production submission remains locked.
