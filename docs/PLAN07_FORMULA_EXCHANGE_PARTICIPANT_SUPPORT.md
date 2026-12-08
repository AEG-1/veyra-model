# Plan 07 — exchange participant snapshot and post-skill field support

**Status:** bounded 16-path historical evidence supplement to the attack/exchange crosswalk. This is not an actor/target role join, a stage-parity claim, or a request to expand the typed Engine adapter.

## Scope and pinned evidence

This supplement covers six attacker snapshot leaves, nine defender snapshot leaves, and one post-skill target-damage leaf:

| Group | Historical formula leaves |
|---|---|
| Attacker snapshot | `exchange_attacker_attack_core`, `exchange_attacker_defense_core`, `exchange_attacker_equipment_attack`, `exchange_attacker_equipment_defense`, `exchange_attacker_pet_attack_raw_total`, `exchange_attacker_pet_defense_raw_total` |
| Defender snapshot | `exchange_defender_attack_core`, `exchange_defender_defense_core_raw`, `exchange_defender_defense_core_used`, `exchange_defender_equipment_attack`, `exchange_defender_equipment_defense_raw`, `exchange_defender_equipment_defense_used`, `exchange_defender_pet_attack_raw_total`, `exchange_defender_pet_defense_raw_total`, `exchange_defender_pet_defense_used_total` |
| Post-skill stage | `exchange_target_damage_after_skill` |

These paths supplement, and do not replace, the existing 43-field [attack/exchange crosswalk](PLAN07_FORMULA_ATTACK_EXCHANGE_SUPPORT.md). They are distinct from the unprefixed actor/target profile paths and the selected `score_attacker_*` / `score_defender_*` inputs already covered there.

Source: sanitized coverage artifact **16062205698** from run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), parser v1.0.3, source archive SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3a3be0053`, manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`. Only aggregate counts and zero/nonzero value-shape counts are used; no raw values, identities, match identifiers or event bodies are reproduced.

The standalone log denominator is **7,016,751** rows. The raw snapshot-parent denominator is **42,296** rows (56 player-perspective and 42,240 spectator-perspective). The raw nested log occurrence count is **96,028** for each path; this is separate from both the standalone-log and parent-snapshot units.

## Field-level presence

All 16 paths are present on **932,573 / 7,016,751** standalone log rows. Each is present in **9,382 / 42,296** raw parents (11 player-perspective / 9,371 spectator-perspective) and has **96,028** nested raw-log occurrences.

| Historical formula leaf | Standalone log value states (7,016,751 rows) |
|---|---|
| `exchange_attacker_attack_core` | nonzero number: 931,663; zero number: 910 |
| `exchange_attacker_defense_core` | nonzero number: 930,048; zero number: 2,525 |
| `exchange_attacker_equipment_attack` | nonzero number: 904,555; zero number: 28,018 |
| `exchange_attacker_equipment_defense` | nonzero number: 892,229; zero number: 40,344 |
| `exchange_attacker_pet_attack_raw_total` | nonzero number: 903,101; zero number: 29,472 |
| `exchange_attacker_pet_defense_raw_total` | nonzero number: 888,265; zero number: 44,308 |
| `exchange_defender_attack_core` | nonzero number: 931,545; zero number: 1,028 |
| `exchange_defender_defense_core_raw` | nonzero number: 930,273; zero number: 2,300 |
| `exchange_defender_defense_core_used` | nonzero number: 930,273; zero number: 2,300 |
| `exchange_defender_equipment_attack` | nonzero number: 875,654; zero number: 56,919 |
| `exchange_defender_equipment_defense_raw` | nonzero number: 865,127; zero number: 67,446 |
| `exchange_defender_equipment_defense_used` | nonzero number: 865,127; zero number: 67,446 |
| `exchange_defender_pet_attack_raw_total` | nonzero number: 856,857; zero number: 75,716 |
| `exchange_defender_pet_defense_raw_total` | nonzero number: 871,072; zero number: 61,501 |
| `exchange_defender_pet_defense_used_total` | nonzero number: 871,065; zero number: 61,508 |
| `exchange_target_damage_after_skill` | nonzero number: 932,454; zero number: 119 |

The field-state buckets are mutually exclusive per path and sum to the standalone row-presence count. Identical marginals for the raw/used defender defense core and equipment paths do not prove equal per-row values or a one-to-one relationship. The 16 matching presence counts do not prove that the fields co-occur on each of the 932,573 rows. The parent counts and nested occurrence counts are not actor/defender role joins and cannot establish that the raw snapshot, current player state and event log share the same temporal state.

## Current model boundary

The maintained R246 adapter maps unprefixed profile paths into `actorCombatStats` and `targetCombatStats` (for example `attack_core_base`, `defense_core_base`, and their equipment/pet channels). Its typed `EXCHANGE_FIELDS` separately maps exchange scores, selected score inputs (`score_attacker_attack_core`, `score_attacker_equipment_attack`, `score_defender_defense_core`, `score_defender_equipment_defense`), and damage bases. None of the 16 prefixed snapshot/post-skill paths is in those named projections. They remain in the complete `rawFormula` object.

The current Engine computes its ordinary clash with `clashScore(attackerCurrent.attackCore, attackerCurrent.attackEquipment)` against `clashScore(defenderCurrent.defenseCore, defenderCurrent.defenseEquipment)`, applies current modifiers, then calls `exchangeBase()` with the current in-memory attacker/defender profiles. The resulting `base.targetAfterSkill` is computed from `targetBase × skill exchange multiplier + skill extra damage`. That implementation supplies adjacent model behavior, but does not establish that the historical `exchange_attacker_*` / `exchange_defender_*` snapshots encode the same actor roles, time boundary, modifier ordering, or raw-versus-used semantics. It also does not establish that `exchange_target_damage_after_skill` is numerically identical to `base.targetAfterSkill`.

No field remapping is introduced. Do not promote the historical snapshot values into current state profiles, derive current actor/target ownership, or substitute a computed `targetAfterSkill` value for the historical observation without a source-linked event join and parity evidence.

## Regression evidence and disposition

`tests/exchange-participant-snapshot-formula-support.cjs`, registered in `npm run test:smoke`, verifies:

- all 16 fields remain unchanged in R246 `rawFormula` and `formulaFieldsPresent`;
- none enters `actorCombatStats`, `targetCombatStats`, the current typed exchange projection, or damage-resolution projection;
- explicit numeric zeros are preserved and raw-vs-used fields remain independent source keys;
- the existing typed `exchange_target_damage_base` and `target_damage_input` stay separate from the untyped `exchange_target_damage_after_skill` leaf;
- a non-attack event retains the fields as generic formula data and does not enter the attack projection; and
- the read-only adapter does not mutate the input payload.

These are Tier 1 synthetic adapter-contract tests. They validate raw preservation and mapping separation, not historic actor identity, per-row co-occurrence, stage parity, score arithmetic, or Engine correctness against the server.

| Evidence layer | Result |
|---|---|
| Historical inventory | **16 / 16 paths observed** with log, parent and nested denominators |
| Value shape | **16 numeric paths**, preserving zero/nonzero state |
| Current R246 mapping | **Raw-only supplement**; no typed actor/target/exchange/resolution mapping added |
| Historical role/time alignment / post-skill parity | **Unverified** |
| Production behavior | **Unchanged; submission remains locked** |

Production submission and activation remain locked.
