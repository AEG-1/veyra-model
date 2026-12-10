
# Plan 07 — single-match baseline mechanics census

**Status:** corrective rule audit in progress; inventories are not live-client mechanics certification, action authorization, or training approval.

**Scope:** one privacy-safe, owner-authorized match survey plus a rule-by-rule evidence audit of skill costs, token/resource transitions, basic state, effects, targets, turn/actor state, and edge boundaries. This document separates direct observations, retained historical aggregates, source-code behavior, Engine assumptions, synthetic contracts, and unresolved live behavior. An inventory row is not a discovered rule.


## 0. Corrective control: a catalog is not a rules audit

This section is a required process correction after the R557 token mismatch. The prior work catalogued formula paths, historical marginals, skill names, rider fields and adapter shapes, but those inventories were sometimes treated as though the underlying game rule had been discovered. That conclusion was too strong. R557 v1/v2's 35–100 token generator and 100 maximum were reproducible Engine assumptions, not verified live match-start rules. The owner-reported 40/40 observation exposed that gap. R557.3 now represents the match-start observation as a separate version; its passing synthetic checks prove the new generator's behavior, not the complete live token lifecycle.

**No mechanic may be described as a discovered, supported or corroborated game rule merely because it appears in a JSON catalog, source file, formula-path inventory, historical aggregate, UI label, current adapter, or passing synthetic test.** Those materials answer different questions and must remain separate.

### Evidence classes — what each source can and cannot prove

| Evidence class | What it can establish | What it cannot establish by itself |
|---|---|---|
| Current controlled-actor response | Exact fields and wire types returned for that authenticated viewer, actor, side, turn, match and response cursor | A causal transition, server acceptance, hidden inventory, another participant's private state, or a universal rule |
| Same-match action/event sequence | Actor-linked before/action/after observations and naturally observed boundaries when the event and snapshots are joined by a verified cursor/turn | Unobserved alternatives, all classes/modes, or hidden server checks not represented in the sequence |
| Independent game/source implementation or explicit rule source | The rule encoded by that exact version/source and the conditions visible in that implementation | That the deployed current server/client uses the same version, or that the rule is exercised in every mode |
| Historical aggregate or cost reference | Frequencies/marginals and values within the stated capture cohort, parts and normalization | Current universal costs, actor inventory, action legality, chronology, co-occurrence, trigger causality, or before/after effects |
| Maintained Engine implementation | What VEYRA currently computes and the code path that consumes an input | That the live game uses the same equation, order, trigger, target or timing |
| Synthetic fixture / regression | That the maintained code obeys the fixture's explicitly declared input and expected-output contract | That the fixture reflects a live rule or proves parity with the game |
| Owner-reported direct observation | An attributable observation within the exact scope stated by the owner; it may justify a bounded versioned baseline | Missing event details, exact per-unit values, source build, universal transitions, or unrelated mechanics not included in the report |
| Inference / estimate | A hypothesis for investigation | Any supported candidate, formula, probability, permission or release decision |

### Required evidence-to-rule card

For **each skill, rider, passive/status, target rule and lifecycle rule**, the audit must record the following. A field may be UNKNOWN; it must not be omitted or silently filled from a default.

1. **Identity and scope:** exact skill/effect ID and name, source/build/version, game mode, class, current controlled actor, side/slot pseudonym, and whether the item is actually present in that actor's same-response inventory.
2. **Activation / trigger:** event that activates it, actor that causes it, eligibility and preconditions, chance/proc rule if any, and explicit evidence for the trigger. Formula presence is not trigger evidence.
3. **Readiness / legality:** cooldown, charges, token balance/max, advanced-resource balance/name/max, full-resource requirement, alive/turn restrictions, target kind, and complete supported target domain. Keep unavailable, unknown and known-empty distinct.
4. **Cost and ordering:** exact descriptor cost, resource cost, token debit, HP cost, consumption order, and same-event before/after values. Do not substitute historical full for requires_full_resource.
5. **Resolution:** formula inputs, formula stages and order, critical/armor/penetration/shield interactions, splash/counter/redirect behavior, rounding and caps, plus the actual event/output used to validate each stage.
6. **State mutation:** which actor/target fields change, effect owner/applier/recipient, stack/refresh/clear behavior, amount, duration unit and expiry clock; distinguish action-turn, owner-turn, round and wall-clock timing.
7. **Boundaries and negatives:** naturally observed zero/missing/null/empty states, cap reached/not reached, invalid targets, wrong actor/side/turn, unavailable skill, death/revive, match end and any counterexample. If the match did not contain a boundary, mark it NOT_OBSERVED; do not create a synthetic event and call it discovery.
8. **Implementation and tests:** one canonical maintained Engine consumer, exact function/file and input schema, a positive test, negative test, boundary test and interaction test. State which tests are live-evidence-backed versus synthetic contract tests.
9. **Disposition:** CORROBORATED_SUPPORTED, OBSERVED_BOUNDED, HISTORICAL_COHORT_ONLY, HISTORICAL_SOURCE_TRANSCRIPTION_ONLY, IMPLEMENTATION_CONTRACT_ONLY, ENGINE_ASSUMPTION_ONLY, SYNTHETIC_CONTRACT_ONLY, INFERRED_NOT_SUPPORTED, or UNKNOWN_FAIL_CLOSED, with an explicit reason and next evidence needed.

