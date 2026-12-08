# Plan 07 — path-level attack, defense and exchange support classification

**Status:** bounded per-path classification of 43 out of the 192 named historical formula leaves. This is current-response observation support, not proof of historical formula arithmetic, server legality, or complete mechanics coverage.

## Scope and pinned evidence

This slice covers the exact intersection of the 192 named scalar leaves in the pinned coverage manifest and the R246 adapter's explicit `ACTOR_ATTACK_FIELDS`, `TARGET_DEFENSE_FIELDS`, and `EXCHANGE_FIELDS` maps. The source is the sanitized coverage artifact **16062205698** from run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), parser v1.0.3; manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`.

All **43** fields have the same presence accounting in the standalone combat-log family: **932,573 / 7,016,751** parent log rows, with 932,573 path occurrences each. The corresponding embedded raw-log paths each occur across **9,382 / 42,296** parent snapshots, with **96,028** nested occurrences each. These are two independent family denominators; the nested count is not a raw snapshot count or a distinct-match count.

No formula value, result string, participant identifier, raw row or private value is emitted. Numeric values are reduced to nonzero/zero states; `exchange_winner` is reported only as a nonempty-string state. The fact that all fields have the same marginal path counts does not prove all 43 co-occur in every same row, event, actor, or version.

## Per-path classification

**Classification for every row below:** direct field-name projection in the current R246 attack observation; Engine arithmetic support is only analogous at a broader component level; historical numeric equivalence remains unverified.

The R246 source `runtime/adapters/live_combat_stat_observation_research246.js` contains three explicit mapping constants. `buildAttackObservation()` runs only for a current response log with `details.kind === 'attack'` and a formula object. It copies the exact source key to the listed output path, retains `formulaFieldsPresent` and `rawFormula`, and labels the record `attack_exchange_formula_snapshot` / `this_exchange_only`.

| Historical formula leaf | R246 current-response projection | Numeric nonzero / string state | Numeric zero |
|---|---|---:|---:|
| `attack_core_base` | `actorCombatStats.attack.core.base` | 932,573 | 0 |
| `attack_core_before_live_buffs` | `actorCombatStats.attack.core.beforeLiveBuffs` | 932,573 | 0 |
| `attack_core_legacy_bonus` | `actorCombatStats.attack.core.legacyBonus` | 698,245 | 234,328 |
| `attack_slot_buff_pct` | `actorCombatStats.attack.core.slotBuffPct` | 65,420 | 867,153 |
| `attack_skill_buff_pct` | `actorCombatStats.attack.core.skillBuffPct` | 5,504 | 927,069 |
| `attack_live_bonus` | `actorCombatStats.attack.core.liveBonus` | 71,195 | 861,378 |
| `attack_core_effective` | `actorCombatStats.attack.core.effective` | 931,663 | 910 |
| `equipment_attack_base` | `actorCombatStats.attack.equipment.base` | 904,555 | 28,018 |
| `equipment_attack_legacy_bonus` | `actorCombatStats.attack.equipment.legacyBonus` | 0 | 932,573 |
| `equipment_attack` | `actorCombatStats.attack.equipment.effective` | 904,555 | 28,018 |
| `pet_attack_raw_total` | `actorCombatStats.attack.pet.rawTotal` | 903,101 | 29,472 |
| `pet_attack_base` | `actorCombatStats.attack.pet.base` | 903,101 | 29,472 |
| `pet_attack_legacy_bonus_raw` | `actorCombatStats.attack.pet.legacyBonusRaw` | 5,855 | 926,718 |
| `pet_attack_contribution_base` | `actorCombatStats.attack.pet.contributionBase` | 903,101 | 29,472 |
| `pet_attack_contribution_legacy_bonus` | `actorCombatStats.attack.pet.contributionLegacyBonus` | 5,855 | 926,718 |
| `pet_attack_contribution` | `actorCombatStats.attack.pet.contribution` | 903,101 | 29,472 |
| `defense_core_base` | `targetCombatStats.defense.core.base` | 932,573 | 0 |
| `defense_core_before_live_buffs` | `targetCombatStats.defense.core.beforeLiveBuffs` | 932,573 | 0 |
| `defense_core_legacy_bonus` | `targetCombatStats.defense.core.legacyBonus` | 838,132 | 94,441 |
| `defense_slot_buff_pct` | `targetCombatStats.defense.core.slotBuffPct` | 37,111 | 895,462 |
| `defense_skill_buff_pct` | `targetCombatStats.defense.core.skillBuffPct` | 31,821 | 900,752 |
| `defense_live_bonus` | `targetCombatStats.defense.core.liveBonus` | 86,350 | 846,223 |
| `defense_core_effective` | `targetCombatStats.defense.core.effective` | 930,273 | 2,300 |
| `equipment_defense_base` | `targetCombatStats.defense.equipment.base` | 865,127 | 67,446 |
| `equipment_defense_legacy_bonus` | `targetCombatStats.defense.equipment.legacyBonus` | 338,201 | 594,372 |
| `equipment_defense` | `targetCombatStats.defense.equipment.effective` | 865,127 | 67,446 |
| `pet_defense_raw_total` | `targetCombatStats.defense.pet.rawTotal` | 871,072 | 61,501 |
| `pet_defense_base` | `targetCombatStats.defense.pet.base` | 871,072 | 61,501 |
| `pet_defense_legacy_bonus_raw` | `targetCombatStats.defense.pet.legacyBonusRaw` | 42,395 | 890,178 |
| `pet_defense_contribution_base` | `targetCombatStats.defense.pet.contributionBase` | 871,072 | 61,501 |
| `pet_defense_contribution_legacy_bonus` | `targetCombatStats.defense.pet.contributionLegacyBonus` | 42,395 | 890,178 |
| `pet_defense_contribution` | `targetCombatStats.defense.pet.contribution` | 871,072 | 61,501 |
| `exchange_attacker_score` | `exchange.attackerScore` | 932,454 | 119 |
| `exchange_defender_score` | `exchange.defenderScore` | 931,925 | 648 |
| `exchange_advantage_score` | `exchange.advantage` | 932,431 | 142 |
| `exchange_winner` | `exchange.winner` | string nonempty: 932,573 | n/a |
| `score_attacker_attack_core` | `exchange.attackerCoreUsed` | 931,531 | 1,042 |
| `score_attacker_equipment_attack` | `exchange.attackerEquipmentUsed` | 904,555 | 28,018 |
| `score_defender_defense_core` | `exchange.defenderCoreUsed` | 930,696 | 1,877 |
| `score_defender_equipment_defense` | `exchange.defenderEquipmentUsed` | 865,127 | 67,446 |
| `exchange_target_damage_base` | `exchange.targetDamageBase` | 932,454 | 119 |
| `exchange_self_damage_base` | `exchange.selfDamageBase` | 894,286 | 38,287 |
| `advanced_damage_base_to_target` | `exchange.advancedDamageBaseToTarget` | 932,454 | 119 |

