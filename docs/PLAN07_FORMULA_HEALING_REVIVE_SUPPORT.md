# Plan 07 — healing and revive formula support classification

**Status:** bounded path-by-path accounting of 13 historical formula leaves from the 192-path inventory. The source evidence establishes path presence and type-state marginals. The maintained Engine contains Heal, passive-heal, event-time applied-heal and Revive paths, but no historical row/event join establishes that a given field supplied a specific helper argument or output.

## Scope and pinned evidence

This slice covers exactly these 13 scalar paths:

- `actor_cleric_passive_heal`, `actual_healed`, `heal_amount`, `heal_rate`, `healed`, `healing_reduction`, `max_hp_rate`, `raw_heal`, `recipient_max_hp`, `revive_hp`, `revive_rate`, `source_max_hp`, and `target_hp_max`.

It excludes `poison_healing_reduction_active` and the other 16 paths in Dusk's separate effect/proc/duration/tick crosswalk. `max_hp_rate` is not conflated with the separately owned `tick_max_hp_rate`.

The source is sanitized coverage artifact **16062205698** from run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), parser v1.0.3; manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`. This uses the already validated aggregate manifest, not a new Parquet scan or reconversion.

Denominators remain separate:
- Standalone combat logs: **7,016,751** parent rows; the log family's version and viewer perspective are unknown.
- Raw snapshots: **42,296** parent rows, split into **56 player** and **42,240 spectator** snapshots.
- Nested raw `d.state.new_logs[].details.formula.*` occurrences are listed per path. They are not snapshot counts, unique events, matches or proven joins to standalone log rows.

No raw formula values, identities, names, skill labels or private strings are emitted. Numeric value states are reduced to zero/nonzero counts; parent-row presence and nested occurrences remain separate.

## Per-field evidence and current consumer classification

| Historical formula path | Standalone log parent rows / 7,016,751 | Standalone-log value states | Raw parent snapshots / 42,296 (player / spectator) | Raw nested occurrences | Current maintained consumer / support limit |
|---|---:|---|---:|---:|---|
| `actor_cleric_passive_heal` | 932,573 | zero 932,573 | 9,382 (11 / 9,371) | 96,028 | `effects.clericPassive()` can call `applyHeal()` for a narrow Cleric/Saint/Inquisitor cross-class damage condition. Historical field is zero in every observed row; it is not evidence that the current passive ran, was disabled, or has the same boolean/amount encoding. **Observed zero; no event mapping.** |
| `actual_healed` | 79,944 | nonzero 79,847; zero 97 | 679 (2 / 677) | 2,817 | `applyHeal()` and `applyLoggedHeal()` return measured `healed` amounts after HP capping. `applySkillHeal()` also returns its measured amount. These are **output analogues**, not a proven source-field binding. |
| `heal_amount` | 182,480 | nonzero 182,480 | 1,261 (6 / 1,255) | 8,733 | `applyHeal(target, amount)` consumes an amount; `applyLoggedHeal()` can consume an explicit applied amount. The historical name does not distinguish input, pre-reduction or already-applied amount. **Candidate input; ambiguous stage.** |
| `heal_rate` | 82,890 | nonzero 82,890 | 825 (2 / 823) | 3,014 | Canonical Heal has a maintained 0.05 target-max-HP base rate in `data/skill_book.json`, consumed by `capturedHealResolver()` / `applySkillHeal()`. No row-level link proves this path belongs to that skill or that its values are the same rate. **Candidate Heal rate only.** |
| `healed` | 30,856 | nonzero 30,743; zero 113 | 227 (0 / 227) | 653 | Current heal helpers return measured `healed`; `applyLoggedHeal({ healed })` treats the supplied amount as an already-applied event result. Historical path could be an output or an input to a result application. **Output candidate; direction unresolved.** |
| `healing_reduction` | 711,029 | nonzero 711,029 | 5,659 (8 / 5,651) | 46,713 | Current `applyHeal()` has explicit Poison and Miracle Thread reductions; `applySkillHeal()` requires a complete pre-Poison multiplier and explicit recipient status before applying these reductions. No generic historical-field consumer exists. **Observed modifier candidate; not mapped to the separately owned Poison flag or a current reduction input.** |
| `max_hp_rate` | 525,422 | nonzero 525,422 | 6,001 (5 / 5,996) | 33,483 | `applySkillHeal()` derives a raw heal from recipient max HP and a rate; `reviveUnit()` uses explicit HP/shield rates. This generic path is not tied to either operation. **Rate-based helper analogue only.** |
| `raw_heal` | 107,854 | nonzero 107,854 | 725 (2 / 723) | 3,273 | `applySkillHeal()` returns a rounded `rawHeal` before its complete pre-Poison multiplier and status reductions. No historical join proves this is that stage or Heal skill. **Stage-output candidate.** |
| `recipient_max_hp` | 21,870 | nonzero 21,870 | 1,174 (0 / 1,174) | 1,635 | Heal and Revive helpers consume the target/recipient's `maxHP`; however, the historical role label and event actor/recipient are not joined. **Candidate recipient input; role unverified.** |
| `revive_hp` | 4,350 | nonzero 4,350 | 61 (1 / 60) | 74 | `reviveUnit()` returns `hpAdded` and sets the revived target HP from an explicit `hpRate`. The historical output name is a candidate result analogue; same-row linkage and exact arithmetic are unverified. |
| `revive_rate` | 869 | nonzero 869 | 33 (0 / 33) | 41 | Native `capturedReviveResolver()` currently requires the captured 0.10 HP and shield rates; `reviveUnit()` accepts explicit rates. Historical `revive_rate` is not proven to be the same 0.10 input. **Candidate rate input; not value-verified.** |
| `source_max_hp` | 21,870 | nonzero 21,870 | 1,174 (0 / 1,174) | 1,635 | No current Heal/Revive helper consumes a source's max HP as the direct amount base. `clericPassive()` uses the defender's max HP (the healing recipient) for its passive amount. **Observed, no direct source-HP consumer; role/meaning unresolved.** |
| `target_hp_max` | 80,813 | nonzero 80,813 | 690 (2 / 688) | 2,858 | Heal and Revive use target `maxHP` for their current calculations, but this path's target role and operation are not joined to those helpers. **Candidate target input; role and formula unverified.** |

### How to read the denominators

The 13 field-presence totals vary substantially. For example, `revive_rate` is present on 869 standalone log rows and 33 raw parent snapshots (41 nested occurrences), while `actor_cleric_passive_heal` is present on 932,573 standalone log rows and 9,382 raw snapshots (96,028 nested occurrences) but has only zero numeric states. This is a path census, not evidence that those fields co-occur or describe the same action family. The player/spectator split applies only to raw snapshot parents; it does not assign a viewer to the standalone log family.

## Current maintained implementation boundaries

### Heal and passive healing

- `src/core/effects.js:applyHeal()` accepts an amount and applies current recipient Poison and Miracle Thread reductions before the HP cap. It returns the input and measured amount healed.
- `src/core/effects.js:applyLoggedHeal()` accepts exactly one own representation: a finite nonnegative numeric `input` that passes through current Poison/Miracle Thread reductions, or a finite nonnegative numeric `healed` amount that is already applied and must not be reduced again. Missing, own null/undefined, malformed and mixed representations fail with typed errors before target mutation; explicit zero remains valid.
- `src/core/effects.js:applySkillHeal()` uses the canonical 5% Heal base, a required complete state-derived `pre_poison` multiplier, explicit recipient Poison and Miracle Thread state, rounded stage transitions, and measured HP result. It refuses a missing/incomplete multiplier rather than assuming 1.0.
- `src/core/effects.js:clericPassive()` applies a 1.5% max-HP heal in its restricted damage-triggered class/attacker/mirror conditions. The historical `actor_cleric_passive_heal` path is zero across its observed rows; no activation or class-specific event join is established.
- `src/core/native_transition.js:capturedHealResolver()` is the current native Heal action boundary. It validates the canonical skill definition, class kit, ally target, five-token cost, explicit null resource transition, canonical 0.05 base rate and caller-supplied complete pre-Poison multiplier.

### Revive

- `src/core/effects.js:reviveUnit()` requires a validated defeated target, rejects vacant slots and unresolved pre-existing shield overlap, and accepts only own data properties containing actual finite numeric rates (`0 < hpRate <= 1`, `0 <= shieldRate <= 1`). The 0.10 defaults apply only when each rate is absent; inherited/accessor/own-undefined/coercible values fail closed without target mutation. Explicit zero shield rate remains valid. The helper then sets HP and shield and starts a one-full-recipient-owner-turn Revive shield clock.
- `src/core/native_transition.js:capturedReviveResolver()` validates same-side defeated target, actor class kit, explicit null resource transition, recipient-owner-turn expiry contract, 10% HP/shield rates, one full turn and the canonical ten-token cost before calling `reviveUnit()`.
- The existing `tests/independent-sibling-audit-revive-r517.cjs` covers the legal defeated same-side target domain, missing-sibling and pre-existing-shield rejection at Tier 1 synthetic level. It is separate from historical path equivalence.

These maintained implementation paths establish a current model contract. They do not establish that the 13 historical formula paths are direct arguments/results of the same operations.

## Regression evidence added

`tests/healing-revive-formula-support.cjs` is registered in `npm run test:smoke`. It asserts all 13 historical names survive R246 in `rawFormula` and `formulaFieldsPresent`, remain absent from typed attack/defense/exchange/resolution projections, preserve absent/null/zero states, do not mutate the source payload, and remain generic observations on non-attack events.

The same synthetic contract separately exercises:
- Native Heal using the current canonical 0.05 base and explicit complete pre-Poison multiplier, including a Poisoned recipient.
- Fail-closed behavior when the state-derived Heal multiplier is missing.
- `applyLoggedHeal()` positive raw-input and already-applied forms retain their distinct reduction behavior; explicit zero is valid for both; missing/null/undefined, booleans, numeric strings, negatives, NaN, infinities and mixed representations fail before mutation of the full combatant state.
- Native Revive's current 10% HP/10% shield/one-recipient-owner-turn contract and rejection of pre-existing shield overlap.

This is regression coverage for current maintained helper/transition semantics and raw observation preservation. It is not a historical event replay, field-to-argument binding, source-value parity, or proof that the synthetic inputs represent observed current-client state.

## Disposition

| Evidence layer | Result for this 13-path slice |
|---|---|
| Historical path accounting | **13 / 13 observed** with field-specific standalone-log and raw-parent/nested-occurrence denominators |
| Current R246 adapter | **13 / 13 raw-preserved**; no new typed projection is justified by field names alone |
| Heal/passive helper support | **Partial candidate support** for amount/rate/max-HP/reduction/result concepts; source/recipient roles and event-stage mapping remain unresolved |
| Revive helper support | **Partial candidate support** for rate/HP/max-HP/shield-clock concepts; exact historical field-to-parameter/output binding remains unresolved |
| Historical numeric/equation parity | **Unverified for all 13** |
| Source/current-client event join | **Not established** |

The next mechanics pass should continue with the remaining unowned non-effect/proc formula paths in the 192-path census. Unsupported historical meanings remain explicit; no runtime formulas or production controls are changed.