A row can be promoted to CORROBORATED_SUPPORTED only when its semantics are corroborated for the stated scope, the exact maintained path consumes those semantics, and positive/negative/boundary/interaction tests exercise the contract. A source formula plus a synthetic test is still SYNTHETIC_CONTRACT_ONLY; a historical cost plus a skill name is still HISTORICAL_COHORT_ONLY. A bounded owner-reported fact remains bounded to what was actually reported. If evidence conflicts, stop promotion, record both sources and their scope/version, and resolve the conflict without rewriting old artifacts or silently changing a prior identity.

### Stop rules for incomplete mechanics

- Never infer a skill's legal availability from a name in skill_book.json, a class-kit reference list, a historical event frequency, a UI button, or an aggregate skill-cost row. The same-response authenticated actor inventory and its exact descriptor are required for current candidate construction.
- Never infer a rider trigger from the fact that a numeric field exists in skill_riders.json; trigger probability, trigger event, owner, target, ordering and expiry are separate facts.
- Never copy page effects[], labels, aggregate shield, or roster fields into source-owned Engine ledgers without a versioned mapping for the exact field semantics and lifecycle.
- Never infer token gain, refund, free-proc, cap application, debit order, turn reset or death persistence from a 40/40 initial state, a synthetic cap fixture, advanced-resource +25, or historical marginal costs.
- Never promote a candidate domain from partial legal-candidate enumeration. Unsupported members must be quarantined and visible in the coverage receipt; a global completeness claim requires complete domain accounting.
- Never interpret a green build/smoke workflow as game-rule verification. It proves only the tested repository contracts at that exact head.

The existing 192-path / 15-crosswalk structural inventory remains valuable path accounting, but it is not a semantic mechanics census. The audit must revisit every path/signature and explicitly link it to a rule card or mark it structural-only / unresolved. No Parquet reconversion or rescan of unchanged pinned inputs is required; reuse accepted artifacts and sanitized receipts.

## 1. Evidence hierarchy and current token baseline

