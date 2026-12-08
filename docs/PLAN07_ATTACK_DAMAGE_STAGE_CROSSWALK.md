# Plan 07 — attack, exchange and primary-hit damage-stage crosswalk

**Status:** bounded current-code/test crosswalk for historical formula-path names; not formula parity, mechanics completion or qualification.

**Repository source snapshot:** \`main\` at \`d5adf0d029e670c9e27fbd11aa40ad668d2a9e3e\`.

**Historical input:** sanitized coverage inventory in PR #276, derived from source run \`47816824681\`, coverage artifact \`16062205698\`, parser v1.0.3 and source archive SHA-256 \`0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3be0053\`. This document uses only the already published aggregate inventory; it does not re-read Parquet or raw values.

## Scope and denominator boundaries

The #276 inventory assigns 79 literal names to the ordered lexical bucket \`attack_defense_exchange\` and 41 to \`damage_staging\`. Three fields are excluded from this follow-on to avoid overlap with the selected effect/proc crosswalk in PR #273: \`target_poisoned_before_exchange\`, \`raw_tick_damage\`, and \`tick_damage_preview\`. This leaves 78 and 39 names respectively. The bucket labels are lexical navigation aids, not semantic taxonomy; names such as \`attack_notes\`, \`defense_notes\`, \`before\`, \`after\` and \`consumed_before_gain\` are not automatically numeric damage variables.

The pinned denominator is 7,016,751 combat-log rows and 42,296 raw snapshots (56 player-perspective; 42,240 spectator). The #276 report retains per-path row presence, absence, nested occurrence and player/spectator counts. These are field-path marginals, not values or same-event co-occurrence. The log family has unknown perspective; the raw family is snapshot-level and nested logs have a different occurrence denominator. All fields remain observational and historically unverified.

PR #273 already accounts for 17 selected effect/proc/tick paths; PR #277 accounts for seven skill-descriptor/inventory paths. This document deliberately avoids those scopes.

## Current maintained arithmetic surfaces

| Source | Maintained responsibility | Crosswalk implication and limit |
|---|---|---|
| \`src/core/combat_math.js\` — \`makeUnitProfile\` | Validates supported nonnegative combat stats and probability inputs; clamps the explicit Back Stab penetration input. | Candidate boundary for core/equipment/pet stat inputs. Historical legacy bonuses, live bonuses and raw/used totals are not mapped one-to-one. |
| \`combat_math.js\` — \`clashScore\` | Computes a score from core plus half equipment. | Candidate for attacker/defender score fields; does not establish that every historical \`*_score\` field used this exact weighting or actor perspective. |
| \`combat_math.js\` — \`exchangeBase\` | Has standard, defense-family and Magic Knight base branches; computes retaliation base separately from the primary target base. | Candidate for exchange target/self base and retaliation fields. The historical \`exchange_winner\`, family and actor/recipient roles are not joined to these function inputs. |
| \`combat_math.js\` — \`effectivePenetration\`, \`armorChannels\` | Back Stab penetration combines a named skill base (doubled for poisoned targets) with an explicit buff, capped; core/equipment/pet armor channels return raw, used and ignored amounts. | Candidate for penetration and ignored-channel fields. Only the current modeled Back Stab path is represented; no historical field-level parity is established. |
| \`combat_math.js\` — \`barFactor\` | Combines registered class full-resource bonus, defense-family bonus, skill multiplier and Berserker health factor. | Candidate for bar/skill/class multiplier inputs. A historical generic multiplier or class cell cannot be inferred from row presence. |
| \`combat_math.js\` — \`deterministicDamage\` | Exposes ordered stages: skill, bar, outgoing, Power Slash, turn bonus, global, exchange/target multipliers, pre-critical; retaliation follows a separate path with its own intermediate rounding; shield blocking is returned separately. | Candidate for named stage fields and target/self damage summaries. Historical names are not aliases for these outputs until an event-level source crosswalk exists. |
| \`combat_math.js\` — \`resolveCrit\` | Applies the critical multiplier only when triggered and rounds with the Engine's JavaScript rounding rule. | Candidate for pre/post-critical and critical-multiplier fields. Does not identify the historical critical event or probability input. |
| \`src/core/engine.js\` — \`resolveAttack\` | Builds current attacker/defender stat projections with active modifiers; calculates clash and penetration; selects a family base; resolves skill/resource/riders; wires explicit multipliers into \`deterministicDamage\`; resolves crit/evade; applies target and retaliation damage through \`effects.applyDamage\`. | This is the maintained integration point. Its current caller-provided state and output contract do not prove equivalence to any historical row. |
| \`src/core/effects.js\` — \`applyDamage\`, \`fireballSplash\`, shield helpers | Applies shield/HP settlement and separate splash/reflect/retaliation-style secondary damage lanes. | Candidate for \`dealt\`, \`blocked\`, damage-input and secondary-hit event fields; the serialized historical fields are not demonstrated to be these exact function arguments/results. |
| \`src/core/skill_rules.js\` — \`barRules\`, \`getSkill\` | Supplies canonical current skill-family, resource and bar metadata. | Candidate source for current skill/bar modifiers; historical skill descriptors and formula leaf names alone are not current legal action evidence. |

## Regression evidence reviewed

| Existing test | Exact assertion surface | What remains outside its proof |
|---|---|---|
| \`tests/independent-sibling-audit-skullsplitter-r182-r539.cjs\` | For Rage 0, 75 and 100 probes, asserts \`afterSkill > 0\`, and \`afterBar === afterSkill * expectedBarFactor\` (1, 1 and 1.4 respectively). | Does not verify exchange-base derivation, raw stat channels, outgoing/Power Slash/turn/global stages, crit, retaliation or historical path aliases. |
| \`tests/independent-sibling-audit-r182-classes-r520.cjs\` | For selected Death Mark probes, asserts post-critical damage equals rounded pre-critical damage times the expected critical multiplier. | Does not establish the historical critical trigger, chance, multiplier source or the preceding damage-stage formula. |
| \`tests/independent-sibling-audit-fireball-r182-r541.cjs\` | Verifies a connected primary hit, secondary splash input of exactly 10% of main post-critical damage, living secondary recipients, and no splash after an evade. | Does not verify the primary exchange/base/armor pipeline or generic historical \`splash_damage_*\` path identity. |
| \`tests/independent-sibling-audit-mana-collapse-r182-r532.cjs\` | Verifies a 50% pre-hit shield strip and 1.35 shield-target multiplier in the bounded skill case; no-shield case returns multiplier 1. | Does not validate all shield, penetration or post-mitigation log fields, nor a generic historical \`damage_input\` mapping. |

These are narrow synthetic or sibling-audit regressions. They are useful evidence that selected current Engine lanes are exercised; they are not historical numeric parity tests. The broad #276 path inventory and the effect/skill crosswalks are likewise observational and do not expose raw formula values.

## Remaining 78 attack / exchange names

These paths share the #276 lexical group. Each name below is a separate observed literal path; grouping here only identifies plausible current source surfaces for manual follow-up.

**Stat, equipment, pet and modifier candidates (39 names):**

\`attack_core_base\`, \`attack_core_before_live_buffs\`, \`attack_core_effective\`, \`attack_core_legacy_bonus\`, \`attack_core_used\`, \`attack_live_bonus\`, \`attack_notes\`, \`attack_slot_buff_pct\`, \`defense_core_base\`, \`defense_core_before_live_buffs\`, \`defense_core_effective\`, \`defense_core_legacy_bonus\`, \`defense_live_bonus\`, \`defense_notes\`, \`defense_slot_buff_pct\`, \`equipment_attack\`, \`equipment_attack_base\`, \`equipment_attack_legacy_bonus\`, \`equipment_defense\`, \`equipment_defense_base\`, \`equipment_defense_legacy_bonus\`, \`pet_attack_base\`, \`pet_attack_contribution\`, \`pet_attack_contribution_base\`, \`pet_attack_contribution_legacy_bonus\`, \`pet_attack_legacy_bonus_raw\`, \`pet_attack_raw_total\`, \`pet_defense_base\`, \`pet_defense_contribution\`, \`pet_defense_contribution_base\`, \`pet_defense_contribution_legacy_bonus\`, \`pet_defense_legacy_bonus_raw\`, \`pet_defense_raw_total\`, \`score_attacker_attack_core\`, \`score_attacker_equipment_attack\`, \`score_defender_defense_core\`, \`score_defender_equipment_defense\`, \`true_critical_pet_def_ignored\`, \`actor_exchange_damage_multiplier\`.

**Exchange score, winner and primary/retaliation base candidates (28 names):**

\`advanced_retaliation_score_advantage\`, \`advanced_retaliation_score_attacker\`, \`advanced_retaliation_score_defender\`, \`advanced_retaliation_score_winner\`, \`advanced_retaliation_uses_own_stats\`, \`exchange_advantage_score\`, \`exchange_attacker_attack_core\`, \`exchange_attacker_defense_core\`, \`exchange_attacker_equipment_attack\`, \`exchange_attacker_equipment_defense\`, \`exchange_attacker_pet_attack_raw_total\`, \`exchange_attacker_pet_defense_raw_total\`, \`exchange_attacker_score\`, \`exchange_defender_attack_core\`, \`exchange_defender_defense_core_raw\`, \`exchange_defender_defense_core_used\`, \`exchange_defender_equipment_attack\`, \`exchange_defender_equipment_defense_raw\`, \`exchange_defender_equipment_defense_used\`, \`exchange_defender_pet_attack_raw_total\`, \`exchange_defender_pet_defense_raw_total\`, \`exchange_defender_pet_defense_used_total\`, \`exchange_defender_score\`, \`exchange_self_damage_base\`, \`exchange_target_damage_base\`, \`exchange_winner\`, \`retaliation_base\`, \`retaliation_rate\`.

**Armor penetration, critical and post-exchange modifier candidates (11 names):**

\`armor_penetration_core_ignored\`, \`armor_penetration_eq_ignored\`, \`armor_penetration_pct\`, \`armor_penetration_pet_ignored\`, \`back_stab_armor_penetration_pct\`, \`retaliation_critical_chance\`, \`retaliation_critical_multiplier\`, \`retaliation_critical_triggered\`, \`after_exchange_buff_self_damage\`, \`after_exchange_buff_target_damage\`, \`target_exchange_damage_multiplier\`.

These name groups are not semantically disjoint: several paths could represent inputs, intermediate diagnostics or final summaries. \`attack_notes\` and \`defense_notes\` are not assumed numeric; \`advanced_retaliation_*\` fields have no dedicated reviewed numeric parity assertion here.

## Remaining 39 damage-stage lexical names

**Primary/target/self damage stage candidates (24 names):**

\`advanced_damage_base_to_target\`, \`after_global_multiplier_self_damage\`, \`after_global_multiplier_target_damage\`, \`after_outgoing_self_damage\`, \`after_outgoing_target_damage\`, \`after_power_slash_self_damage\`, \`after_power_slash_target_damage\`, \`after_turn_bonus_self_damage\`, \`after_turn_bonus_target_damage\`, \`balanced_damage_base\`, \`combat_outgoing_multiplier\`, \`critical_multiplier\`, \`damage\`, \`damage_dealt\`, \`damage_input\`, \`dealt\`, \`flat_bonus\`, \`global_damage_multiplier\`, \`main_hit_damage\`, \`outgoing_damage_reduction\`, \`outgoing_multiplier\`, \`power_slash_multiplier\`, \`pre_critical_self_damage\`, \`pre_critical_target_damage\`.

**Generic stage markers, counter/resource and secondary-damage candidates (15 names):**

\`after\`, \`before\`, \`consumed_before_gain\`, \`counter_multiplier\`, \`kuraihong_pvp_damage_rate\`, \`pre_outgoing_self_damage\`, \`pre_outgoing_target_damage\`, \`self_damage_dealt\`, \`self_damage_input\`, \`solo_rate_multiplier\`, \`splash_damage_base\`, \`splash_damage_input\`, \`target_damage_dealt\`, \`target_damage_input\`, \`turn_bonus_multiplier\`.

\`consumed_before_gain\` is a resource-order annotation by name, not assumed to be damage. \`before\` and \`after\` are generic stage labels; \`balanced_damage_base\`, \`counter_multiplier\`, \`kuraihong_pvp_damage_rate\` and \`solo_rate_multiplier\` have no field-specific current formula mapping established in this review. Tick-specific paths were excluded above because they are covered by PR #273.

## Evidence status and next validation needed

- Current code contains explicit deterministic formulas and stage outputs for modeled inputs, and the reviewed tests exercise selected bar, post-critical, splash and shield examples.
- The inspected test subset does not provide a numeric regression for the 78 observed exchange/armor/pet paths or for every primary-hit damage-stage path. No one-to-one historical path-to-Engine-variable map is established.
- The large 192-path inventory supplies row/absence and perspective denominators; it does not show values, same-event co-occurrence, actor role, skill source, match version or formula inputs.
- A stronger parity test requires privacy-cleared source-linked events with known actor/recipient and source/version, the exact pre-action stats/modifiers, skill/family and target/retaliation state, the intermediate arithmetic values/rounding boundary, and an expected output. Without that, a generic path name or synthetic positive hit must not be promoted to formula support.
- No formula was inferred, no runtime source was changed, and no raw row/value was emitted by this crosswalk. This is a candidate source/test map and explicit gap list only.
