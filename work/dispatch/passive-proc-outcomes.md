# Passive-proc, curse, reflection and retaliation outcomes — active implementation directive

**Status: OPEN / NOT COMPLETE. Priority: high.**  
**Canonical parent:** [#489 mechanics and legal-candidate workstream](https://github.com/AEG-1/veyra-model/issues/489).  
**Dispatch:** [#492](https://github.com/AEG-1/veyra-model/issues/492).

Complete the supported passive-proc and retaliation mechanics in the maintained Engine and the strategy consumers that depend on them. This is an implementation and evidence-integration assignment, not a request to guess proc chances or add a new parallel proc framework.

## Scope

Audit and complete these remaining proc families from the canonical data/skill_riders.json inventory and their actual Engine call sites:

- Palladion reflection — the documented amount is 50% of shield absorbed; trigger eligibility remains unknown.
- Mirror Aegis counter — the transcribed formula is 10 * balancedDamageBase * outgoingMultiplier * targetDamageTakenMultiplier * 0.5; trigger eligibility and attack-path integration must be established.
- Varkhoryn crit curse — the 0.7 crit-rate multiplier and one-owner-turn duration are recorded; the named outcome must be event-bound. The Engine already rejects an unnamed Varkhoryn outcome rather than inventing a draw.
- Keraunion thunder chain — the 0.3 chance is estimate-only and must not be sampled or silently promoted to a calibrated probability.
- Mana Shield — observed trigger-rate candidates are 0.02, 0.06 and 0.10; a current actor/profile binding is required. Complete the grant, refresh, overlap and residual-expiry behavior.
- Oathshield — the Stun dependency, 10–15% recipient-max-HP range, two-owner-turn duration and three-turn cooldown must remain tied to the actual Stun event, recipient and available profile.
- Cleric passive — 1.5% max-HP heal and the 0.5 poisoned-healing multiplier require source-bound trigger, owner, recipient and poison state.
- Kaelan heal retaliation — resolve the required owner max-HP rate and event/turn-bonus relationship from source evidence.

Do not reopen already integrated counter/clock hardening as if it were missing work. Preserve the existing Miracle Thread counter lifecycle and Stun/Oathshield preflight corrections; this scope is about the remaining mechanic, event and consumer gaps.

## Required execution

1. For each proc, identify its producer and consumer: exact event, source actor, recipient, side, phase, trigger result, amount inputs, duration/clock owner, refresh and interaction behavior.
2. Implement every deterministic source-backed proc in the existing procConfig / resolveAttack / effects path. If the formula exists but the attack/event call site is absent, integrate the correct call site rather than leaving a callable helper that never runs.
3. Separate trigger uncertainty from amount uncertainty and from candidate legality. Do not model a failed/missing trigger as a zero-damage event unless the source proves no proc occurred.
4. Preserve the current no-invented-probability rules. Do not use Keraunion's estimate-only value as a sampling probability; do not average hypotheses or infer probabilities from counts. For Mana Shield, compare only profile candidates supported by the current actor/loadout evidence.
5. Add bounded conditional worlds for ambiguous event and owner-turn cases where useful. Keep the baseline and source provenance intact; score the same verified action set in every world.
6. Cover mixed proc interactions and failure boundaries: death before applier action, same-exchange shield overlap, recipient replacement, owner-start and applier-action expiry, cleanse/strip, poisoned heal, reflection basis and no-partial-mutation.

## Acceptance — all required

- Each listed proc is either wired end-to-end with source-backed inputs and registered Engine tests, or explicitly classified with the exact missing event/source input and a bounded non-scoreable hypothesis set where possible.
- No new trigger chance, curse identity, proc target, damage amount, refresh behavior or expiry clock is invented.
- unsupported_proc_effect, varkhoryn_outcome_required, unknown_shield_rate, Mana Shield refresh/overlap and residual-expiry results are not silently treated as harmless no-ops by strategy search.
- The native transition and policy consumer retain uncertainty and abstain when it can change the decision; unaffected actions and verified candidates continue to work.
- The actual Engine path, not only a helper unit test, is exercised for every newly wired proc.
- Refresh generated source/build provenance and run all five applicable exact-head lanes. Skipped Gate 0 / Stage D root jobs remain explicitly skipped.
- Record exact evidence and test identities in #489.

## Work discipline

Take the work end-to-end. Do not stop after cataloguing values or hardening input snapshots. Research the event behavior, implement supported rules, test actual interactions, and connect the outcomes to the Engine and strategy consumer. Where evidence does not identify a trigger or profile, produce the best bounded alternative model without pretending it is calibrated.

**Do not close this PR because one proc remains unobserved, because the current evidence is incomplete, or because a child fix merged.** Isolate the exact missing input, keep independent proc families moving, and leave the parent open until the full acceptance criteria are met.


## Runtime-specific values: required resolution order

Do **not** turn actor/build-specific values into universal constants. A rate, proc amount, shield amount, chance, duration or modifier may depend on the actual player/unit, class/skill rank, character level, equipment, gear affixes, pet, passive selection, party composition, mode and current buffs. The historical rate/profile tables are candidate evidence and sensitivity inputs; they are not automatically the value for the current actor.

For every variable input, record its scope explicitly (global invariant, actor/build profile, recipient state, or event/turn value) and resolve in this order:

1. **Observed event value:** inspect the exact runtime combat log / same-response event when the trigger or effect occurs. Bind an explicit trigger result, rate, amount, modifier, recipient and duration to the same match, cursor/log ID, action, actor and target/recipient. If the log directly records the applied amount or exact rate, preserve that as event evidence.
2. **Runtime reconstruction:** when the log records the trigger or outcome but omits the numeric input, derive it from the same-match actor/profile snapshot: character/unit identity, skill/passive, equipment/gear, pet, current stats and other required source fields. Bind each operand to its source and compute the value for that actor and event. Refresh when the actor's equipment, pet, skill or other relevant state changes.
3. **Validated profile fallback:** use a maintained profile only when its identity and current loadout match the exact actor/context and its provenance is complete. Historical or aggregate profiles may support candidate alternatives and sensitivity tests, not a silent runtime default.
4. **Explicit unresolved case:** only when the required event/profile operand is genuinely absent or contradictory should that exact value remain unresolved. Name the missing field and the exact source needed to resolve it; keep supported cases running.

Do not assume every log contains the underlying rate. Verify the actual log fields. Equally, do not label a value permanently unknown merely because there is no global constant: retrieve or derive the per-actor value when the runtime event and same-match profile make it identifiable. Never borrow another player's equipment, pet, profile, trigger or rate. No cross-actor/global cache; any cache key must bind match + actor + turn/event + profile/loadout revision.

When a trigger is explicitly observed, model the triggered effect deterministically using the observed/derived operands; do not replace it with a generic proc probability. When the log explicitly records no trigger, preserve that result. When the event itself is absent, do not manufacture a trigger or a zero outcome. Keep trigger status, formula, operands, computed amount and lifecycle as separate fields.

**Required regressions:** at least two actors with different equipment/pets must produce their own values; changing gear/pet/profile for the same actor must refresh the runtime value; exact event-log values must bind to the correct actor/recipient; missing or mismatched provenance must fail closed without contaminating other actors. Include at least one real Engine and real consumer path, not helper-only fixtures.

Proc rates, curse variants, reflection/counter inputs and heal-retaliation amounts may be player/unit/loadout/pet/equipment-specific. A rate candidate inventory is not a universal rate table. Resolve a value separately for the exact actor and match whenever runtime evidence permits.

## Delivery discipline and keeping the work moving

- This Draft is a durable work handoff, not the implementation. Take it through source research, runtime extraction/reconstruction, maintained Engine/provider changes, strategy/native-consumer integration, registered tests and generated provenance. Do not stop after describing a formula, adding metadata or hardening one helper.
- At each step, identify the next concrete implementation action and do it. Work independent mechanics in parallel; a missing field for one proc/target must not block other supported events or outcomes.
- Before editing, compare the actual branch diff against current `main` and active PRs. Coordinate overlapping files, preserve upstream commits and choose a deliberate integration order. Avoid duplicate PRs and artificial one-file tickets.
- Keep the accountable owner on this PR. Link child code PRs here, but do not consider a parent workstream finished merely because a child merged. Do not close it while any acceptance item is outstanding; once every acceptance item is actually verified and the work is integrated, record the exact evidence and close it normally.
- Every implementation update must include the exact head SHA, applicable tests/workflows, pass/fail/skipped status, generated artifact/provenance identity, changed runtime assumptions and remaining source-bound questions. Re-run checks after the final rebase/refresh; stale-head success is not current validation.
- If a genuine upstream input is missing, state the missing field, where it would be obtained, which domains it affects and which domains can proceed without it. Continue all independent work rather than waiting or closing the parent as blocked.


## Downstream path: continue through training and evaluation

This mechanic/candidate workstream is one link in the product path, not the project finish line. Deliver a clean handoff to the next maintained stage with exact source, schema/provider, Engine, test, feature and build identities.

- **Coverage entry:** only an accepted, independently reviewed whole-domain R509 receipt on #489 can satisfy the mechanics entry requirement. A draft matrix, synthetic alternatives, diagnostic artifact or green CI alone does not count.
- **Training:** only after both the accepted #489 receipt and the repository owner's immutable Gate 0 freeze on #488 exist may #487 consume its declared training roots and run R273 self-play / R369 initial fits. The worker must not trigger protected roots or treat an unapproved draft as permission.
- **After training:** carry exact immutable initial model / feature / simulator / evaluator identities into #494's preregistered one-shot model selection. Keep #495 calibration separate and bound to its declared calibration data and cross-fit contract. Keep #496 untouched confirmation separate, independently reviewed, and one-shot. Do not inspect, tune against or reuse later partitions early.
- **Product integration:** continue #491 browser/runtime shadow work in parallel, making the maintained policy and diagnostics consume the completed mechanics and the same current-viewer verified candidates. This handoff does not authorize POST, production writes, pilot or activation; those require the Plan's separate release criteria and owner decision.

For any mechanic that changes training features or simulator transitions, document whether it is an observed event feature, a runtime-derived actor/profile value, a conditional hypothesis feature, or a simulator assumption. Preserve that status and provenance into training/evaluation artifacts; never flatten them into indistinguishable labels.