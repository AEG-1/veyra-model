# Plan 07 — R246 damage-resolution and critical/shield outcome crosswalk

**Status:** bounded path-by-path accounting of the 31 historical formula leaves that intersect R246 RESOLUTION_FIELDS. The adapter provides direct field observation; the maintained Engine provides candidate calculations and event transitions at distinct boundaries. This is not historical value parity or a claim that every field is a direct Engine parameter/output.

## Scope, source, and denominator

This is the next non-effect/proc slice of the 192 named scalar formula leaves. It contains the exact 31-field intersection with runtime/adapters/live_combat_stat_observation_research246.js RESOLUTION_FIELDS. It does not overlap the separately owned effect/duration/proc/tick paths. The source is sanitized coverage artifact 16062205698 from run 47816824681, parser v1.0.3; manifest SHA-256 4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72. No Parquet conversion or raw-row analysis was repeated for this slice.

The family denominators remain separate: 7,016,751 standalone combat-log rows, 42,296 raw snapshots, with 56 player-context and 42,240 spectator-context snapshot rows. The table reports per-field path-presence parent rows, scalar/nested occurrences, and sanitized value-state counts. Numeric nonzero/zero categories do not assert positivity or a formula value. Critical trigger fields are boolean false/true categories. No private identifiers, raw strings or formula values are emitted.

For 28 paths, standalone-log presence is 932,573 rows and raw presence is 9,382 snapshot parents split 11 player / 9,371 spectator, with 96,028 nested event occurrences. Three paths have wider standalone-log and embedded-raw presence: outgoing_multiplier and target_damage_taken_multiplier each occur on 937,936 log rows / 96,756 nested raw occurrences; global_damage_multiplier occurs on 1,120,416 log rows / 105,489 nested raw occurrences. The wider counts show that these are not all confined to precisely the same 932,573-row attack-formula subset. The path marginals do not prove same-row co-occurrence between any two fields, nor that a raw nested event joins a standalone log row.

## Per-field historical path and current-observation projection

R246 copies each key below from a current attack log's details.formula to the named resolution property, while retaining formulaFieldsPresent and the shallow rawFormula snapshot. This is observation support, not an equation. R246 builds attackObservations only when details.kind is attack and formula is an object. Non-attack logs retain their formula under generic event/log observation and are not reclassified as attack-resolution stages.