## Canonical Engine calculation support — what is and is not direct

`src/core/combat_math.js` is the canonical deterministic arithmetic module used by `src/core/engine.js`. It provides:

- `makeUnitProfile()`: validates model-level `attackCore`, `attackEquipment`, `petAttackContribution`, `defenseCore`, `defenseEquipment`, and `petDefenseContribution` inputs.
- `armorChannels()` and `effectivePenetration()`: calculate core/equipment/pet used and ignored armor channels under a bounded penetration value.
- `clashScore()` and `exchangeBase()`: compute the model's core/equipment clash score and target/retaliation base damage for supported attack/defense families.
- `deterministicDamage()` and `resolveCrit()`: calculate ordered skill/bar/outgoing/Power Slash/turn/global/exchange stages, separate retaliation rounding, shield allocation and critical resolution.

These functions establish a maintained calculation surface for the broad attack/defense/exchange concepts. They do **not** accept the 43 historical field names as an exact input schema or emit the same 43 named outputs. In particular, the adapter's pre-live-buff, legacy-bonus, slot/skill-buff, effective-stat, exchange-score and winner observations are not a field-by-field arithmetic contract of `makeUnitProfile()` or `exchangeBase()`. Similar names or concepts are candidate correspondences only.

### Regression evidence

Added `tests/live-combat-stat-observation-r246-contract.cjs` to `npm run test:smoke`. It verifies:

- the exact 43-leaf set equals the flattened R246 actor-attack, target-defense and exchange maps;
- every field is copied to its precise destination in an attack observation;
- explicit zero and null survive, absent keys remain absent, unrecognized keys remain in `rawFormula`, and the source payload is not mutated;
- a status event retains its formula as a generic event observation but does not enter the attack/exchange projection;
- current `combat_math.js` helpers have positive, invalid-input, cap, rounding, shield-allocation and critical-hit boundary assertions.

The new tests exercise the projection and the current Engine arithmetic contracts independently. They do not compare a historical formula value to a generated Engine value. Prior synthetic sibling/legality tests are not reclassified as formula-parity regressions.

Six additional names in the R246 source maps — `attacker_defense_core_effective`, `attacker_equipment_defense`, `attacker_pet_defense_raw_total`, `defender_attack_core_effective`, `defender_equipment_attack`, and `defender_pet_attack_raw_total` — are not among the 192 historical named leaves in this pinned manifest. Their presence in a current adapter mapping must not be backfilled into historical coverage.

## Disposition and remaining work

| Layer | Disposition for these 43 paths |
|---|---|
| Historical observation | **Observed:** exact field paths and aggregate presence/type-state counts in the pinned logs and embedded raw logs |
| Current response adapter | **Directly projected:** exact key-to-output mapping in R246 for attack-kind formula snapshots, now regression-tested |
| Deterministic Engine math | **Partial conceptual analogue:** canonical attack/defense/exchange functions exist; no exact per-field source-to-model binding is established |
| Historical formula equivalence | **Unverified:** sanitized artifact has no raw formula values, and no source-linked positive/negative/boundary fixture is available |
| Other event kinds | **Not attack-projected:** passives/status/support events remain in type-specific generic observations; do not reinterpret their formula leaves as attack scores |

The separate 31-field resolution-stage support crosswalk is documented in [PLAN07_FORMULA_RESOLUTION_SUPPORT.md](PLAN07_FORMULA_RESOLUTION_SUPPORT.md). The next bounded stage-output slice is [PLAN07_FORMULA_DAMAGE_STAGE_OUTPUT_SUPPORT.md](PLAN07_FORMULA_DAMAGE_STAGE_OUTPUT_SUPPORT.md), which distinguishes seven named target/retaliation stage analogues from three unsupported/ambiguous self-side snapshots. Remaining work includes healing, resource, shield, effect/lifecycle and timing fields. Dusk's already-owned effect/proc subset and WerewuIf's current R244 actor-identity fix are intentionally outside this slice. Production submission remains locked.


## Armor-penetration follow-on

The six historical armor-penetration leaves are separately classified in [PLAN07_ARMOR_PENETRATION_SUPPORT.md](PLAN07_ARMOR_PENETRATION_SUPPORT.md). Three fields correspond to the current `armorChannels().ignored` diagnostics, one to a candidate scalar `effectivePenetration()` output, one to a candidate Back Stab base input, and one has no current true-critical consumer. The current diagnostic channels are not fed into target-side `exchangeBase()` damage; no formula was changed absent source-linked evidence.