The owner reported a direct match survey in [#489 comment 7586092012](https://github.com/AEG-1/veyra-model/issues/489#issuecomment-7586092012), posted **2026-12-10 12:31:23 UTC**: every character starts at **40 tokens** and the token balance is capped at **40**. The owner then explicitly corrected the earlier “calls at 40” wording and accepted the 40 initial / 40 cap interpretation in [#489 comment 7586302451](https://github.com/AEG-1/veyra-model/issues/489#issuecomment-7586302451), posted **2026-12-10 12:38:58 UTC**.

This is an attributable owner-reported direct-match observation, and is sufficient to correct the synthetic match-start prior in a separately versioned root generator. It is not a retained raw per-side/per-turn capture: the repository does not currently contain the match ID, source build/version, capture timestamp for that match, turn/cursor sequence, or ten combatants' numeric start rows. The next capture must preserve those relationships without publishing account identifiers or raw response bodies.

| Claim | Evidence source | Current disposition |
|---|---|---|
| Start balance is 40 for each character | Owner-reported match survey, #489 comment 7586092012; accepted/corrected in 7586302451 | **Owner-reported observation**; no retained per-unit receipt yet |
| Maximum is 40 | Same owner-reported survey and correction | **Owner-reported observation**; per-unit tokens_max has not been retained in the sanitized client receipt |
| R557 v1/v2 synthetic roots | training/pipeline/engine_simulator_root_source_r557.js | Existing generator samples 35–100 and sets max 100; this conflicts with the owner-reported match-start prior |
| R557 v3 | [PR #525](https://github.com/AEG-1/veyra-model/pull/525), exact head 5b0393d234e69962fae09031ebcf00dc1f1744b0 | Separate fixed 40/40 version; preserves v1/v2 RNG order and pins the pre-v3 seed-5571001 tuple. Exact-head Engine #48560456372, shadow artifact #48560456442, source/build verification, provenance/cost tests, smoke groups and release-fail-closed pass. PR remains unmerged/draft pending independent review; no token-lifecycle parity is implied |
| Skill token debit and any gain/refund | R445 action envelope / native transition | Existing current-viewer envelope emits actor-specific source-backed max and currently models zero token gain for the represented action path; no complete same-match lifecycle proof |
| Advanced resource | R445 resource transition and catalog | Separate ledger from skill tokens; do not interpret the common +25 / max-100 resource transition as token gain |
| Death / turn / round boundary | No source-linked sequence currently retained | **Unresolved** |

The sanitized current-client receipt docs/evidence/current-client/manual-devtools-2026-12-08.json records a GET-only capture from pvp_battle_state.php and the response's shape. It explicitly records responseBodies: false and has no retained numeric token rows or a named tokens_max value. The R244 adapter reads tokens and optional tokens_max, but before this census update normalized missing and null values both to null, and rejected an explicit zero maximum. R244 now exposes tokensFieldPresent, tokensFieldState, tokensMaxFieldPresent and tokensMaxFieldState; R246 snapshots carry the same field states with match/cursor/turn/side/slot context. These are observation diagnostics only, not a claim that a new live capture has been taken.

### Token and advanced-resource ledgers are distinct

- **Skill tokens:** the R445 token transition uses the current actor's explicit tokensMax and the represented skill cost. A missing/unknown max does not become a guessed 40 or 100. A zero max can now be retained as an observation but remains unusable for action construction, which requires a positive max.
- **Advanced resource:** catalog/common-transition +25 and max-100 behavior belongs to the advanced resource meter, with its own name/current/max fields. It is not a free-token proc.
- **Test fixtures:** tests/cost-resource-formula-support.cjs includes generic synthetic token fixtures. A fixture defaulting to 40 tokens with max 100, or a generic gain of 25, is not a live match observation and must not override the owner-reported match-start prior.
- **Historical cost cohort:** the skill cost reference is capture-part aggregate evidence. It supports a maintained base-cost table in its stated cohort, not a same-match action sequence proving the debit/gain/cap lifecycle for every skill.

## 2. Single-match capture protocol still required

The capture should be owner-authorized, privacy-cleared, read-only, and limited to a single complete match. Do not submit actions, alter state, intercept private requests, or publish account/match/user identifiers.

For every retained observation, record:

1. **Provenance:** source endpoint, observed application/client build or version if exposed, capture time UTC, match mode, response cursor requested, response last_log_id, and whether the source row is the initial snapshot or a later poll.
2. **Participant identity within the capture:** stable pseudonym for each of the ten (or mode-appropriate) combatants, side, slot, current actor key pseudonym, and whether the field was present on that exact row. Keep the pseudonym mapping private and discard real identifiers from the published artifact.
3. **Field state:** one of absent, explicit null, explicit zero, positive numeric, negative/malformed, empty string, numeric string, boolean, array/object, or non-finite as appropriate. Preserve source type separately from normalized numeric value.
4. **Action event:** actor pseudonym, turn number/cursor, skill ID and name, target kind and pseudonym(s), descriptor cost, resource cost, full-resource requirement, cooldown, charges, before/after token and advanced-resource values, and the exact log entry that links the action to the transition.
5. **Boundary coverage:** initial match start; ordinary paid skill; zero-cost/basic action; resource-consuming skill; any observed gain/refund/free-token proc; a balance at the cap; an observation just below/at/above a claimed boundary where naturally present; owner-turn transition; opponent-turn transition; death/elimination; revive; and match end.
6. **State surface:** HP/alive, aggregate shield and any independently identified shield source, status/effect objects, applier/owner/recipient, duration and expiry clock, stack/refresh behavior, skill inventory/IDs/costs, target kind, actor/turn/side, revives, redirects, counters, and mode.
7. **Negative controls:** a row with a field absent; explicit null; zero; known empty array; nonempty array; a skill unavailable to the actor; an invalid target kind; and an effect present on the display that cannot be attributed to an application event.

A field is not “observed” merely because it exists somewhere in the response. It must be joined to the same response, participant, side, turn, cursor, and action/event. Historical aggregate marginals are not co-occurrence evidence. If no natural example of a boundary occurs in the single match, leave that boundary unresolved instead of generating or injecting it.

## 3. Maintained token-observation changes

The census implementation adds the following diagnostics:

| Layer | Maintained projection | What it does not establish |
|---|---|---|
| R244 normalizeGameClientBattleState | Preserves token/max normalized values and separate absent/null/undefined/empty-string/numeric-zero/positive/negative source states | Does not authenticate a token cap; does not infer a transition |
| R244 native-input bridge | Retains exact token-field source state in its diagnostic sourceFieldStates; explicit zero can cross as zero | Does not authorize zero max; the existing action envelope still needs a positive actor-specific max |
| R442/R443/R445 action envelope | Requires sourceFieldStates.tokens to be number_zero/number_positive and tokens_max to be number_positive in addition to safe-integer normalized balances | A numeric string such as `"40"` may remain visible as a normalized display value, but cannot supply action authority; zero maximum remains observed and unusable |
| R246 current_roster_display_snapshot | Adds tokensMax to present raw fields and tokenFieldStates for token and max, scoped by source, match ID, response log cursor, turn, side and slot | A snapshot is not an action debit, proc, cap event, or event-time ledger |
| R557.3 draft | Separate match-start fixed 40/40 generator version | Does not validate the later skill debit/gain/refund/free-proc/turn/death lifecycle |

Regression fixtures cover absent, null, own-undefined, numeric-string, explicit-zero and positive-40 token/max fields. No live endpoint request is made by these tests.

## 4. Skill inventory — all 43 named rows

Source: data/skill_book.json and data/skill_cost_reference_2026-11-06.json. The cost reference states **590,876 normalized events**, **132,269 skill-cost rows**, and **12,145 unique matches**, from capture parts 18–20 only. All 43 skill names align between the maintained skill book and cost reference; each has baseCost = effectiveCost = scaledCost and status consistent_in_capture_cohort. Observation counts below are cost-row counts for that historical cohort, not current match counts and not lifecycle co-occurrence.

| Skill | Base cost | Cost observations | Historical cohort status |
|---|---:|---:|---|
| Aegis Intervention | 6 | 115 | consistent_in_capture_cohort |
| Arcane Sacrifice | 3 | 1215 | consistent_in_capture_cohort |
| Astral Cataclysm | 15 | 134 | consistent_in_capture_cohort |
| Back Stab | 3 | 3246 | consistent_in_capture_cohort |
| Black Sky Volley | 15 | 794 | consistent_in_capture_cohort |
| Blessed Recovery | 8 | 743 | consistent_in_capture_cohort |
| Blood Pact | 5 | 472 | consistent_in_capture_cohort |
| Brand of Guilt | 8 | 583 | consistent_in_capture_cohort |
| Confession Breaker | 8 | 249 | consistent_in_capture_cohort |
| Deadeye Release | 8 | 1097 | consistent_in_capture_cohort |
| Death Mark | 8 | 3533 | consistent_in_capture_cohort |
| Divine Barrier | 12 | 742 | consistent_in_capture_cohort |
| Eclipse Sever | 15 | 138 | consistent_in_capture_cohort |
| Elemental Dominion | 8 | 1575 | consistent_in_capture_cohort |
| Final Sentence | 15 | 184 | consistent_in_capture_cohort |
| Final Wish | 15 | 763 | consistent_in_capture_cohort |
| Fireball | 6 | 1363 | consistent_in_capture_cohort |
| Heal | 5 | 4799 | consistent_in_capture_cohort |
| Heaven Mercy | 15 | 149 | consistent_in_capture_cohort |
| Ironclad Strike | 6 | 1529 | consistent_in_capture_cohort |
| Judgment Bash | 5 | 466 | consistent_in_capture_cohort |
| Judgment Seal | 3 | 2209 | consistent_in_capture_cohort |
| Killer Instinct | 5 | 1519 | consistent_in_capture_cohort |
| Mana Collapse | 12 | 1747 | consistent_in_capture_cohort |
| Meteor Sigil | 6 | 2533 | consistent_in_capture_cohort |
| Mirror Aegis | 10 | 532 | consistent_in_capture_cohort |
| Piercing Starshot | 15 | 669 | consistent_in_capture_cohort |
| Poison Bloom | 12 | 391 | consistent_in_capture_cohort |
| Power Slash | 9 | 21713 | consistent_in_capture_cohort |
| Purifying Flame | 12 | 591 | consistent_in_capture_cohort |
| Radiant Guard | 8 | 923 | consistent_in_capture_cohort |
| Ragnarok Cleave | 15 | 395 | consistent_in_capture_cohort |
| Rampage Howl | 12 | 2688 | consistent_in_capture_cohort |
| Revive | 10 | 102 | consistent_in_capture_cohort |
| Runebound Slash | 6 | 392 | consistent_in_capture_cohort |
| Sanctified Breach | 3 | 849 | consistent_in_capture_cohort |
| Sanctified Verdict | 12 | 25 | consistent_in_capture_cohort |
| Skullsplitter | 8 | 3000 | consistent_in_capture_cohort |
| Slash | 0 | 66070 | consistent_in_capture_cohort |
| Spellbreaker Cut | 8 | 109 | consistent_in_capture_cohort |
| Taunt | 10 | 258 | consistent_in_capture_cohort |
| Venom Rend | 8 | 570 | consistent_in_capture_cohort |
| Warrior Aura | 6 | 1095 | consistent_in_capture_cohort |

The inventory is a descriptor/cost checklist, not a statement that all 43 skills are in one actor's visible inventory or that every skill has been observed in the current single-match survey. The survey must record only the skills actually exposed in each current actor's same-response me.skills inventory.

## 5. Rider inventory — all 20 maintained skill riders

Source: data/skill_riders.json. Values below are the maintained rider data, not newly inferred effects. Trigger eligibility is a separate question from formula presence.

| Skill | Maintained rider fields | Trigger / evidence disposition |
|---|---|---|
| Astral Cataclysm | {"splashSkillDamageMultiplier":12,"debuffedSplashMultiplier":1.5,"splashIgnoresCritAndGlobal":true} | formula/rider fields maintained; trigger eligibility not independently established here |
| Back Stab | {"pierce":true} | formula/rider fields maintained; trigger eligibility not independently established here |
| Black Sky Volley | {"rainRate":0.1,"poisonedTargetRainMultiplier":1.5,"rainOwnerTurns":2} | formula/rider fields maintained; trigger eligibility not independently established here |
| Brand of Guilt | {"applyNextCasterActionMark":0.25} | formula/rider fields maintained; trigger eligibility not independently established here |
| Deadeye Release | {"focusScaling":true} | formula/rider fields maintained; trigger eligibility not independently established here |
| Death Mark | {"poisonedCritDamageBonus":0.5,"applyNextCasterActionMark":0.25} | formula/rider fields maintained; trigger eligibility not independently established here |
| Eclipse Sever | {"selfShieldDamageMultiplier":1.5,"shieldRate":0.3,"fullBarShieldBonus":0.3} | formula/rider fields maintained; trigger eligibility not independently established here |
| Final Sentence | {"baseDamageMultiplier":1.5,"perDebuffMultiplier":0.2,"maxDebuffStacks":3} | formula/rider fields maintained; trigger eligibility not independently established here |
| Final Wish | {"noBarBonus":true,"critChanceBonus":0.25,"critDamageBonus":0.6,"poisonedCritDamageBonus":0.4,"postHit":"final_wish_burst"} | formula/rider fields maintained; trigger eligibility not independently established here |
| Fireball | {"splashRate":0.1} | formula/rider fields maintained; trigger eligibility not independently established here |
| Killer Instinct | {"critDamageBonus":1,"poisonedCritDamageBonus":0.5} | formula/rider fields maintained; trigger eligibility not independently established here |
| Mana Collapse | {"damageVsShieldMultiplier":1.35,"shieldStripRate":0.5} | formula/rider fields maintained; trigger eligibility not independently established here |
| Piercing Starshot | {"critChanceBonus":0.35,"critDamageBonus":0.6,"poisonedCritDamageBonus":0.4,"pierce":true} | formula/rider fields maintained; trigger eligibility not independently established here |
| Poison Bloom | {"poisonAllEnemiesTurns":3} | formula/rider fields maintained; trigger eligibility not independently established here |
| Purifying Flame | {"damageVsBuffMultiplier":1.4} | formula/rider fields maintained; trigger eligibility not independently established here |
| Ragnarok Cleave | {"forceCrit":true,"hpCostRate":0.1,"preCostHpRamp":true} | formula/rider fields maintained; trigger eligibility not independently established here |
| Runebound Slash | {"shieldRate":0.25} | formula/rider fields maintained; trigger eligibility not independently established here |
| Skullsplitter | {"fullBarMultiplier":1.4} | formula/rider fields maintained; trigger eligibility not independently established here |
| Spellbreaker Cut | {"bonusWhenBuffRemoved":0.5,"triggerStatus":"unknown_trigger_eligibility"} | unknown_trigger_eligibility |
| Venom Rend | {"noBarBonus":true,"targetMaxHpDamage":0.03,"poisonedTargetMaxHpDamage":0.06} | formula/rider fields maintained; trigger eligibility not independently established here |

In particular, Spellbreaker Cut explicitly retains triggerStatus: unknown_trigger_eligibility. A rider formula, such as a damage multiplier or poison duration, does not itself establish its trigger condition, owner, refresh semantics or expiry clock.

## 6. Non-skill/passive/status inventory — all 13 rows

These entries are also from data/skill_riders.json. The census needs to determine whether each one is visible, event-linked, source-owned, and how it expires; it must not promote a display label into a typed Engine status.

| Effect / passive | Maintained fields |
|---|---|
| Bleed | {"tickMaxHpFractionPerStack":0.01,"maxStacks":3,"durationOwnerTurns":2} |
| Burn | {"tickMaxHpFraction":0.01,"outgoingDamageMultiplier":0.9,"durationStatus":"incomplete"} |
| Cleric passive | {"healFractionMaxHp":0.015,"poisonedHealingMultiplier":0.5,"mirrorDisabled":true} |
| Frostfire | {"tickFormulaStatus":"missing_required_input_fields"} |
| Kaelan heal retaliation | {"damageOwnerMaxHpRateRequired":true,"turnBonusApplied":true} |
| Keraunion thunder chain | {"estimatedChance":0.3,"damageMultiplier":10,"triggerStatus":"estimate_only_do_not_sample"} |
| Mana Shield | {"durationOwnerTurns":5,"triggerRatesObserved":[0.02,0.06,0.1],"triggerProfileRequired":true} |
| Miracle Thread | {"reviveHpFraction":0.2,"oncePerMatch":true,"clearShield":true} |
| Mirror Aegis counter | {"formula":"10 * balancedDamageBase * outgoingMultiplier * targetDamageTakenMultiplier * 0.5","formulaStatus":"formula_observed","triggerStatus":"unknown"} |
| Oathshield | {"shieldFractionRecipientMaxHp":[0.1,0.15],"durationOwnerTurns":2,"cooldownOwnerTurns":3,"triggerRequiresStun":true} |
| Palladion reflection | {"damageFractionOfShieldAbsorbed":0.5,"formulaStatus":"known","triggerStatus":"unknown"} |
| Poison | {"tickMaxHpFraction":0.01,"durationOwnerTurns":3,"healingMultiplier":0.5} |
| Varkhoryn crit curse | {"critRateMultiplier":0.7,"durationOwnerTurns":1,"triggerStatus":"unknown"} |

## 7. Rule-by-rule assessment and current certification boundary

The inventories in §§4–6 now have an explicit rule disposition. **None of the 43 skill rows, 20 rider rows or 13 passive/status rows is fully certified as a live-game rule by this census.** This does not mean the maintained Engine has no useful behavior or that no bounded contract is tested. It means the source inventories and synthetic tests do not provide the same-match, scope-specific evidence needed to claim complete rule discovery.

### All 43 named skills — rule assessment

The 43 entries in §4 are all HISTORICAL_COHORT_ONLY for cost: their listed costs were consistent in capture parts 18–20. Each also has a maintained skill_book.json record, but the skill book's cost, mult, retal, fam, kind, ult, rate, extra and kits fields are reference/source inputs, not proof that a given current actor owns or can use that skill, nor proof that the live server resolves it with the Engine's formula.

| Skill family / members | What is currently known | What is not certified for any listed member |
|---|---|---|
| Damage / attack: Aegis Intervention, Arcane Sacrifice, Astral Cataclysm, Back Stab, Black Sky Volley, Blood Pact, Brand of Guilt, Confession Breaker, Deadeye Release, Death Mark, Divine Barrier, Eclipse Sever, Elemental Dominion, Final Sentence, Final Wish, Fireball, Heaven Mercy, Ironclad Strike, Judgment Bash, Judgment Seal, Killer Instinct, Mana Collapse, Meteor Sigil, Mirror Aegis, Piercing Starshot, Poison Bloom, Power Slash, Purifying Flame, Radiant Guard, Ragnarok Cleave, Rampage Howl, Runebound Slash, Sanctified Verdict, Skullsplitter, Slash, Spellbreaker Cut, Taunt, Venom Rend, Warrior Aura | Name-keyed skill-book data exists; historical costs are recorded for the 43 rows in §4. Some formula/rider inputs are transcribed in §5 and separate formula crosswalks | Exact current actor inventory/skill ID join for each character; all same-response descriptor fields; per-mode target domain; readiness/cooldown/charges; same-action token/resource/HP cost and debit order; live formula parity, rounding and stage order; event-linked rider trigger, mutation, owner and expiry; rejected-action controls |
| Heal | Historical cost row and kind: heal / maintained healing helpers exist; R442 envelope has a tested explicit-source token gate | Exact current actor descriptor/inventory across classes, legal self/ally target set, actual amount/rate basis, poison/passive interactions, cost/debit ordering and server acceptance |
| Revive | Historical cost row and kind: revive / maintained Revive recipient contracts exist; R442 envelope has a tested explicit-source token gate | Actual same-match revive event, recipient eligibility, HP/shield result, charges/once-only conditions, ordering with death/turn and server acceptance |
| Sanctified Breach | Historical cost row and kind: support; R443 envelope has a tested explicit-source token gate | Complete supported class/mode inventory, target and status semantics, actual state transition, token/resource debit and server acceptance |

The generic attack list above includes the named attack skills from §4, including Slash at zero historical cost. A zero historical cost is not itself proof of free action in every version, mode or actor state. Likewise, skill-book kit membership is reference data; only the authenticated controlled actor's exact current-response inventory can authorize candidate enumeration. The full per-skill cards remain open until each member's own descriptor, target, readiness, cost, resolution and state transition have been reviewed.

### All 20 skill riders — formula inventory is not trigger discovery

Every row in §5 is HISTORICAL_SOURCE_TRANSCRIPTION_ONLY for the listed formula fields; none is a complete live-rule discovery. The data file is an independent v4 transcription of captured v2.5–v2.9.21 rider fields; it is not a current server event trace. A separate synthetic test can establish a tested Engine contract, but it does not upgrade the live trigger/owner/expiry disposition. In particular:

- Astral Cataclysm, Back Stab, Black Sky Volley, Brand of Guilt, Deadeye Release, Death Mark, Eclipse Sever, Final Sentence, Final Wish, Fireball, Killer Instinct, Mana Collapse, Piercing Starshot, Poison Bloom, Purifying Flame, Ragnarok Cleave, Runebound Slash, Skullsplitter and Venom Rend each have listed formula/rider fields, but the exact live trigger, eligibility, owner/target, effect order and expiry still require their own evidence-to-rule cards.
- Spellbreaker Cut explicitly has triggerStatus: unknown_trigger_eligibility; do not sample its buff-removal bonus as an unconditional rider.
- No skill's rider is promoted merely because a matching helper or synthetic test exists. Tests must cover the intended trigger and the non-trigger case, including relevant interaction order.

### All 13 non-skill/passive/status rows — explicit dispositions

| Effect / passive | Existing rule evidence | Current disposition and missing proof |
|---|---|---|
| Bleed | Transcribed 1% max-HP tick per stack, max three stacks, two owner turns | ENGINE_ASSUMPTION_ONLY until application event, source owner/recipient, stack refresh, exact tick/expiry order and death/revive behavior are joined |
| Burn | Transcribed 1% max-HP tick and 0.9 outgoing multiplier | UNKNOWN_FAIL_CLOSED for duration; source marks duration incomplete. Application, owner, stack/refresh and expiry also need proof |
| Cleric passive | Transcribed 1.5% max-HP heal, poisoned-heal multiplier 0.5 and Mirror Aegis disable flag | ENGINE_ASSUMPTION_ONLY; eligibility/trigger, timing, stacking, actor scope and interacting status order unproven |
| Frostfire | Required formula input fields are missing | UNKNOWN_FAIL_CLOSED; do not substitute a guessed tick formula |
| Kaelan heal retaliation | Data marks owner max-HP rate as required and a turn bonus applied | UNKNOWN_FAIL_CLOSED for the numeric damage rule; exact owner, heal trigger, timing and turn accounting need evidence |
| Keraunion thunder chain | 0.3 chance is explicitly an estimate; multiplier 10 is transcribed | INFERRED_NOT_SUPPORTED; the data says estimate_only_do_not_sample, so do not sample it as a probability |
| Mana Shield | Five owner-turn duration field; trigger rates 0.02/0.06/0.1 are listed with a required profile | ENGINE_ASSUMPTION_ONLY; trigger profile, rate selection, activation event, source, refresh and expiration need proof |
| Miracle Thread | 20% max-HP revive, once-per-match and shield-clear fields are transcribed | ENGINE_ASSUMPTION_ONLY; revive eligibility, once-only enforcement, order and resulting shield/HP need an event-linked trace |
| Mirror Aegis counter | Formula string is marked formula-observed | Formula is OBSERVED_BOUNDED; trigger remains UNKNOWN_FAIL_CLOSED. Counter event, actor/target binding and interaction order must be evidenced separately |
| Oathshield | 10%/15% recipient max-HP shield values, two owner turns, three-turn cooldown, stun requirement | ENGINE_ASSUMPTION_ONLY; actual stun-trigger event, variant selection, shield source/recipient and cooldown clock need proof |
| Palladion reflection | 50% of absorbed shield damage; formula marked known | Formula is OBSERVED_BOUNDED; trigger remains UNKNOWN_FAIL_CLOSED. Source-owned shield amount, reflected target and ordering need proof |
| Poison | 1% max-HP tick, three owner turns, healing multiplier 0.5 | ENGINE_ASSUMPTION_ONLY; application/stack/refresh, owner/recipient, tick clock and clear/death behavior need proof |
| Varkhoryn crit curse | 0.7 crit-rate multiplier and one owner turn | UNKNOWN_FAIL_CLOSED for trigger; source marks trigger unknown. Application, owner/recipient, exact crit basis and expiry need proof |

The labels above are intentionally conservative: transcribed numeric fields are not silently promoted to supported mechanics. HISTORICAL_SOURCE_TRANSCRIPTION_ONLY identifies the recorded source transcription, not a verified current-game trigger or transition. The separate crosswalks may establish a bounded formula or structural field mapping, but that does not fill the missing trigger, owner, timing, interaction or server-authority fields.

### Cross-surface rule audit

| Rule surface | Current evidence / maintained path | Certification result |
|---|---|---|
| Match-start token balance/max | Owner-reported 40/40; versioned R557.3 generator and seed manifest | OBSERVED_BOUNDED for the reported match-start rule; R557.3 is an Engine baseline representation, not an independently retained per-combatant capture |
| Token cap arithmetic | R526 and R557.3 synthetic transition fixtures | SYNTHETIC_CONTRACT_ONLY; not proof of live gain/refund/proc application |
| Token field type/presence | R244/R246 same-response diagnostics; R442/R443/R445 source-number action gate; R250 regressions | IMPLEMENTATION_CONTRACT_ONLY: the tested Engine gate requires numeric source tokens and a positive numeric max. This is not a discovered token debit/refund/cap lifecycle rule |
| Advanced resource | Separate descriptor/catalog and R445 transition | ENGINE_ASSUMPTION_ONLY for per-skill gain/consume/full-bar lifecycle pending joined action transitions |
| Skill costs | 43 rows from parts 18–20; current response may expose descriptor cost | HISTORICAL_COHORT_ONLY unless same-action evidence validates the specific actor/descriptor/event |
| Skill inventory and identity | R244 same-response me.skills; R245 exact descriptor resolution; skill-book reference kits | OBSERVED_BOUNDED for the exact current response; no universal class-kit or historical-ID join |
| Target legality | R423 bounded mapper and R445 descriptor consumption; synthetic R250/R423 tests | SYNTHETIC_CONTRACT_ONLY for tested mapping; no broad server target-acceptance claim |
| Damage / crit / armor / shield | Engine calculators and formula crosswalks for bounded path subsets | Per-path mixed status; no whole-skill server parity. Keep aggregate shield distinct from source-owned layers |
| Rider / passive effects | skill_riders.json and current Engine rules | Formula transcription or Engine assumption; trigger/owner/recipient/expiry individually unresolved as above |
| Turn, actor and cursor | R244/R245/R246 current-response checks; historical perspective crosswalk | OBSERVED_BOUNDED for same-response binding; historical chronology/cursor equivalence and all owner-turn rules remain unresolved |
| Submission and server acceptance | GET-only approved evidence; transport remains production-locked | UNKNOWN_FAIL_CLOSED for POST/CSRF/acceptance and unproven permissions |

This table is a review result, not a new support whitelist. It explicitly limits the meaning of existing contracts and identifies where the next work must create evidence rather than add more formula-path inventories.

## 8. Basic state and lifecycle crosswalk

| Surface | Existing evidence / implementation | Required same-match evidence still missing |
|---|---|---|
| HP / max HP / alive | R244 roster projection; historical raw roster paths have aggregate presence/value buckets | Same-row, event-aligned before/after state for every relevant transition and side |
| Shield | R244 aggregate shield display; Engine has source-owned shield layers | Source/applier identity, independent layer amounts, expiry, absorption and refresh sequence |
| Effects / statuses | R244 preserves page effects[] shape; R246 keeps event observations; Engine uses typed status clocks | Application, owner, recipient, exact duration unit, action/turn expiry, stack/refresh, clear/death/revive behavior |
| Tokens | R244/R246 exact presence and value-state diagnostics; owner reports 40/40 start/cap | Same-match skill debit, gain/refund/free proc, cap behavior, turn/death persistence |
| Advanced resource | R244/R246 preserve current/name/max fields when present; R445 has a distinct resource transition | Per-skill gain/consume/full-resource relationship and owner-turn reset or persistence |
| Skill inventory | R244 binds same-response me.skills to the authenticated living current turn owner | Per-match inventory changes, cooldown/charges and any hidden/persistent restrictions |
| Skill cost | Historical 43-row aggregate cost reference; same-response current descriptors | Action event matched to exact actor inventory, target, debit and after-state for each observed skill |
| Target kind | R423 has a bounded target-domain mapper; R445 consumes descriptor target metadata | Current legal target set per skill plus negative invalid-target cases in an actual response |
| Turn / actor / side | R244 current me/turn/roster identity; R246 snapshots retain cursor/turn/side | Exact same-match actor order, side transition, cursor semantics and source version |
| Revives | Existing R423/R445 conditional target contracts and synthetic audits | Actual revive action, target before/after life/HP and once-per-match/cooldown conditions |
| Redirects / counters | Historical and synthetic formula/rider observations | Same event actor, original and redirected target, source effect and ordering |
| Mode scope | R244 labels exact complete roster shapes (solo/team); R423 has mode-dependent target partitions | Source-backed mode for the surveyed match and explicit negative coverage outside that mode |

### Historical evidence limits

- docs/PLAN07_RAW_ROSTER_MEMBER_CROSSWALK.md reports 42,296 raw snapshot rows on each side, with 53,305 ally and 53,263 enemy nested occurrences; token values are only aggregate zero/positive buckets and the historical tokens_max path is not observed. Aggregate occurrence counts do not join an individual to a turn or action.
- docs/PLAN07_FORMULA_COST_RESOURCE_COOLDOWN_SUPPORT.md keeps formula/cost/resource/cooldown path marginals separate. It does not establish a joined same-event action tuple.
- docs/PLAN07_EFFECT_STATE_CROSSWALK.md explicitly keeps display effects, event application/refresh observations, and Engine effect/source ledgers distinct; applier/owner/recipient identity, duration/expiry, stack/refresh and source version are not established by display marginals.
- docs/PLAN07_TURN_ACTOR_ROSTER_CROSSWALK.md reports 492,520 historical turn rows with unknown perspective. Same-row key/side/slot consistency does not identify the authenticated account or authorize shared-team actions. Historical timestamps and cursor semantics remain unresolved.

## 9. Implementation and release boundaries

1. Keep R557 v1/v2 deterministic and reproducible. Do not rewrite old manifests or identities to hide the prior 35–100/max-100 synthetic prior.
2. R557.3 represents only the owner-reported match-start 40/40 rule. Preserve the v1/v2 random-draw order and pin the pre-v3 seed-5571001 field tuple. Exact head 5b0393d234e69962fae09031ebcf00dc1f1744b0 passed maintained source refresh/verification, R557 provenance/cost tests, all smoke groups and release-fail-closed in Engine #48560456372 and shadow artifact #48560456442. Keep it a separate version; no training/root execution or #508 identity switch follows automatically from these checks.
3. Do not update the Stage D lock, root manifest identity or protocol digest until the independent #488 reviewer approves the exact new identity and protocol using the actual issue-comment evidence contract.
4. Do not run the six-cell training pipeline, model selection, calibration, final-test, qualification or production activation from this census.
5. A future same-response capture can update the per-field disposition, but must retain the exact source, response context, absent/null/zero state and actor/event join while redacting participant identifiers.

## 10. Current disposition

- **Match-start tokens:** owner-reported 40/40; separate R557.3 baseline validated at exact head, but the evidence remains bounded to match start.
- **Skill costs:** all 43 named rows are consistent in historical capture parts 18–20 only; per-skill same-action descriptor/cost/debit/after-state rules are not certified.
- **Riders:** all 20 formula/rider rows inventoried; none is a complete live rule until trigger, eligibility, owner/recipient, ordering and expiry are individually evidenced.
- **Non-skill effects:** all 13 rows have explicit conservative dispositions; Burn duration and Frostfire inputs are incomplete, Keraunion is estimate-only, and several triggers remain unknown.
- **Token gains/refunds/free procs/cap event:** unresolved.
- **Turn/death/revive token persistence:** unresolved.
- **Browser/server action legality and acceptance:** unresolved except for the narrowly modeled, fail-closed same-response contracts already documented elsewhere.
- **Stage D Gate 0:** independent approval and frozen lock remain absent; no training run is authorized.
