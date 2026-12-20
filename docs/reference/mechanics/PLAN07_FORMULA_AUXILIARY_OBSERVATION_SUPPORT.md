# Plan 07 — residual auxiliary formula observations

**Status:** bounded evidence accounting for 15 residual paths in the pinned 192-path formula inventory. This slice adds no runtime mechanic, authorization rule, or historical formula-parity claim.

## Scope and pinned input

The 15 paths below were reconciled against the merged formula crosswalks, Dusk's 17-path effect/proc crosswalk, the active cost/resource and Mana Shield PRs, and the published #252 claims. The snapshot base for this work is `main` at `3d466e75e393e0c239b91084c24cdaed53bb2184`.

Input is the already-published sanitized coverage artifact **16062205698** from run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681): source archive SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`, parser v1.0.3, manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`, coverage report SHA-256 `89bf6f90a07aa06960ae8ab90e6f4644fbf7a4ef6098b712967c7108431812f1`, and coverage ZIP SHA-256 `3cc108229be7820ee59d0f57f4e551586c0316bbcca1a14a723481494bc4ee5f`. The 20-member source archive receipt reports 7,581,330 valid rows. This review reads only the sanitized aggregate manifest; it does not inspect/reconvert source Parquet or emit raw values.

Denominators remain independent: **7,016,751** standalone combat-log rows; **42,296** raw snapshot parents (56 player-perspective / 42,240 spectator-perspective). Nested event occurrences are reported separately. Perspective is the snapshot viewer context, not the owner/actor of a nested event.

## Per-path aggregate evidence

| Historical leaf | Standalone log rows present / 7,016,751 | Sanitized value-state counts on present log rows | Raw snapshot parents / 42,296 (player / spectator) | Raw nested occurrences |
|---|---:|---|---:|---:|
| `attack_notes` | 932,573 | empty array 152,262; nonempty array 780,311 | 9,382 (11 / 9,371) | 96,028 |
| `buff_rate` | 7,567 | nonzero number 7,567 | 195 (1 / 194) | 548 |
| `cleric_passive_disabled_mirror` | 932,573 | zero 824,496; nonzero 108,077 | 9,382 (11 / 9,371) | 96,028 |
| `curse` | 187,307 | nonempty string 187,307 | 3,608 (4 / 3,604) | 12,861 |
| `damage` | 8,712 | zero 100; nonzero 8,612 | 619 (4 / 615) | 800 |
| `defense_notes` | 932,573 | empty array 192,001; nonempty array 740,572 | 9,382 (11 / 9,371) | 96,028 |
| `kuraihong_pvp_damage_rate` | 932,573 | zero 836,348; nonzero 96,225 | 9,382 (11 / 9,371) | 96,028 |
| `main_hit_damage` | 3,313 | nonzero number 3,313 | 56 (2 / 54) | 274 |
| `outgoing_damage_reduction` | 12,458 | nonzero number 12,458 | 683 (2 / 681) | 1,110 |
| `source` | 8,712 | nonempty string 8,712 | 619 (4 / 615) | 800 |
| `sovereign_reprisal_followup` | 932,573 | zero number 932,573 | 9,382 (11 / 9,371) | 96,028 |
| `stacks` | 81,020 | nonzero number 81,020 | 1,486 (0 / 1,486) | 5,839 |
| `support_followup` | 932,573 | zero number 932,573 | 9,382 (11 / 9,371) | 96,028 |
| `support_source_skill_name` | 932,573 | nonempty string 932,573 | 9,382 (11 / 9,371) | 96,028 |
| `target_count` | 7,567 | nonzero number 7,567 | 195 (1 / 194) | 548 |

A path's log-row count is a marginal, not a unique event count. A raw parent count means at least one nested observation in that snapshot; nested occurrences may exceed parent rows. Equal marginals do not prove same-row co-occurrence, event identity, actor linkage, or a shared formula invocation. In particular, all-zero marginals for `sovereign_reprisal_followup` and `support_followup` are not proof that a mechanic is disabled or absent. The spectator-only raw-parent presence for `stacks` does not prove player-view absence outside the 56-row player-perspective sample.

## Current adapter and Engine boundaries

