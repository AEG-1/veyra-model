# Plan 07 — healing, revive and HP-context formula support crosswalk

**Status:** bounded classification of 13 historical formula leaves. Current Heal and Revive native transition helpers exist and are regression-tested here; historical value parity, row-level actor attribution and source/recipient semantics remain unverified.

## Pinned source accounting

The sanitized JSON receipt can be regenerated from the existing coverage ZIP with `python scripts/historical_pvp_corpus/summarize_healing_revive_crosswalk.py --coverage-archive PATH_TO_COVERAGE_ZIP --output healing-revive-crosswalk.json`. The builder verifies the pinned source archive, manifest, parser, coverage report and ZIP digests before emitting only field/path counts and value-state classes.

This slice reuses sanitized coverage artifact 16062205698 from source run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), parser v1.0.3. The source archive SHA-256 is 0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3be0053; coverage manifest SHA-256 is 4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72. No Parquet row was re-read or reconverted. No raw formula values, participant names, identifiers or source text are published.

Parent-row presence, scalar occurrences and nested raw-event occurrences are different denominators. Standalone combat logs have 7,016,751 rows; raw snapshots have 42,296 parent rows, partitioned into 56 player-context and 42,240 spectator-context snapshots. Standalone log values below are sanitized numeric zero/nonzero categories only; nonzero does not imply positive or expose a magnitude. Raw parent rows and nested event occurrence counts are not added together, and raw value-state marginals are not substituted for the nested event denominator.

## Per-field path inventory

| Historical formula path | Log rows with path / 7,016,751 | Log scalar occurrences | Log value states | Raw player / spectator parents | Raw parent rows / 42,296 | Nested raw-event occurrences |
|---|---:|---:|---|---:|---:|---:|
| actor_cleric_passive_heal | 932,573 | 932,573 | zero 932,573 | 11 / 9,371 | 9,382 | 96,028 |
| actual_healed | 79,944 | 79,944 | nonzero 79,847; zero 97 | 2 / 677 | 679 | 2,817 |
| heal_amount | 182,480 | 182,480 | nonzero 182,480 | 6 / 1,255 | 1,261 | 8,733 |
| heal_rate | 82,890 | 82,890 | nonzero 82,890 | 2 / 823 | 825 | 3,014 |
| healed | 30,856 | 30,856 | nonzero 30,743; zero 113 | 0 / 227 | 227 | 653 |
| healing_reduction | 711,029 | 711,029 | nonzero 711,029 | 8 / 5,651 | 5,659 | 46,713 |
| max_hp_rate | 525,422 | 525,422 | nonzero 525,422 | 5 / 5,996 | 6,001 | 33,483 |
| raw_heal | 107,854 | 107,854 | nonzero 107,854 | 2 / 723 | 725 | 3,273 |
| recipient_max_hp | 21,870 | 21,870 | nonzero 21,870 | 0 / 1,174 | 1,174 | 1,635 |
| revive_hp | 4,350 | 4,350 | nonzero 4,350 | 1 / 60 | 61 | 74 |
| revive_rate | 869 | 869 | nonzero 869 | 0 / 33 | 33 | 41 |
| source_max_hp | 21,870 | 21,870 | nonzero 21,870 | 0 / 1,174 | 1,174 | 1,635 |
| target_hp_max | 80,813 | 80,813 | nonzero 80,813 | 2 / 688 | 690 | 2,858 |

The raw player and spectator columns are parent snapshots containing the nested path. The final column is the nested occurrence count under d.state.new_logs[].details.formula.*. A snapshot may contain multiple embedded logs, so these values are not interchangeable. In particular, the 13 formula fields do not all co-occur on the same event or identify a shared actor/recipient.

The actor_cleric_passive_heal field is numeric zero on all 932,573 observed standalone log rows. The distinct healed and actual_healed paths have different presence counts (30,856 vs 79,944); they must not be treated as aliases just because their names are similar.

## Current maintained helper and transition crosswalk

