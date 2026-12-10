
# Plan 07 — single-match baseline mechanics census

**Status:** evidence inventory in progress; not a live-client mechanics certification, action authorization, or training approval.

**Scope:** one privacy-safe, owner-authorized match survey, beginning with the owner-reported 40/40 match-start token baseline and extending through skill costs, token/resource transitions, basic state, effects, targets, turn/actor state, and edge boundaries. This document separates direct owner observation, retained historical aggregates, maintained model assumptions, and unobserved lifecycle behavior.

## 1. Evidence hierarchy and current token baseline

The owner reported a direct match survey in [#489 comment 7586092012](https://github.com/AEG-1/veyra-model/issues/489#issuecomment-7586092012), posted **2026-12-10 12:31:23 UTC**: every character starts at **40 tokens** and the token balance is capped at **40**. The owner then explicitly corrected the earlier “calls at 40” wording and accepted the 40 initial / 40 cap interpretation in [#489 comment 7586302451](https://github.com/AEG-1/veyra-model/issues/489#issuecomment-7586302451), posted **2026-12-10 12:38:58 UTC**.

This is an attributable owner-reported direct-match observation, and is sufficient to correct the synthetic match-start prior in a separately versioned root generator. It is not a retained raw per-side/per-turn capture: the repository does not currently contain the match ID, source build/version, capture timestamp for that match, turn/cursor sequence, or ten combatants' numeric start rows. The next capture must preserve those relationships without publishing account identifiers or raw response bodies.

| Claim | Evidence source | Current disposition |
|---|---|---|
| Start balance is 40 for each character | Owner-reported match survey, #489 comment 7586092012; accepted/corrected in 7586302451 | **Owner-reported observation**; no retained per-unit receipt yet |
| Maximum is 40 | Same owner-reported survey and correction | **Owner-reported observation**; per-unit tokens_max has not been retained in the sanitized client receipt |
| R557 v1/v2 synthetic roots | training/pipeline/engine_simulator_root_source_r557.js | Existing generator samples 35–100 and sets max 100; this conflicts with the owner-reported match-start prior |
| R557 v3 proposal | Draft [PR #525](https://github.com/AEG-1/veyra-model/pull/525) | Separately versioned fixed 40/40 baseline; historical RNG draw order is restored and the pre-v3 seed-5571001 tuple is pinned (`Saint`, HP 632, shield 36, resource 99, tokens 86, Arcane Charge); maintained build refresh and exact-head tests remain outstanding |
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

## 7. Basic state and lifecycle crosswalk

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

## 8. Implementation and release boundaries

1. Keep R557 v1/v2 deterministic and reproducible. Do not rewrite old manifests or identities to hide the prior 35–100/max-100 synthetic prior.
2. R557.3 may represent the owner-reported match-start 40/40 rule as a new generator version only. Preserve the v1/v2 random-draw order and pin the pre-v3 seed-5571001 field tuple; the current #525 draft has both protections. Do not merge or consume roots until the maintained generated build refresh and exact-head provenance/cost tests pass.
3. Do not update the Stage D lock, root manifest identity or protocol digest until the independent #488 reviewer approves the exact new identity and protocol using the actual issue-comment evidence contract.
4. Do not run the six-cell training pipeline, model selection, calibration, final-test, qualification or production activation from this census.
5. A future same-response capture can update the per-field disposition, but must retain the exact source, response context, absent/null/zero state and actor/event join while redacting participant identifiers.

## 9. Current disposition

- **Match-start tokens:** owner-reported 40/40; v3 synthetic baseline proposed separately.
- **Skill costs:** 43 named costs consistent in historical capture parts 18–20; no per-action single-match lifecycle proof.
- **Riders:** all 20 rows inventoried; trigger eligibility, applier/recipient and expiry must be individually evidenced.
- **Non-skill effects:** all 13 maintained rows inventoried; several triggers or durations remain expressly unknown/incomplete.
- **Token gains/refunds/free procs/cap event:** unresolved.
- **Turn/death/revive token persistence:** unresolved.
- **Browser/server action legality and acceptance:** unresolved except for the narrowly modeled, fail-closed same-response contracts already documented elsewhere.
- **Stage D Gate 0:** independent approval and frozen lock remain absent; no training run is authorized.
