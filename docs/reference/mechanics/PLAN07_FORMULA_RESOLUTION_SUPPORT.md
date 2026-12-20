# Plan 07 — path-level damage-resolution and critical-stage support

**Status:** bounded per-path classification of the 31 historical formula leaves that intersect R246 `RESOLUTION_FIELDS`. This does not claim historic formula parity, output causality, probability semantics, or complete damage-path coverage.

## Scope and pinned evidence

The 31 fields are the exact intersection of the 192 named historical scalar formula leaves from the pinned source coverage manifest and the current `runtime/adapters/live_combat_stat_observation_research246.js` `RESOLUTION_FIELDS` map. The source is sanitized coverage artifact **16062205698** from run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), parser v1.0.3; manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`.

The 31 fields have no overlap with Dusk's separately claimed 17 effect/proc/duration/tick leaves. In particular, `skill_extra_damage` remains in this damage-resolution subset and is not one of those 17.

The standalone log family has **7,016,751** rows; the turn perspective/version for the log family is unknown. The raw snapshot family has **42,296** rows (56 player / 42,240 spectator). All 31 nested raw formula paths occur on **9,382** raw parent snapshots: 11 player-context parents and 9,371 spectator-context parents. These are parent snapshots containing nested `new_logs`; nested occurrence counts are separate and differ by field. They are not distinct events, matches, participants or same-actor joins.

No raw values, result strings, participant names, IDs or identifiers are emitted. Numeric values are reduced to zero/nonzero states, and booleans to true/false counts. No Parquet rows were re-read and no conversion was repeated.

## Per-path support classification

R246 `buildAttackObservation()` runs only for current response log rows with `details.kind === 'attack'` and a formula object. It copies each key through `RESOLUTION_FIELDS` into the listed `resolution.*` destination, retains `formulaFieldsPresent` and a complete `rawFormula`, and labels the observation `attack_exchange_formula_snapshot` / `this_exchange_only`. This is **direct current-response observation support** for all 31 paths, not proof that the source fields have the same arithmetic meaning as similarly named Engine inputs/outputs.

| Historical formula leaf | R246 destination | Standalone log rows with path / 7,016,751 | Sanitized value state | Raw parent snapshots / 42,296 | Raw nested occurrences | Current Engine support classification |
|---|---|---:|---|---:|---:|---|
| `skill_exchange_multiplier` | `resolution.skillMultiplier` | 932,573 | nonzero 930,374 / zero 2,199 | 9,382 (11 player / 9,371 spectator) | 96,028 | Direct deterministicDamage input: skillMultiplier |
| `skill_extra_damage` | `resolution.skillExtraDamage` | 932,573 | nonzero 6,352 / zero 926,221 | 9,382 (11 player / 9,371 spectator) | 96,028 | Direct deterministicDamage input: skillExtraDamage |
| `retaliation_token_multiplier` | `resolution.retaliationTokenMultiplier` | 932,573 | nonzero 932,573 / zero 0 | 9,382 (11 player / 9,371 spectator) | 96,028 | Direct deterministicDamage input: retaliationTokenMultiplier |
| `clash_retaliation_token_multiplier` | `resolution.clashRetaliationTokenMultiplier` | 932,573 | nonzero 932,573 / zero 0 | 9,382 (11 player / 9,371 spectator) | 96,028 | No distinct maintained calculator input; do not collapse into retaliationTokenMultiplier |
| `pre_outgoing_target_damage` | `resolution.preOutgoingTargetDamage` | 932,573 | nonzero 932,454 / zero 119 | 9,382 (11 player / 9,371 spectator) | 96,028 | Ambiguous stage: no named preOutgoing output; afterBar/afterOutgoing boundaries are not proven aliases |
| `pre_outgoing_self_damage` | `resolution.preOutgoingSelfDamage` | 932,573 | nonzero 878,787 / zero 53,786 | 9,382 (11 player / 9,371 spectator) | 96,028 | Ambiguous stage: no named preOutgoing output; retaliation stage correspondence is unproven |
| `combat_outgoing_multiplier` | `resolution.combatOutgoingMultiplier` | 932,573 | nonzero 932,573 / zero 0 | 9,382 (11 player / 9,371 spectator) | 96,028 | Direct deterministicDamage input: combatOutgoingMultiplier |
| `outgoing_multiplier` | `resolution.outgoingMultiplier` | 937,936 | nonzero 937,936 / zero 0 | 9,382 (11 player / 9,371 spectator) | 96,756 | Direct deterministicDamage input: outgoingMultiplier |
| `power_slash_multiplier` | `resolution.powerSlashMultiplier` | 932,573 | nonzero 932,573 / zero 0 | 9,382 (11 player / 9,371 spectator) | 96,028 | Direct deterministicDamage input: powerSlashMultiplier |
| `turn_bonus_steps` | `resolution.turnBonusSteps` | 932,573 | nonzero 683,643 / zero 248,930 | 9,382 (11 player / 9,371 spectator) | 96,028 | No direct steps input; Engine receives an externally supplied turnBonus scalar |
| `turn_bonus_interval` | `resolution.turnBonusInterval` | 932,573 | nonzero 932,573 / zero 0 | 9,382 (11 player / 9,371 spectator) | 96,028 | No direct interval input or maintained interval-to-multiplier derivation |
| `turn_bonus_multiplier` | `resolution.turnBonusMultiplier` | 932,573 | nonzero 932,573 / zero 0 | 9,382 (11 player / 9,371 spectator) | 96,028 | Direct deterministicDamage input: turnBonusMultiplier |
| `global_damage_multiplier` | `resolution.globalDamageMultiplier` | 1,120,416 | nonzero 1,120,416 / zero 0 | 9,382 (11 player / 9,371 spectator) | 105,489 | Direct deterministicDamage input: globalDamageMultiplier |
| `actor_exchange_damage_multiplier` | `resolution.actorExchangeDamageMultiplier` | 932,573 | nonzero 932,573 / zero 0 | 9,382 (11 player / 9,371 spectator) | 96,028 | Direct deterministicDamage input: actorExchangeMultiplier |
| `target_exchange_damage_multiplier` | `resolution.targetExchangeDamageMultiplier` | 932,573 | nonzero 932,573 / zero 0 | 9,382 (11 player / 9,371 spectator) | 96,028 | Direct deterministicDamage input: targetExchangeMultiplier |
| `target_damage_taken_multiplier` | `resolution.targetDamageTakenMultiplier` | 937,936 | nonzero 937,936 / zero 0 | 9,382 (11 player / 9,371 spectator) | 96,756 | Direct deterministicDamage input: targetTakenMultiplier |
| `actor_damage_taken_multiplier` | `resolution.actorDamageTakenMultiplier` | 932,573 | nonzero 932,573 / zero 0 | 9,382 (11 player / 9,371 spectator) | 96,028 | Direct deterministicDamage input: attackerTakenMultiplier |
| `pre_critical_target_damage` | `resolution.preCriticalTargetDamage` | 932,573 | nonzero 932,454 / zero 119 | 9,382 (11 player / 9,371 spectator) | 96,028 | DeterministicDamage stage output analogue: stages.preCritTarget |
| `pre_critical_self_damage` | `resolution.preCriticalSelfDamage` | 932,573 | nonzero 878,787 / zero 53,786 | 9,382 (11 player / 9,371 spectator) | 96,028 | DeterministicDamage stage output analogue: stages.preCritRetaliation |
| `critical_chance` | `resolution.criticalChance` | 932,573 | nonzero 827,043 / zero 105,530 | 9,382 (11 player / 9,371 spectator) | 96,028 | Engine RNG-trigger input analogue: computed critChanceInput; not a deterministicDamage input |
| `critical_triggered` | `resolution.criticalTriggered` | 932,573 | false 703,102 / true 229,471 | 9,382 (11 player / 9,371 spectator) | 96,028 | Engine trigger result passed to resolveCrit; helper input analogue |
| `critical_multiplier` | `resolution.criticalMultiplier` | 932,573 | nonzero 932,573 / zero 0 | 9,382 (11 player / 9,371 spectator) | 96,028 | Engine-calculated targetCritMultiplier passed to resolveCrit; helper input analogue |
| `retaliation_critical_chance` | `resolution.retaliationCriticalChance` | 932,573 | nonzero 765,901 / zero 166,672 | 9,382 (11 player / 9,371 spectator) | 96,028 | Engine RNG-trigger input analogue: computed retaliationCritChance |
| `retaliation_critical_triggered` | `resolution.retaliationCriticalTriggered` | 932,573 | false 770,708 / true 161,865 | 9,382 (11 player / 9,371 spectator) | 96,028 | Engine retaliation trigger result passed to resolveCrit; helper input analogue |
| `retaliation_critical_multiplier` | `resolution.retaliationCriticalMultiplier` | 932,573 | nonzero 932,573 / zero 0 | 9,382 (11 player / 9,371 spectator) | 96,028 | Engine-calculated retaliation multiplier passed to resolveCrit; helper input analogue |
| `target_damage_input` | `resolution.targetDamageInput` | 932,573 | nonzero 908,832 / zero 23,741 | 9,382 (11 player / 9,371 spectator) | 96,028 | Engine damage-transaction input analogue: targetDamageInputPreflight, then target applyDamage |
| `self_damage_input` | `resolution.selfDamageInput` | 932,573 | nonzero 877,087 / zero 55,486 | 9,382 (11 player / 9,371 spectator) | 96,028 | Engine retaliation transaction input analogue: retaliationCritDamage passed to attacker applyDamage |
| `target_blocked` | `resolution.targetBlocked` | 932,573 | nonzero 45,112 / zero 887,461 | 9,382 (11 player / 9,371 spectator) | 96,028 | Engine damage-transaction result analogue: targetEvent.blocked / Aegis blocked aggregate |
| `target_damage_dealt` | `resolution.targetDamageDealt` | 932,573 | nonzero 876,535 / zero 56,038 | 9,382 (11 player / 9,371 spectator) | 96,028 | Engine damage-transaction result analogue: targetEvent.dealt |
| `self_blocked` | `resolution.selfBlocked` | 932,573 | nonzero 35,300 / zero 897,273 | 9,382 (11 player / 9,371 spectator) | 96,028 | Engine retaliation result analogue: retaliationEvent.blocked |
| `self_damage_dealt` | `resolution.selfDamageDealt` | 932,573 | nonzero 844,427 / zero 88,146 | 9,382 (11 player / 9,371 spectator) | 96,028 | Engine retaliation result analogue: retaliationEvent.dealt |

## Current Engine calculation support

The current calculation/transaction layers provide several distinct kinds of support. Do not combine them into one formula-equivalence claim.

**Direct deterministic calculator inputs (12 fields).** `src/core/combat_math.js` `deterministicDamage()` directly consumes `skillMultiplier`, `skillExtraDamage`, `retaliationTokenMultiplier`, `combatOutgoingMultiplier`, `outgoingMultiplier`, `powerSlashMultiplier`, `turnBonusMultiplier`, `globalDamageMultiplier`, `actorExchangeMultiplier`, `targetExchangeMultiplier`, `targetTakenMultiplier` and `attackerTakenMultiplier`. The table records the current R246 destination and corresponding calculator parameter for each. This is maintained parameter support, not a demonstrated historical input equivalence.

**Stage outputs (2 fields).** `deterministicDamage()` emits `stages.preCritTarget` and `stages.preCritRetaliation`; these are the closest maintained stage outputs to `pre_critical_target_damage` and `pre_critical_self_damage`. Historical target/self labels and numeric parity are not established.

**Critical trigger and resolution (6 fields).** `src/core/engine.js` computes `critChanceInput` and `retaliationCritChance`, runs seeded `trigger()` calls for the two critical events, and passes each trigger result and its calculated multiplier into `resolveCrit()`. This provides current Engine probability/trigger/helper paths. It does not prove that the historical `critical_chance` fields are the same inputs used by the current model or that the historical booleans can be replayed from those probabilities.

**Damage transaction (6 fields).** The Engine converts target critical damage to `targetDamageInputPreflight` (zero on evade), applies the target hit or an Aegis split, and applies retaliation to the actor. The returned target/retaliation transaction records expose `blocked` and `dealt` outcomes. `effects.js` documents that `applyDamage().dealt` is HP removed before a revive, whereas `hpDelta` is final net HP change. Consequently, a historical `target_damage_dealt` / `self_damage_dealt` label is not automatically the same as final HP delta or post-revive state.

**Ambiguous or no direct calculator mapping (5 fields).**
- `clash_retaliation_token_multiplier`: no separate current `deterministicDamage()` parameter corresponds to this distinct field; do not alias it to `retaliation_token_multiplier`.
- `pre_outgoing_target_damage` and `pre_outgoing_self_damage`: the current model has ordered `afterBar` and `afterOutgoing` stages but no named `preOutgoing` output. Which boundary these historical fields denote is not proved.
- `turn_bonus_steps` and `turn_bonus_interval`: `resolveAttack()` receives a precomputed `turnBonus` scalar and passes the result as `turnBonusMultiplier`; there is no direct step-count or interval input/derivation in the maintained calculator.

## Regression evidence

Added `tests/live-combat-resolution-r246-contract.cjs` to `npm run test:smoke`. It asserts the exact 31-field intersection with `RESOLUTION_FIELDS`, exact key-to-destination projection, source non-mutation, preservation of raw/unmapped fields, and preservation of absent, explicit-null, zero and false states. It also proves a status event does not enter the attack-resolution projection. The test exercises the generic `resolveCrit()` helper for true/false, multiplier-one, rounding and invalid-input boundaries.

The merged [43-field attack/exchange contract](PLAN07_FORMULA_ATTACK_EXCHANGE_SUPPORT.md) separately exercises `deterministicDamage()` stage ordering, multiplier application, rounding, shield allocation, retaliation and critical resolution. Existing Engine tests cover broader exchange/state behavior. These regressions test the maintained model and adapter contracts independently; they do **not** compare a historical formula value to a generated Engine value or assert historic event parity.

## Disposition

| Support class | Count |
|---|---:|
| Direct R246 current-response projection | 31 / 31 |
| Direct `deterministicDamage()` input analogue | 12 |
| `deterministicDamage()` stage-output analogue | 2 |
| Engine critical trigger/resolver path | 6 |
| Engine damage-transaction path | 6 |
| Ambiguous or no direct calculator mapping | 5 |

The counts in the support rows are not exclusive proof of arithmetic equivalence; the Engine categories describe the closest maintained current implementation surface. The 31 historical fields remain **observed and projected**, while the one-to-one historical equation, trigger, causal, role and lifecycle semantics remain unverified. Production submission remains locked.