| Historical field(s) | Current repository surface | Support classification | Limit |
|---|---|---|---|
| actual_healed, healed | src/core/effects.js applyHeal(), applyLoggedHeal(), and the returned healed values from applySkillHeal() | Applied-heal output candidates | The current helpers report input/applied healing and HP state. Historical fields have different row counts and are not proven to be the same output, same stage or same actor. applyLoggedHeal() consumes an already-applied amount and does not reapply Poison/Miracle Thread reductions. |
| raw_heal, heal_amount | applyHeal(target, amount) and applySkillHeal() (rawHeal, amplifiedHeal, appliedInput) | Input/intermediate candidates | No historical value join establishes whether these paths are base amount, amplified amount, pre-reduction amount or transaction input. |
| heal_rate | src/core/skill_rules.js getSkill('Heal').healRate; src/core/native_transition.js capturedHealResolver() | Candidate skill-rate input | Current Heal uses the canonical skill-book rate (5%) and requires a complete state-derived pre-Poison multiplier. Historical rate values are not emitted, so no equality is asserted. |
| healing_reduction | applySkillHeal() consumes explicit Poison and Miracle Thread reduction state; Dusk's separate poison_healing_reduction_active source path remains in the effect/proc lane | Ambiguous reduction observation | This generic path is not aliased to poison_healing_reduction_active, Poison, Miracle Thread, or a fixed 50% rule. No exact source or reducer mapping is established. |
| actor_cleric_passive_heal | src/core/effects.js exports clericPassive(), a direct helper that can apply 1.5% max-HP healing under explicit class/mirror/incoming-damage conditions | Helper exists; historical activation unsupported | The observed historical path is zero in every standalone-log row. The current primary Engine and native transition do not call clericPassive(); a helper and a Tier 1 direct helper test do not prove live integration or historical activation. |
| max_hp_rate, recipient_max_hp, source_max_hp, target_hp_max | Current helper inputs use target.maxHP (Heal/Revive) and, in other calculations, source/recipient HP state | HP-context candidates | The source/recipient/target roles are not established by these path names. max_hp_rate is broader than healing and is not promoted to a Heal-only coefficient. |
| revive_hp, revive_rate | src/core/effects.js reviveUnit(); src/core/native_transition.js capturedReviveResolver() | Revive outcome/rate candidates | The current bounded resolver uses 10% max HP for HP and shield, a one-full-recipient-owner-turn shield clock, same-side defeated target and explicit token cost. Historical fields are not joined to these values or to the same target snapshot. |

### Maintained Heal path

The current native transition resolver requires the canonical Heal definition and class kit, a same-side recipient, token cost 5, explicit resourceTransition: null, and a complete state-derived healMultiplier marked pre_poison. It then calls applySkillHeal(), which derives raw healing from the recipient max HP and canonical 5% skill rate, applies the supplied pre-Poison multiplier, then applies explicit Poison and Miracle Thread reduction state before passing the applied amount through applyLoggedHeal(). The resolver refuses to assume a neutral multiplier. This documents current repository behavior; it does not decode the historical heal_amount, raw_heal, heal_rate or actual_healed fields.

### Maintained Revive path

The current native transition resolver requires a same-side defeated non-self target, a captured Revive class kit, explicit resourceTransition: null, expiryClock: recipient_owner_turn, token cost 10, and the bounded 10% HP / 10% shield / one-full-turn contract. reviveUnit() validates finite in-range HP and the alive flag, checks shield ledgers, rejects pre-existing shield overlap and unresolved depleted prior Revive clocks, then mutates the target. The current helper is covered here by synthetic tests; historical revive_hp/revive_rate values are not used to parameterize it.

## R246 observer boundary

R246 routes heal and revive event kinds to supportObservations, retaining their generic formula, rawDetails, actor, target and skill context. It does not apply a typed Heal/Revive projection or translate these historical fields into applySkillHeal()/reviveUnit() arguments. The new regression verifies the 13 path names survive the R246 support observation unchanged and remain non-attack observations.

## Regression coverage and disposition

- tests/healing-revive-formula-support.cjs is registered in npm run test:smoke. It tests the R246 raw support-observation boundary, the current native Heal resolver with clean/Poison/Miracle Thread targets, fail-closed incomplete multipliers, already-applied heal consumption, the Revive resolver's exact state/clock result, rejection of pre-existing shield overlap, and the direct Cleric helper's bounded mirror behavior.
- scripts/historical_pvp_corpus/summarize_healing_revive_crosswalk.py verifies the pinned coverage ZIP, manifest/report/source archive identity, family denominators, all 13 per-field row/occurrence/context counts, and exact standalone-log value-state marginals before emitting sanitized JSON.
- tests/test_historical_pvp_healing_revive_crosswalk.py provides synthetic count/state and fail-closed manifest regression coverage. The historical lineage/privacy workflow compiles and executes it for relevant changes.

**Classification:** 13/13 paths are observed in the pinned corpus; current native Heal and Revive helper support exists for bounded synthetic transitions; R246 supplies raw support observations only. Historical formula parity, source/recipient identity, same-row co-occurrence, exact field-stage aliases and current server legality remain unverified. Dusk's poison_healing_reduction_active and other effect/proc/duration/tick paths remain separate. Production submission remains locked.
