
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
| R557 v1/v2 synthetic roots | training/pipeline/engine_simulator_root_source.js | Existing generator samples 35–100 and sets max 100; this conflicts with the owner-reported match-start prior |
| R557 v3 | Integrated on protected main as `0e0be18d1950f753bbb8f9babc7d155ccc0b9d6a`; source head previously reviewed in [PR #525](https://github.com/AEG-1/veyra-model/pull/525) | Separate fixed 40/40 version; preserves v1/v2 RNG order and pins the pre-v3 seed-5571001 tuple. Exact-head Engine #48560456372 and shadow artifact #48560456442 passed source/build verification, provenance/cost tests, smoke groups and release-fail-closed. Integration does not approve Stage D use or imply token-lifecycle parity |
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
| R557.3 (integrated) | Separate match-start fixed 40/40 generator version, now on protected main | Does not validate the later skill debit/gain/refund/free-proc/turn/death lifecycle |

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


### Connected patterns from same-event and same-object evidence

This section reconciles accepted, already-produced evidence records. It is not a new Parquet scan. Unlike field-presence marginals, the R182/R187/R188/R190 studies below require exact same-match, same-owner, same-skill, same-turn and same-timestamp pairing; the effect and counter/splash studies are same-object or same-parent structural analyses. These evidence types are kept separate.

#### Advanced resource is a separate ledger from skill tokens

The most useful verified relationship is the bounded non-ultimate advanced-resource readiness cohort in [R182](../../../data/nonultimate_advanced_resource_readiness_rules_research182.json). It covers 31 of 35 non-ultimate catalog skills in 5v5, across 260 matches and 2,084 exact action/resource pairs. Its pair contract is narrow: a same-owner/same-skill/same-turn/same-timestamp `advanced_resource` row immediately precedes the successful action row; the resource tuple is `before=0`, `consumed_before_gain=0`, `after=25`, `max=100`; and the action is an attack. The identity must be one of the eight explicitly listed advanced-resource names. This is evidence for those skill/resource/mode pairs only, not a universal class-to-resource mapping or a general free-resource rule.

| Skill | Explicit advanced-resource names in R182 | Exact pairs / matches |
|---|---|---:|
| Aegis Intervention | Oath | 30 / 28 |
| Arcane Sacrifice | Arcane Charge | 1 / 1 |
| Back Stab | Focus, Speed Energy | 37 / 37 |
| Black Sky Volley | Focus | 88 / 79 |
| Blessed Recovery | Grace | 18 / 17 |
| Blood Pact | Oath | 1 / 1 |
| Brand of Guilt | Zeal | 33 / 31 |
| Confession Breaker | Zeal | 1 / 1 |
| Deadeye Release | Focus | 51 / 29 |
| Death Mark | Speed Energy | 138 / 115 |
| Divine Barrier | Grace | 46 / 44 |
| Elemental Dominion | Arcane Charge | 71 / 61 |
| Fireball | Arcane Charge, Runic Energy | 20 / 20 |
| Ironclad Strike | Oath, Rage | 10 / 10 |
| Judgment Seal | Grace, Zeal | 29 / 27 |
| Killer Instinct | Focus, Speed Energy | 20 / 18 |
| Mana Collapse | Arcane Charge | 92 / 78 |
| Meteor Sigil | Arcane Charge | 39 / 34 |
| Mirror Aegis | Runic Energy | 38 / 37 |
| Poison Bloom | Focus | 16 / 16 |
| Power Slash | Arcane Charge, Focus, Grace, Oath, Rage, Runic Energy, Speed Energy, Zeal | 444 / 150 |
| Purifying Flame | Zeal | 9 / 9 |
| Radiant Guard | Oath | 9 / 9 |
| Rampage Howl | Rage | 54 / 45 |
| Runebound Slash | Runic Energy | 14 / 14 |
| Skullsplitter | Rage | 129 / 86 |
| Slash | Arcane Charge, Focus, Grace, Oath, Rage, Runic Energy, Speed Energy, Zeal | 560 / 225 |
| Spellbreaker Cut | Runic Energy | 10 / 10 |
| Taunt | Oath, Rage | 65 / 57 |
| Venom Rend | Speed Energy | 2 / 2 |
| Warrior Aura | Oath, Rage | 9 / 9 |

The low-count entries matter: Arcane Sacrifice, Blood Pact and Confession Breaker each have one pair in one match; Venom Rend has two pairs in two matches. Those are observed bounded pairings, not broad evidence that every class, mode, resource value or actor inventory supports them. Pair counts are observations, not independent match denominators; use the match count shown separately.

Three additional studies close important exceptions without broadening R182:

| Study | Event-linked finding | Safe rule boundary |
|---|---|---|
| [R187 Sanctified Breach](../../../data/nonultimate_advanced_resource_readiness_rules_research187.json) | Three support-action→resource-grant pairs in three unique 5v5 matches. The exact action is a five-recipient `party_armor_penetration` follow-up (buff rate 0.1, one full turn, five targets, three skill tokens); Grace/Zeal resource grants follow the support action. | Sanctified Breach only, explicit Grace/Zeal, exact 5v5/five-recipient contract. Do not generalize this post-action grant to other support actions. |
| [R188 Judgment Bash](../../../data/nonultimate_advanced_resource_readiness_rules_research188.json) | 75 same-owner Oath/resource-before-action pairs in 74 solo matches from parts 1–13; tuple `before=0, consumed_before_gain=0, after=25, max=100`. | Explicit solo mode and exactly one combatant on each side only. No team permission follows. |
| [R190 Judgment Bash](../../../data/nonultimate_advanced_resource_readiness_rules_research190.json) | 122 same-owner Oath/resource-before-action pairs in 44 team 5v5 matches. Pre-action Oath values were 25 (17), 50 (71), 75 (19), and 100 (15), max 100; no zero-meter 5v5 pair was observed. | Explicit team/5v5 and exactly five combatants per side; only the four observed values and max 100. No zero-meter 5v5 or other mode permission is inferred. |
| [R189 Heal/Revive](../../../data/nonultimate_no_advanced_resource_readiness_rules_research189.json) | All 20 capture parts were searched: 79,944 Heal actions in 5,472 matches and 869 Revive actions in 417 matches, with zero skill-attributed advanced-resource rows, zero action formula resource fields and zero exact adjacent resource/action pairs in either direction. | Canonical Heal/Revive use `resourceTransition: null` and do not require advanced-resource identity. Heal still needs its complete pre-Poison multiplier; Revive still needs a defeated same-side target and complete recipient/shield state. Their token costs remain independently checked (5 and 10 respectively). |

Taken together, these studies account for the advanced-resource readiness dimension of all 35 non-ultimate skills in the R182 catalog: 31 have exact R182 5v5 skill/resource pairs; Sanctified Breach has the separate R187 support-action→grant rule; Judgment Bash has distinct R188 solo and R190 team/5v5 Oath rules; Heal and Revive have the R189 no-advanced-resource contract. This is a **bounded resource-readiness disposition**, not a complete legal-action or current-viewer whitelist. Cooldown, charges, status, target, inventory and server-acceptance gates remain separate.

R188's 75-pair count is its parts 1–13 study; R190's all-20-part audit separately reports 96 strict zero-meter solo pairs while reporting 122 team pairs. These counts have different scope and must not be added. The 5v5 Judgment Bash rule is specifically **not** a zero-resource exception. The 5v5 and solo contracts are deliberately distinct.

**Token/advanced-resource separation control:** the owner-reported match-start token rule is 40/40 and R557.3 encodes only that starting balance/maximum. The R182/R187/R188/R190 `before/after/max` tuples above describe the *advanced-resource* meter, with its separate string identity and 100 maximum. They are not token balances, token grants, or token caps. The 43-skill cost cohort (parts 18–20), the 12 generic formula-path marginals, and the advanced-resource pair cohorts are separate evidence sets; equal names, row counts, or numeric values do not join them to the same action. The generic synthetic `+25` token-transition fixtures are not proof of a live free-token proc. Token debit, refund, free-token trigger, cap application after action, and turn/death persistence remain unresolved.

#### Rare effect/proc signals and what the patterns actually show

The 17-field effect/proc/duration crosswalk contains several high-value investigation signals. They are not all rules:

| Historical signal | Pinned log-family observation | What can be said now |
|---|---:|---|
| `free_token_proc` | 1,020,953 rows; every present value is boolean false | The serializer emitted false on these rows. This is not a demonstrated absence of free-token mechanics, a trigger study, or a same-action token ledger join. |
| `free_token_chance` | 1,020,953 rows; every present value is numeric zero | A separate numeric path, not the boolean proc outcome and not a probability estimate. Do not equate it with `free_token_proc`. |
| `poisoner_instinct_chance` | 279,085 rows; 208,914 nonzero and 70,171 zero | A named rare-proc candidate with no mapped current rule, trigger, skill, owner or sampling unit. Do not invent a chance formula. |
| `power23_proc_bonus` | 279,085 rows; 248,891 nonzero and 30,194 zero | No canonical implementation/evidence mapping in the reviewed crosswalk. |
| `power23_hunter_proc_bonus` | 279,085 rows; 179,890 nonzero and 99,195 zero | No canonical implementation/evidence mapping in the reviewed crosswalk. |
| `poison_healing_reduction_active` | 79,944 rows; 25,857 nonzero and 54,087 zero | Consistent with a Poison/healing interaction candidate, but the numeric flag has not been joined to a particular Heal actor/recipient or the modeled 0.5 multiplier. |
| `target_poisoned_before_exchange` | 932,573 rows; 255,320 nonzero and 677,253 zero | A Poison-before-exchange candidate; not joined to the same event's skill, target identity, or outcome. |
| `shield_duration_full_turns` / `ready_owner_turn` | 869 / 21,870 rows | Rare clock candidates; neither field identifies the effect, owner, recipient, start phase or expiry clock. |
| `raw_tick_damage` / `tick_damage_preview` / `tick_max_hp_rate` | 525,422 / 279,085 / 279,085 rows | Tick-stage candidates, not a demonstrated same-effect tuple or a validated mapping to Poison, Bleed, Burn or Frostfire. |

#### Pinned same-row proc/status/tick join (2026-12-10)

The same-event mechanics analyzer was run on the accepted standalone `logs` Parquet family, using the existing pinned artifact rather than a new capture or reconversion. Its definition of “same event” is deliberately narrow: the selected fields co-occur on one `logs.d` row.

**Reproducibility and provenance**

- Full-corpus analysis workflow: [run #48581692615, attempt 2](https://github.com/AEG-1/veyra-model/actions/runs/48581692615) (all analysis and sanitized-test jobs passed).
- Aggregate-only receipt: [artifact 16425276331 — `veyra-pinned-event-linked-mechanics`](https://github.com/AEG-1/veyra-model/actions/runs/48581692615/artifacts/16425276331), retained through 2027-01-09.
- Pinned source artifact run: `47816824681`; source archive SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`; manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`.
- Logs Parquet: 7,016,751 rows; 559,525,865 bytes; SHA-256 `a994910a2c5cfeabcabda7e4c6ba29025672a1786dea3693e8c7fa513869a90d`.
- Analyzer code SHA-256: `80b62957c3bcf1ee56a4cb409e45841604105d5876a956556a607d005c0610de`.

The report emits only aggregate counts and fixed JSON type/presence categories. For every row contributing to a signal, the standalone row context had `data.logId` as a positive number, `data.id` as a nonempty string, `data.turnNo` as a positive number and `data.matchId` as a nonempty string. Those categories show that cursor/turn-shaped fields are present on the signal rows; they do not certify uniqueness, ordering, complete history or an owner-turn clock. No values or identifiers are emitted.

**Same-row context for the selected fields**

| Signal path | Rows with field | Top-level/details kind | Actor → target side | Skill object shape | Distinct matches | Distinct match-scoped actor / target keys |
|---|---:|---|---|---|---:|---:|
| `poisoner_instinct_chance` | 279,085 | passive / passive | undetermined | absent | 22,356 | 34,562 / 37,458 |
| `power23_proc_bonus` | 279,085 | passive / passive | undetermined | absent | 22,356 | 34,562 / 37,458 |
| `power23_hunter_proc_bonus` | 279,085 | passive / passive | undetermined | absent | 22,356 | 34,562 / 37,458 |
| `tick_damage_preview` | 279,085 | passive / passive | undetermined | absent | 22,356 | 34,562 / 37,458 |
| `tick_max_hp_rate` | 279,085 | passive / passive | undetermined | absent | 22,356 | 34,562 / 37,458 |
| `free_token_proc` / `free_token_chance` | 1,020,953 each | 932,573 attack; 79,944 heal; 7,567 other-kind; 869 revive | opposing 932,076; same-side 497; undetermined 88,380 | nonempty object | 15,077 | 32,819 / 31,925 |
| `poison_healing_reduction_active` | 79,944 | heal / heal | undetermined | nonempty object | 5,472 | 6,182 / 7,143 |
| `target_poisoned_before_exchange` | 932,573 | attack / attack | opposing 932,076; same-side 497 | nonempty object | 12,025 | 29,457 / 28,614 |
| `raw_tick_damage` | 525,422 | status / status | undetermined | absent | 24,658 | 44,083 / 0 |
| `turns_left` | 857,955 | status / status | undetermined | absent | 27,089 | 54,216 / 0 |
| `duration_full_turns` | 605,013 | 575,576 passive; 29,437 other-kind | undetermined | 597,446 absent; 7,567 nonempty | 26,442 | 49,233 / 51,897 |
| `duration_turns` | 18,141 | passive / passive | undetermined | absent | 7,998 | 9,107 / 9,107 |
| `ready_owner_turn` | 21,870 | other-kind / other-kind | undetermined | absent | 6,370 | 7,598 / 7,972 |
| `shield_duration_full_turns` | 869 | revive / revive | undetermined | nonempty object | 417 | 539 / 554 |

The two key count columns are distinct cardinalities across the corpus, with keys counted within their match, not row counts or authenticated participant identities. The actor/target relation is classified only where the row carries recognized `ally`/`enemy` side strings; “undetermined” must not be read as same-side or opposing-side evidence.

**What the same-row pairs establish**

- `poisoner_instinct_chance` and `power23_proc_bonus` co-occur on all 279,085 passive rows: both numeric-positive on 178,720, Poisoner positive / Power 23 zero on 30,194, and Poisoner zero / Power 23 positive on 70,171. `power23_hunter_proc_bonus` is also present on all 279,085; regular/hunter are both positive on 179,890, regular positive/hunter zero on 69,001, and both zero on 30,194. These three source paths therefore share a passive-row context, but no skill object or recognized actor/target side was present. This is not a skill trigger, probability sample, or rule formula.
- `tick_damage_preview` and `tick_max_hp_rate` co-occur on the same 279,085 passive rows and both have numeric-positive shape in every such row. Those rows are not the `status` rows carrying `raw_tick_damage`: no same-row pair between `raw_tick_damage` and either preview/rate field was observed in this scan. Do not combine those paths into a single tick calculation or infer that the passive-row fields describe the status-row damage.
- `free_token_proc` and `free_token_chance` co-occur on 1,020,953 rows; every pair is boolean-false × number-zero. The boolean and numeric fields remain distinct. These rows include attacks, heals, other-kind and revive events, so the result does not identify a token grant trigger, nor does it prove that free-token mechanics do not exist elsewhere.
- `target_poisoned_before_exchange` is on 932,573 attack rows, with numeric-positive shape on 255,320 and zero on 677,253. Those rows have recognized opposing-side context on 932,076 and same-side context on 497. This is the clearest event/actor/target-side join in this selected set, but it still does not identify the skill name, Poison application source or the before/after damage outcome.
- `poison_healing_reduction_active` appears on 79,944 `heal`-kind log rows; 25,857 are numeric-positive and 54,087 zero. The analyzer reports only the `kind=heal` event classification and a nonempty skill-object shape; it does not emit or join the exact skill name, so these rows are not proven to be the canonical Heal skill or the same actions counted by the separate R189 Heal/Revive inventory. Match-scoped actor/target keys occur, but side relation is undetermined. This links the flag to a heal-kind event shape; it does not validate the Engine's 0.5 multiplier or identify a same-recipient Poison application/expiry sequence.
- `raw_tick_damage` and `turns_left` appear on `status` rows, with no target-key cardinality on those rows. `ready_owner_turn` is on other-kind rows, while `shield_duration_full_turns` is on revive rows. These source paths do not provide the recipient/applier/owner relationship needed to establish effect ownership or a clock.

**Evidence disposition**

The join advances these fields from isolated marginals to same-row structural context. It does not join multiple log rows into an event sequence, authenticate the viewer or turn owner, establish that stored row order is chronology, or link a page `effects[]` display object to an Engine-owned status ledger. All event kinds are fixed allowlist buckets; unknown strings collapse to `other_kind`. The receipt explicitly emits no raw values, match/actor/target keys, skill names/IDs, timestamps or log IDs, and marks chronology, trigger causality/probability and server legality as not inferred.

Consequently the immediate open evidence remains:
1. a matched same-match sequence binding a passive/proc row to a specific skill/action, actor and target, if those fields are available in another source family;
2. a Poison application → same-recipient Heal/tick sequence with source/applier, before/after values and recipient owner-turn context;
3. a same-match token before/action/after ledger to distinguish debit, refund, grant, cap and turn/death persistence;
4. an effect application/death/recipient-next-action trace for applier-owned clocks, especially Judgment Seal.

Until those joins exist, keep the passive proc values, status-row tick values and display effect fields observational; do not promote them into Engine rules or legal-action providers.

#### Embedded raw-event ↔ standalone log field joins (2026-12-10)

A second, signal-specific join now connects the embedded `raw.state.new_logs[]` event records to standalone `logs.d` rows by a **typed, same-match candidate key**:

```
raw.d.matchId + raw.d.state.new_logs[].id
    ==
logs.d.matchId + logs.d.logId
```

The join uses `logs.d.logId`, not `logs.d.id`. The separate cursor/log linkage audit found that `logs.d.id` differs from `logs.d.logId` across the 7,016,751 standalone rows in this source family; do not substitute those fields.

**Reproducibility and denominators**

- Protected-main no-conversion analysis: [workflow #48635370759, attempt 1](https://github.com/AEG-1/veyra-model/actions/runs/48635370759), completed successfully. Both the sanitized analysis/test job and the full pinned-Parquet analysis job passed, including the raw-linked analyzer tests.
- Aggregate-only receipt: [artifact 16452890248 — `veyra-pinned-raw-linked-mechanics`](https://github.com/AEG-1/veyra-model/actions/runs/48635370759/artifacts/16452890248), retained through 2027-01-09.
- The same existing pinned source run `47816824681` was reused: 42,296 raw snapshots, 455,233 embedded `new_logs[]` occurrences and 7,016,751 standalone logs.
- Source archive SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`; manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`; raw Parquet SHA-256 `766137234de96b43ec684702299c6f8cd14c57b52bbe1e67f87d565b9a5d7d1c`; logs Parquet SHA-256 `a994910a2c5cfeabcabda7e4c6ba29025672a1786dea3693e8c7fa513869a90d`; analyzer code SHA-256 `ca4af52377832efe97782b1002b895ed6b86136dc294c3f46c58eb28e897df01`.

| Candidate-link outcome | Distinct candidate pairs | Embedded event occurrences |
|---|---:|---:|
| Exactly one standalone `logs.d.logId` row | 442,178 | 442,178 |
| No standalone row | 13,055 | 13,055 |
| Multiple standalone rows | 0 | 0 |
| **Total** | **455,233** | **455,233** |

Thus 442,178 embedded occurrences (97.13%) have exactly one same-match candidate row; 13,055 (2.87%) have no candidate row; none are ambiguous. The analyzer compares signal context only for the unique one-row candidates. A no-row or multi-row candidate remains in the denominator but is excluded from signal comparisons.

**Signal presence on unique candidate links**

Every signal below had zero `embedded_only` and zero `standalone_only` candidates: when a path was present on one side of a unique candidate, it was present on both. `Neither present` means the candidate pair has no path on either side; it is not a negative value.

| Signal path | Both present | Source value shape on those pairs | Embedded/standalone event kind | Actor / target typed-key relation | Skill name / ID / cost relation |
|---|---:|---|---|---|---|
| `poisoner_instinct_chance` | 19,732 | 15,070 positive; 4,662 zero | passive / passive | same / same | unavailable / unavailable / unavailable |
| `power23_proc_bonus` | 19,732 | 17,882 positive; 1,850 zero | passive / passive | same / same | unavailable / unavailable / unavailable |
| `power23_hunter_proc_bonus` | 19,732 | 13,252 positive; 6,480 zero | passive / passive | same / same | unavailable / unavailable / unavailable |
| `free_token_proc` | 96,210 | boolean false on every pair | attack, heal, revive and support→other-kind | actor same on all; target same on 95,720, unavailable on 490 | same / same / same |
| `free_token_chance` | 96,210 | numeric zero on every pair | same candidate population as `free_token_proc` | actor same on all; target same on 95,720, unavailable on 490 | same / same / same |
| `poison_healing_reduction_active` | 2,645 | 1,669 zero; 976 positive | heal / heal | same / same | same / same / same |
| `target_poisoned_before_exchange` | 93,037 | 69,782 zero; 23,255 positive | attack / attack | same / same | same / same / same |
| `raw_tick_damage` | 32,632 | positive on every pair | status / status | actor same; target unavailable | unavailable / unavailable / unavailable |
| `tick_damage_preview` | 19,732 | positive on every pair | passive / passive | same / same | unavailable / unavailable / unavailable |
| `tick_max_hp_rate` | 19,732 | positive on every pair | passive / passive | same / same | unavailable / unavailable / unavailable |
| `duration_full_turns` | 41,525 | positive on every pair | 39,457 passive; 1,578 other-kind; 490 support→other-kind | actor same; target same on 41,035, unavailable on 490 | same on 490; unavailable on 41,035 |
| `duration_turns` | 1,508 | positive on every pair | passive / passive | same / same | unavailable / unavailable / unavailable |
| `turns_left` | 53,099 | 46,817 positive; 6,282 zero | status / status | actor same; target unavailable | unavailable / unavailable / unavailable |
| `ready_owner_turn` | 1,578 | positive on every pair | other-kind / other-kind | same / same | unavailable / unavailable / unavailable |
| `shield_duration_full_turns` | 38 | positive on every pair | revive / revive | same / same | same / same / same |

“Same” means only that the typed serialized key/descriptor values compare equal across the two records in this candidate pair. It is not an authenticated participant or canonical skill identity. “Unavailable” includes parent-missing/absent source shapes and is not a wildcard equality.

**What the new relation context changes—and does not change**

- **Rare proc / Power 23:** the 19,732 linked passive candidates contain actor and target key shapes, and both embedded and standalone keys compare equal. But the skill object/name/ID/cost are absent on every one of those candidates, and side values are missing. This improves event-row context over a standalone marginal, but still does not identify a skill trigger, actor/recipient role, probability denominator or current rule.
- **Free-token fields:** 96,210 unique linked candidates span attack, heal, revive and support→other-kind structures. The proc path is still boolean false and the separate chance path numeric zero on every candidate. Actor keys compare equal across all pairs; target keys compare equal on 95,720 while 490 have no target key. Skill name, ID and cost compare equal on all 96,210. This is a strong typed structural relationship, not evidence of a token grant trigger, debit/refund, cap order or absence of an unobserved free-token mechanic.
- **Poison / Heal:** the Poison-before-exchange field is joined to 93,037 attack candidates with same-valued actor, target and skill-descriptor fields across the two record forms. The healing-reduction flag is joined to 2,645 Heal candidates with same-valued actor, target and skill descriptors (1,669 zero / 976 positive). Neither join supplies a same-recipient Poison-application → Heal → before/after outcome sequence, effect source/owner, or expiry clock. Do not promote these fields into a damage/heal multiplier rule.
- **Tick / duration:** `raw_tick_damage` is joined to 32,632 status candidates where only the actor key is available; target and skill descriptors are absent. The preview and max-HP-rate fields are instead on 19,732 passive candidates with actor/target key equality but no skill object. `turns_left` is on 53,099 status candidates, again with actor key only. These remain distinct signal families, not one tick/effect record or an owner-turn timeline.
- **Rare duration exceptions:** `duration_full_turns` includes 490 support-kind embedded records whose standalone top-level kind is bucketed as `other_kind`; actor and skill descriptors compare equal, while target keys are unavailable. `shield_duration_full_turns` has only 38 revive candidates. These are high-value follow-ups, not enough sample or lifecycle linkage to establish a general clock.

The raw-linked report emits fixed source-state and equality-relation buckets only. It does not output raw values, actor/target keys, skill names/IDs/costs, match IDs, timestamps or log IDs. Repeated standalone context is counted once per linked embedded occurrence; it is not an independent event count. Unknown event-kind strings collapse to `other_kind`.

**Evidence boundary**

This is a typed same-match *candidate* join from the embedded raw record to a standalone log row, not authenticated event identity. It does not establish chronology, cursor order/completeness, action acceptance, viewer perspective, actor ownership, status applier/recipient ownership, trigger causality, chance/probability, damage formula, effect expiry, server legality or permission. Keep the earlier raw snapshot/log candidate-linkage finding and this signal-specific join distinct from the same-row `logs.d` mechanics receipt.

The next evidence needed remains a permitted source sequence that joins a particular application/proc/action to the same actor and recipient, subsequent state/outcome, and an interpretable cursor/turn boundary. For token behavior that means before/action/after token state; for Poison/Heal and ticks it means same-recipient application/source and before/after values; for effect clocks it means application, source death and recipient-next-owner-action observations. Until those data are available, all linked fields remain historical structural observations, not promoted Engine rules or legal-action evidence.

### Token-proc fields versus catalog rule metadata

The two high-volume historical paths `free_token_proc` and `free_token_chance` are not interchangeable and are not a rule definition:

- `free_token_proc` is a boolean serializer outcome; all 1,020,953 observed present values are `false`.
- `free_token_chance` is a distinct numeric path; all 1,020,953 observed present values are zero. That value is not promoted to a probability estimate.
- Neither field is present as a property in the current 43-row `skill_book.json` or 20-row `skill_riders.json` catalogs. Neither historical marginal is joined to a same-action token-before / token-cost / token-after event sequence, actor inventory, or trigger.
- The current `hasTokenGainRule(skillRow, riderRow)` helper reads only explicit catalog metadata. It must not be fed raw historical log fields or R246 diagnostic rows as though they were a skill rule.
- A **future catalog** that explicitly declares `free_token_proc` / `freeTokenProc` is a candidate token-gain rule and must remain unresolved until its trigger, eligible skills, actor/target, applied amount and ordering are implemented; the helper therefore checks these catalog property names alongside `free_token_chance`, refunds and rewards. Property presence is only a review gate, not proof of a proc.

This preserves the separation between a boolean event outcome, a numeric field named “chance”, a canonical skill/rider rule, and the Engine's token transition. The present R445 `tokenTransition.gain: 0` is a bounded current Engine envelope contract for its represented action subset, not a discovered universal live-game no-gain rule. The remaining same-match debit/refund/free-token/cap/turn/death lifecycle remains `UNKNOWN_FAIL_CLOSED` for rule certification.

These original path counts are source-field marginals in a logs family whose perspective, version and match mode are unknown; by themselves they do not establish co-occurrence. A later aggregate-only same-row join over the exact same pinned standalone logs family adds bounded event, actor/target, skill-object and cursor/turn source-shape context below. That join still does not establish trigger causality, recipient ownership, chronology or current legality. In particular, do not join Poison flags to tick amounts merely because their names are related. The current Engine has a supported Poison-healing multiplier and selected Poison/Bleed tick paths; the historical flags still need a corroborated same-recipient before/after sequence, application/source and owner-turn timing before they can establish the same rules. Keraunion's 0.3 remains an explicit estimate-only/do-not-sample field; Burn duration is incomplete; Frostfire application inputs remain missing; Spellbreaker Cut trigger eligibility remains unknown.

#### Same-object and same-parent interaction patterns

The real-data receipts provide two additional bounded relationships:

- The raw roster effect-object scan found 70,776 effect objects (34,953 ally-side; 35,823 enemy-side) and six same-object signatures. Every object in those signatures has nonempty string `key`, `kind`, and `label`; numeric `turns` is either positive or zero; `value` is an empty or nonempty string; and the unmodeled-member bucket is zero. This resolves the historical extra member structurally to `effects[].value`, but the string is **not** the Engine's numeric modifier multiplier. Zero `turns` is observed, not interpreted as expired, inactive or a particular clock. Ally/enemy container side is not applier/recipient ownership.
- The counter/splash receipt found disjoint formula-object signatures: the pair `balanced_damage_base + counter_multiplier` appears in 5,363 standalone logs / 728 nested raw events, while the triplet `splash_damage_base + splash_damage_input + splash_ratio` appears in 3,313 standalone logs / 274 nested raw events. There are zero mixed formula objects. At the parent snapshot level, 258 parents contain a counter event signature and 56 contain a splash signature across 313 distinct parents with either; at least one parent contains both families in separate nested events. This is an actual multi-event parent pattern, **not** proof that the events share an actor, target, match chronology, or trigger.
- The turn chronology receipt has 492,520 source rows and 480,492 adjacent same-match stored-row pairs. Only 145,686 pairs increase `turnNo` by one; 300,826 increase by more than one and 33,980 decrease. `secondsLeft` decreases, stays unchanged, and increases within that same stored-row adjacency. Therefore Parquet iteration order cannot be used as an action chronology or as proof that a displayed `turns` value is a countdown/owner-turn clock.

These findings show where interactions are visible and where they are not. Same-object co-occurrence is stronger than independent marginals; same-parent multi-event presence is weaker than same-event linkage; cross-family similarity is not a join. Keep those three evidence levels distinct.

#### Candidate coverage is still not a global legal-action rule

The independently reconstructed R509 class × skill × mode matrix covers 174 rows: **0 complete, 6 conditional, 90 synthetic-assumption-only, 78 unresolved**. The conditional rows are bounded resource/target exceptions, not universal permission. R550's structurally complete adapter receipt cannot promote the nested Tier-1 audit to Tier-0 current-viewer legality or server acceptance. Any unsupported member remains visibly quarantined; do not convert the matrix into a class-kit whitelist.

#### Immediate rule-audit priorities

1. For the 31 R182 resource pairs and the R187/R188/R190/R189 exceptions, keep the exact resource name, action type, pair order, match/actor/skill/turn/time, mode, roster shape and observed resource values in the provider contract. Add/retain positive and nearest-negative tests for the wrong resource, wrong mode, wrong roster size, unobserved value and missing state. Do not remove other availability gates.
2. For Poison/rare proc and tick relationships, use a source-linked event sequence only where actor/recipient and event timing can be established; otherwise retain UNKNOWN. No current evidence authorizes a join between generic log proc paths and page effect labels.
3. For counter/splash and roster effect fields, retain the distinct signature and parent/event denominators. Do not merge separate events into one attack or turn.
4. For token lifecycle, a same-match event sequence with explicit before/action/after token values and event identity is still required. R557.3 proves the corrected synthetic start; it does not prove the rest of the ledger.


### Worked lifecycle trace: Judgment Seal and applier death

This is a concrete boundary found while reviewing the Stage D R557.3 5v5 integration test. It is intentionally recorded as an unresolved lifecycle, not converted into a new expiry rule.

**What is established at each layer:**

- **Historical action/resource evidence:** R182 records 29 five-v-five Judgment Seal skill/resource pairs across 27 unique matches. Its pair definition is an attack with the resource before action at 0, no consumed-before-gain flag, resource after action 25, and max 100. This is evidence about that skill's advanced-resource readiness/gain in the stated capture cohort. It does not carry effect application, owner, target, action-after, death or expiry semantics.
- **Catalog:** `skill_book.json` records Judgment Seal as a non-ultimate attack with fixed token cost 3 and base multiplier 4. `skill_riders.json` has no Judgment Seal rider row. Neither file establishes a live one-turn status clock.
- **Maintained Engine:** the attack path applies `damage_taken × 1.32` to a living defender, stored as a generic timed modifier with `source='Judgment Seal'`, `turns=1`, and `applierId=attacker.id`. `advanceApplierAction(units, applierId)` decrements and removes these effects when the matching applier next acts. The recipient's generic owner-turn advancement does not decrement this `effects[]` entry. This is the Engine's current source-action clock, not a discovered live-game rule.
- **Training-root interaction:** the PR-only 5v5 R557.3 integration test produced one action-oracle quarantine when an Inquisitor applying Judgment Seal was defeated before its next action while the target still carried the timed effect. R173's `validateRosterEffectOwnership` rejects a cross-unit timed effect whose applier is dead, with `owner-expiry is unresolved`. This was one synthetic root disposition; it is not evidence that the live game retains or clears the effect on applier death. The PR-only test did not execute the protected Stage D run.

**Exact missing rule:** when a status is applied to another unit and its applier is defeated before the applier's next action, does the status (a) clear immediately, (b) continue until the recipient's next owner-turn/action, (c) continue for a fixed number of global turns, or (d) follow another source-specific expiry rule? Existing R182 pairs, skill-book cost fields, generic effect-object signatures and the Engine's own source-action clock do not distinguish these alternatives.

**Disposition:**
- Judgment Seal's 3-token cost and R182 Grace/Zeal resource pair remain their separately scoped historical evidence.
- The 1.32 damage-taken multiplier and applier-action countdown are `ENGINE_ASSUMPTION_ONLY` outside the exact synthetic Engine contract.
- The applier-death-before-next-applier-action boundary is `UNKNOWN_FAIL_CLOSED`. Keep only the affected action-oracle root quarantined; do not globally suppress Judgment Seal, transfer the effect clock to the recipient, or silently clear the effect on source death.

**Evidence needed to close the boundary:** one permitted same-match event sequence binding the cast/action ID, applier and recipient identities, effect application/state, applier death, the recipient's next owner-turn/action, and the observed effect/damage-taken state at each cursor. A matched no-applier-death control is needed to separate ordinary one-turn expiry from the death boundary. Until that join exists, retain the precise root-level blocker and continue unaffected roots/cells.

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