| Historical formula path | R246 destination | Log parent rows / occurrences (of 7,016,751) | Raw player / spectator parent rows (of 56 / 42,240) | Raw nested occurrences | Standalone-log value states |
|---|---|---:|---:|---:|---|
| d.details.formula.skill_exchange_multiplier | resolution.skillMultiplier | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 930,374; zero 2,199 |
| d.details.formula.skill_extra_damage | resolution.skillExtraDamage | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 6,352; zero 926,221 |
| d.details.formula.retaliation_token_multiplier | resolution.retaliationTokenMultiplier | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,573 |
| d.details.formula.clash_retaliation_token_multiplier | resolution.clashRetaliationTokenMultiplier | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,573 |
| d.details.formula.pre_outgoing_target_damage | resolution.preOutgoingTargetDamage | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,454; zero 119 |
| d.details.formula.pre_outgoing_self_damage | resolution.preOutgoingSelfDamage | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 878,787; zero 53,786 |
| d.details.formula.combat_outgoing_multiplier | resolution.combatOutgoingMultiplier | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,573 |
| d.details.formula.outgoing_multiplier | resolution.outgoingMultiplier | 937,936 / 937,936 | 11 / 9,371 | 96,756 | nonzero 937,936 |
| d.details.formula.power_slash_multiplier | resolution.powerSlashMultiplier | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,573 |
| d.details.formula.turn_bonus_steps | resolution.turnBonusSteps | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 683,643; zero 248,930 |
| d.details.formula.turn_bonus_interval | resolution.turnBonusInterval | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,573 |
| d.details.formula.turn_bonus_multiplier | resolution.turnBonusMultiplier | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,573 |
| d.details.formula.global_damage_multiplier | resolution.globalDamageMultiplier | 1,120,416 / 1,120,416 | 11 / 9,371 | 105,489 | nonzero 1,120,416 |
| d.details.formula.actor_exchange_damage_multiplier | resolution.actorExchangeDamageMultiplier | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,573 |
| d.details.formula.target_exchange_damage_multiplier | resolution.targetExchangeDamageMultiplier | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,573 |
| d.details.formula.target_damage_taken_multiplier | resolution.targetDamageTakenMultiplier | 937,936 / 937,936 | 11 / 9,371 | 96,756 | nonzero 937,936 |
| d.details.formula.actor_damage_taken_multiplier | resolution.actorDamageTakenMultiplier | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,573 |
| d.details.formula.pre_critical_target_damage | resolution.preCriticalTargetDamage | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,454; zero 119 |
| d.details.formula.pre_critical_self_damage | resolution.preCriticalSelfDamage | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 878,787; zero 53,786 |
| d.details.formula.critical_chance | resolution.criticalChance | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 827,043; zero 105,530 |
| d.details.formula.critical_triggered | resolution.criticalTriggered | 932,573 / 932,573 | 11 / 9,371 | 96,028 | false 703,102; true 229,471 |
| d.details.formula.critical_multiplier | resolution.criticalMultiplier | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,573 |
| d.details.formula.retaliation_critical_chance | resolution.retaliationCriticalChance | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 765,901; zero 166,672 |
| d.details.formula.retaliation_critical_triggered | resolution.retaliationCriticalTriggered | 932,573 / 932,573 | 11 / 9,371 | 96,028 | false 770,708; true 161,865 |
| d.details.formula.retaliation_critical_multiplier | resolution.retaliationCriticalMultiplier | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,573 |
| d.details.formula.target_damage_input | resolution.targetDamageInput | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 908,832; zero 23,741 |
| d.details.formula.self_damage_input | resolution.selfDamageInput | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 877,087; zero 55,486 |
| d.details.formula.target_blocked | resolution.targetBlocked | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 45,112; zero 887,461 |
| d.details.formula.target_damage_dealt | resolution.targetDamageDealt | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 876,535; zero 56,038 |
| d.details.formula.self_blocked | resolution.selfBlocked | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 35,300; zero 897,273 |
| d.details.formula.self_damage_dealt | resolution.selfDamageDealt | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 844,427; zero 88,146 |

## Canonical calculator and Engine boundary classification

The 31 fields fall into distinct evidence domains. The groups below are classifications of current repository consumers, not claims of historical arithmetic equivalence.

| Historical field group | Current maintained consumer | Support classification and limit |
|---|---|---|
| skill_exchange_multiplier, skill_extra_damage, retaliation_token_multiplier, outgoing_multiplier, combat_outgoing_multiplier, power_slash_multiplier, turn_bonus_multiplier, global_damage_multiplier, actor_exchange_damage_multiplier, target_exchange_damage_multiplier, target_damage_taken_multiplier, actor_damage_taken_multiplier | src/core/combat_math.js deterministicDamage arguments; src/core/engine.js constructs these arguments from skill data, modifiers and live combatant state | **Calculator-argument candidate (12 fields).** Several names map exactly or closely to deterministicDamage parameters. That does not bind the historical R246 values into Engine inputs. Engine derives these arguments independently; no source-row value parity is established. |
| clash_retaliation_token_multiplier | No same-named deterministicDamage parameter; deterministicDamage uses retaliationTokenMultiplier, while R246 keeps the clash-specific field separately | **Unresolved distinct input (1).** Do not alias it to retaliationTokenMultiplier without an evidenced rule or lifecycle distinction. |
| turn_bonus_steps, turn_bonus_interval | Engine derives the aggregate turnBonus value before calling deterministicDamage; deterministicDamage accepts turnBonusMultiplier, not the step count/interval inputs | **Derivation-stage observations (2).** The current calculator has no direct steps/interval parameters, and historical path presence does not establish the step/interval derivation. |
| pre_outgoing_target_damage, pre_outgoing_self_damage | deterministicDamage exposes stages such as afterSkill and afterBar before afterOutgoing | **Intermediate-stage candidates (2).** No exact property-to-stage equation is established for these two historical names. Preserve them as observations only. |
| pre_critical_target_damage, pre_critical_self_damage | deterministicDamage exposes preCritTarget and preCritRetaliation stage outputs before the separate resolveCrit calls | **Pre-crit stage candidates (2).** Target may be conceptually comparable to preCritTarget; self may refer to retaliation, but the naming and historical event semantics are not independently linked. Do not assert equivalence. |
| critical_chance, retaliation_critical_chance | src/core/engine.js derives actor/defender chance inputs and calls src/core/random_triggers.js trigger(stream, probability, label) | **Probability inputs (2).** Chance fields are not outputs of resolveCrit. The Engine may leave a probability unknown; the trigger returns unknown_probability with triggered null in that case. |
| critical_triggered, retaliation_critical_triggered | random_triggers.trigger returns a boolean triggered outcome when probability is resolved; Engine passes triggered === true to resolveCrit | **Sampled/forced outcome observations (2).** These booleans are not probabilities. A false/true marginal is not proof of a fixed crit rate and cannot be used as criticalChance. |
| critical_multiplier, retaliation_critical_multiplier | src/core/engine.js composes target/retaliation critical multipliers from unit fields and active modifiers, then calls src/core/combat_math.js resolveCrit(baseDamage, triggered, multiplier) | **Multiplier inputs (2).** resolveCrit consumes a multiplier, but the historical fields are not shown to be the same component totals or to share the current model's modifiers/floors. |
| target_damage_input, self_damage_input, target_blocked, target_damage_dealt, self_blocked, self_damage_dealt | src/core/engine.js passes final target/retaliation damage to src/core/effects.js applyDamage; applyDamage returns input, blocked and dealt alongside other state transitions | **Event application/outcome candidates (6).** These fields sit at or after the shield/HP transaction boundary, not as direct deterministicDamage parameters. Their names resemble applyDamage input/result properties, but no historical event join or one-to-one output mapping is established. |

