# Plan 07 — R246 attack/defense/exchange path support crosswalk

**Status:** 43 historical fields are accounted for against the current R246 observation adapter. The evidence supports direct observation projection only. It does not establish Engine formula support or numerical equivalence.

## Scope and source accounting

This bounded slice is the exact intersection between the 192 named scalar leaves in the pinned formula-path inventory and the R246 exported mapping constants ACTOR_ATTACK_FIELDS (16 leaves), TARGET_DEFENSE_FIELDS (16 leaves), and EXCHANGE_FIELDS (11 leaves). The three disjoint groups total 43 fields.

The sanitized input is coverage artifact 16062205698 from run 47816824681, parser 1.0.3. It reuses the already converted source archive; no Parquet re-read or reconversion was performed. Family denominators are 7,016,751 combat-log rows and 42,296 raw snapshots (56 player-perspective, 42,240 spectator-perspective).

For each of the 43 fields, the manifest reports 932,573 combat-log parent rows with the path and 932,573 field-value occurrences. The same path is present in 11 player-context and 9,371 spectator-context raw snapshot parents, with 96,028 nested occurrences inside their new_logs arrays. These are field-path marginals. Equal counts do not establish that all 43 paths co-occur in the same historical row, that a raw nested event joins a standalone log row, or that the field belongs to a particular authenticated actor or match turn.

The table preserves the observed value-state counts for standalone logs. Forty-two fields are numeric (zero/nonzero categories); exchange_winner is a nonempty string. Nonzero is not a positive-only classification. Values and winner strings are withheld.

## Per-field mapping and evidence

| Historical formula path | R246 projection destination | Log rows / value occurrences | Raw player / spectator parent rows | Raw nested occurrences | Standalone log value states |
|---|---|---:|---:|---:|---|
| d.details.formula.advanced_damage_base_to_target | exchange.advancedDamageBaseToTarget | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,454; zero 119 |
| d.details.formula.attack_core_base | actorCombatStats.attack.core.base | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,573 |
| d.details.formula.attack_core_before_live_buffs | actorCombatStats.attack.core.beforeLiveBuffs | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,573 |
| d.details.formula.attack_core_effective | actorCombatStats.attack.core.effective | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 931,663; zero 910 |
| d.details.formula.attack_core_legacy_bonus | actorCombatStats.attack.core.legacyBonus | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 698,245; zero 234,328 |
| d.details.formula.attack_live_bonus | actorCombatStats.attack.core.liveBonus | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 71,195; zero 861,378 |
| d.details.formula.attack_skill_buff_pct | actorCombatStats.attack.core.skillBuffPct | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 5,504; zero 927,069 |
| d.details.formula.attack_slot_buff_pct | actorCombatStats.attack.core.slotBuffPct | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 65,420; zero 867,153 |
| d.details.formula.defense_core_base | targetCombatStats.defense.core.base | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,573 |
| d.details.formula.defense_core_before_live_buffs | targetCombatStats.defense.core.beforeLiveBuffs | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,573 |
| d.details.formula.defense_core_effective | targetCombatStats.defense.core.effective | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 930,273; zero 2,300 |
| d.details.formula.defense_core_legacy_bonus | targetCombatStats.defense.core.legacyBonus | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 838,132; zero 94,441 |
| d.details.formula.defense_live_bonus | targetCombatStats.defense.core.liveBonus | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 86,350; zero 846,223 |
| d.details.formula.defense_skill_buff_pct | targetCombatStats.defense.core.skillBuffPct | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 31,821; zero 900,752 |
| d.details.formula.defense_slot_buff_pct | targetCombatStats.defense.core.slotBuffPct | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 37,111; zero 895,462 |
| d.details.formula.equipment_attack | actorCombatStats.attack.equipment.effective | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 904,555; zero 28,018 |
| d.details.formula.equipment_attack_base | actorCombatStats.attack.equipment.base | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 904,555; zero 28,018 |
| d.details.formula.equipment_attack_legacy_bonus | actorCombatStats.attack.equipment.legacyBonus | 932,573 / 932,573 | 11 / 9,371 | 96,028 | zero 932,573 |
| d.details.formula.equipment_defense | targetCombatStats.defense.equipment.effective | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 865,127; zero 67,446 |
| d.details.formula.equipment_defense_base | targetCombatStats.defense.equipment.base | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 865,127; zero 67,446 |
| d.details.formula.equipment_defense_legacy_bonus | targetCombatStats.defense.equipment.legacyBonus | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 338,201; zero 594,372 |
| d.details.formula.exchange_advantage_score | exchange.advantage | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,431; zero 142 |
| d.details.formula.exchange_attacker_score | exchange.attackerScore | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,454; zero 119 |
| d.details.formula.exchange_defender_score | exchange.defenderScore | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 931,925; zero 648 |
| d.details.formula.exchange_self_damage_base | exchange.selfDamageBase | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 894,286; zero 38,287 |
| d.details.formula.exchange_target_damage_base | exchange.targetDamageBase | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 932,454; zero 119 |
| d.details.formula.exchange_winner | exchange.winner | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonempty string 932,573 |
| d.details.formula.pet_attack_base | actorCombatStats.attack.pet.base | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 903,101; zero 29,472 |
| d.details.formula.pet_attack_contribution | actorCombatStats.attack.pet.contribution | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 903,101; zero 29,472 |
| d.details.formula.pet_attack_contribution_base | actorCombatStats.attack.pet.contributionBase | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 903,101; zero 29,472 |
| d.details.formula.pet_attack_contribution_legacy_bonus | actorCombatStats.attack.pet.contributionLegacyBonus | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 5,855; zero 926,718 |
| d.details.formula.pet_attack_legacy_bonus_raw | actorCombatStats.attack.pet.legacyBonusRaw | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 5,855; zero 926,718 |
| d.details.formula.pet_attack_raw_total | actorCombatStats.attack.pet.rawTotal | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 903,101; zero 29,472 |
| d.details.formula.pet_defense_base | targetCombatStats.defense.pet.base | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 871,072; zero 61,501 |
| d.details.formula.pet_defense_contribution | targetCombatStats.defense.pet.contribution | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 871,072; zero 61,501 |
| d.details.formula.pet_defense_contribution_base | targetCombatStats.defense.pet.contributionBase | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 871,072; zero 61,501 |
| d.details.formula.pet_defense_contribution_legacy_bonus | targetCombatStats.defense.pet.contributionLegacyBonus | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 42,395; zero 890,178 |
| d.details.formula.pet_defense_legacy_bonus_raw | targetCombatStats.defense.pet.legacyBonusRaw | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 42,395; zero 890,178 |
| d.details.formula.pet_defense_raw_total | targetCombatStats.defense.pet.rawTotal | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 871,072; zero 61,501 |
| d.details.formula.score_attacker_attack_core | exchange.attackerCoreUsed | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 931,531; zero 1,042 |
| d.details.formula.score_attacker_equipment_attack | exchange.attackerEquipmentUsed | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 904,555; zero 28,018 |
| d.details.formula.score_defender_defense_core | exchange.defenderCoreUsed | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 930,696; zero 1,877 |
| d.details.formula.score_defender_equipment_defense | exchange.defenderEquipmentUsed | 932,573 / 932,573 | 11 / 9,371 | 96,028 | nonzero 865,127; zero 67,446 |