| Historical leaf(s) | Existing maintained surface | Classification and limit |
|---|---|---|
| `attack_notes`, `defense_notes` | R246 `buildAttackObservation()` copies actual arrays to `sourceNotes.attack` / `sourceNotes.defense`, and retains the complete `rawFormula`. | Direct diagnostic-note projection only. The aggregate contains array shape counts, not note contents; no note vocabulary, mechanic meaning, or attack/defense formula is inferred. Non-array inputs fall back to an empty `sourceNotes` array while the original value remains in `rawFormula`. |
| `curse` | R246 passive/status observations select `formula.effect ?? formula.curse ?? formula.status` for the generic `effect` label. `src/core/effects.js` has the explicit `applyVarkhorynCurse()` helper; Engine dispatch requires a caller-supplied named `proc.curse`, and unknown outcomes return `unknown_curse_outcome`. | Existing generic label fallback and a named helper are adjacent evidence, not a source-to-helper mapping. No historical curse vocabulary, actor/recipient role, duration, or outcome distribution is established here. |
| `damage` | R246 detailed support/effect observations retain the full formula object and raw details. `src/core/effects.js:applyDamage()` accepts an explicit amount and distinguishes input, blocked, post-shield damage, HP dealt, and net HP delta. | Generic historical `damage` is not assigned to any one current transaction stage or output. |
| `source` | R246's event-level `source` is the constant endpoint label `pvp_battle_state.php`; the historical `formula.source` remains inside the formula/raw-details object. Effect and damage helpers also accept explicit source attribution. | These are distinct fields/scopes. No equality, attribution ownership, or helper argument binding is established. |
| `stacks` | Current effect helpers accept explicitly scoped stack values (for example, Bleed's stack input and cap). | A generic historical numeric leaf is not bound to Bleed, Poison, a stack cap, or a specific effect/lifecycle phase. |
| `buff_rate`, `cleric_passive_disabled_mirror`, `kuraihong_pvp_damage_rate`, `main_hit_damage`, `outgoing_damage_reduction`, `sovereign_reprisal_followup`, `target_count` | No exact current R246 typed projection or one-to-one maintained Engine consumer was identified for these names in this bounded review. | Keep as raw observations. Similar concepts such as buffs, damage multipliers, target lists, or Cleric healing are not sufficient to infer the field's value, role, formula, or activation condition. |
| `support_followup`, `support_source_skill_name` | R246 support observations retain the formula object and raw event details. Attack observations separately expose `details.skill.is_support_followup` as `skill.isSupportFollowup`; the skill descriptor's `source_name` is another distinct input. | Do not conflate the historical formula leaves with `details.skill.is_support_followup`, `details.skill.source_name`, or a current support-action decision. The two formula paths remain raw metadata. |

For attack-kind observations, the adapter's explicit typed maps remain limited to the existing actor/target combat-stat, exchange, and resolution fields; none of these 15 paths is added to those maps. For passive/status/support kinds, the existing generic event observations preserve the original formula and raw details. This work does not widen those projections.

## Regression evidence

`tests/auxiliary-formula-observation-support.cjs` is a dedicated synthetic contract registered in `npm run test:smoke`. It asserts:

- all 15 paths survive R246 `rawFormula` and `formulaFieldsPresent` without source mutation;
- `attack_notes` / `defense_notes` are copied to their existing diagnostic arrays, without aliasing the source arrays;
- the attack observation's typed actor/target/exchange/resolution projections do not acquire speculative fields;
- `curse` uses only the existing passive/status generic-effect fallback, and support events preserve the complete formula as raw metadata;
- formula `source` stays distinct from the adapter's endpoint source label;
- formula `support_followup` / `support_source_skill_name` stay distinct from the skill descriptor's support flag/source name; and
- absent, null, empty-string, numeric-zero, false, empty-array, and malformed note-array values remain distinguishable in raw evidence.

These are synthetic adapter contracts, not historical event replay or arithmetic validation. No runtime semantics change and no historical formula parity is claimed.

## Disposition

| Evidence layer | Result for this 15-path slice |
|---|---|
| Historical path accounting | **15 / 15 observed** with standalone-log presence/state counts and separate raw parent/nested denominators |
| Current R246 observation | **Raw-preserved**; two note arrays and the generic passive/status curse label retain only their existing adapter behavior |
| Maintained Engine surface | **Adjacent helpers only** for curse, damage and stacks; no source-linked historical binding |
| Historical event linkage / formula parity | **Unverified** |
| Production behavior | **Unchanged; live submission remains locked** |