### Relevant maintained implementation sequence

1. src/core/combat_math.js deterministicDamage computes ordered skill, bar, outgoing, Power Slash, turn-bonus, global and exchange stages; it also computes retaliation with its own rounding path and returns pre-crit target/retaliation values plus calculator-level shield blocked/dealt fields.
2. src/core/engine.js derives damage bases and multipliers from the current action, class/skill/rider inputs, attacker/defender state and active modifiers; passes those derived parameters into deterministicDamage.
3. src/core/random_triggers.js trigger resolves the critical and retaliation-critical probabilities into sampled/deterministic/unknown outcomes. A missing probability remains unknown, not false or a guessed rate.
4. src/core/combat_math.js resolveCrit applies the already-resolved boolean outcome and multiplier to each pre-crit damage value.
5. src/core/engine.js then applies target and retaliation damage via src/core/effects.js applyDamage. The latter consumes shields and returns input/blocked/dealt and HP/revive state. This application boundary is distinct from deterministicDamage's preview-level shield allocation; the engine may also have shield-source/Aegis preflight and redirection.

## Regression coverage added

tests/live-combat-stat-resolution-r246-contract.cjs is registered in npm run test:smoke. It asserts the exact 31-field R246 map, all 31 destination projections, rawFormula passthrough, formulaFieldsPresent, source non-mutation, and distinct absent/null/zero/false/true behavior. It also verifies that a non-attack status event remains a generic log observation and receives no attack-resolution projection.

The previous R246 attack/defense/exchange contract from PR #293 remains a separate test. Its Engine combat_math boundary assertions validate generic stat, penetration, clash/exchange, ordered damage-stage, shield and critical behavior; neither contract replays historical formula values. The new resolution contract likewise validates only R246 observation behavior, not the Engine's historical equation.

## Disposition and remaining work

- **Observed:** all 31 named paths have sanitized historical presence/type-state counts; the three wider-presence paths are not silently collapsed into the common attack-row denominator.
- **Projected:** all 31 are copied by the current R246 resolution map when present in an attack formula snapshot; absent fields are not filled; other event kinds remain generic observations.
- **Calculator support:** 12 fields are current deterministicDamage argument candidates; 2 are trigger probability fields; 2 are trigger outcomes; 2 are resolveCrit multiplier inputs; 7 are distinct pre-output/derivation/stage observations; 6 are post-calculator damage-application candidates. None is promoted to a historically supported formula from presence counts alone.
- **Not established:** source-value equality, a historical row-level calculation chain, the semantic alias for clash_retaliation_token_multiplier, turn-bonus step derivation, exact pre-outgoing/pre-critical stage equivalence, crit probability calibration, target/self post-shield attribution or current-client version parity.

The next pass should continue the other non-effect/proc fields in the 192-path inventory and reconcile their owner-specific claims. Existing Engine behavior, R244/R245 safety and cursor guards, and the production submission lock remain unchanged.