## Support classification — do not conflate observer coverage with mechanics

| Criterion | Result for this 43-field slice | What that result means |
|---|---:|---|
| Historical path observed | 43 / 43 | Each named path has a nonzero path-presence count in the sanitized log and raw-family summaries. |
| R246 direct observation projection | 43 / 43 | The current adapter's exported maps copy these exact source keys to the listed observation destinations when the key is present. |
| Absent-field behavior | Tested | Missing source keys are omitted from mapped projections; the adapter does not fill missing attack, defense or exchange fields with inferred defaults. |
| Value preservation | Tested | Present zero, null, false and empty-string values remain present and unchanged; unknown future formula fields remain in rawFormula. |
| Engine numeric calculation supported by this mapping | 0 / 43 established | The Engine has general stat and exchange consumers, but there is no verified per-field binding from these R246 observation properties to canonical Engine unit inputs or a historical numeric formula. |
| Historical formula equivalence | 0 / 43 established | The sanitized coverage manifest has path/type/value-state aggregates, not raw formula values or same-event arithmetic joins. |

### Maintained consumer boundaries

- R246 buildAttackObservation is an observer. It emits actorCombatStats.attack, targetCombatStats.defense and exchange projections, formulaFieldsPresent, and a shallow rawFormula copy. It does not validate historical coefficients, compute the exchange, or promote an observation into current state.
- src/core/combat_math.js has a separate canonical input vocabulary: makeUnitProfile validates fields such as attackCore, attackEquipment, petAttackContribution, defenseCore, defenseEquipment and petDefenseContribution; clashScore and exchangeBase calculate selected scores and bases. No direct R246-to-Engine conversion path is established by the exported observation maps.
- Existing Engine calculations must remain separately scoped. The presence of attack/defense/exchange field names in the historical source is not evidence that every term, intermediate or coefficient is implemented.
- The R246 contract test added with this crosswalk checks every one of the 43 source keys, the exact exported map, projection presence, absence, raw passthrough and non-mutation using synthetic values. This validates the observation boundary only; it is not a historical replay or formula-equivalence test.

## Reproduction and next evidence

1. Recreate the 192-path aggregate using the existing scripts/historical_pvp_corpus/summarize_formula_path_crosswalk.py with the original sanitized coverage ZIP. It verifies the pinned manifest, family denominators, per-field row presence/absence, nested occurrence counts and player/spectator partitions.
2. Intersect those 192 leaf names with the current R246 exported ACTOR_ATTACK_FIELDS, TARGET_DEFENSE_FIELDS and EXCHANGE_FIELDS maps. The intersection is 16 + 16 + 11 = 43. The R246 contract test asserts these exact field lists and count.
3. Run node tests/live-combat-stat-observation-r246-contract.cjs or npm run test:smoke to exercise the maintained projection contract.

**Disposition:** all 43 fields are classified as observed historical inputs with a maintained R246 observation projection. All 43 remain **unverified as supported Engine mechanics** pending corroborated semantics, a maintained calculation/input binding, and independent positive/negative/boundary or interaction regression against source-linked events. Do not translate the historical sentinel observations into attack/defense formulas or use a passing projection test as numeric parity. Production submission remains locked.
