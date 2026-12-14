# Stateful mark, party-buff and Aegis outcomes — active implementation directive

**Status: OPEN / NOT COMPLETE. Priority: high.**  
**Canonical parent:** [#489 mechanics and legal-candidate workstream](https://github.com/AEG-1/veyra-model/issues/489).  
**Related hypothesis work:** [#771 Poison/Bleed/Aegis conditional worlds](https://github.com/AEG-1/veyra-model/pull/771).  
**Dispatch:** [#492](https://github.com/AEG-1/veyra-model/issues/492).

Complete the remaining source-bound stateful skill effects that depend on exact recipient identity, prior-state history, stacking/replacement order or multi-participant damage allocation. This is active implementation work, not a request to preserve helper-level exceptions indefinitely.

## Scope

### Aegis recipient and redirect lifecycle

- Complete multiple-protector eligibility and replacement priority for a recipient with an already active protection link.
- Complete redirected-damage and simultaneous-lethal / overkill handling for the recipient and protector HP pools.
- Preserve complete same-response recipient/protector ledgers, actor/side identity, duration and action-clock ownership.
- Integrate with #771's conditional Aegis worlds; do not duplicate or supersede its candidate-preserving hypothesis path.

The current code explicitly reports STRATEGY_AEGIS_MULTIPLE_PROTECTORS_UNRESOLVED when another active protector exists and STRATEGY_AEGIS_REDIRECT_OVERKILL_UNRESOLVED when a split exceeds a participant HP pool. These are distinct state/transaction cases and both require direct regressions.

### Witch Hunt mark state

- Establish the source-backed mark counter initialization, valid range, increment/reset behavior, target set, and any terminal effect.
- Project only the exact eligible enemy recipients from the source event/current-viewer response. Keep the complete target partition and actor identity.
- Preserve the current all-target preflight/no-partial-mutation property. The helper currently requires an explicit per-target witchMarks counter in [0, 9]; do not invent an absent counter or use a partial target list.

### Party armor-penetration stacking

- Establish the complete recipient set, applier identity, buff amount and owner-turn duration.
- Determine whether a second application stacks, refreshes, replaces, or is rejected, using source evidence and Engine behavior. Model alternatives until the rule is established.
- Preserve atomic recipient updates and owner-turn expiry semantics. The current STRATEGY_PARTY_AP_STACKING_UNRESOLVED guard is not a completed mechanic.

## Required execution

1. Trace each mechanic from the source event/response through the existing Engine helper, native transition, current-viewer target/provider path and actual strategy consumer.
2. Recover missing prior state from the existing capture/event sequence where available. Distinguish missing source evidence from a known zero or empty ledger.
3. Implement deterministic behavior where supported, and add bounded R267 alternatives for genuine semantic uncertainty. The baseline stays intact; scenario worlds do not create candidate identities, and unbounded alternatives do not receive a score or probability.
4. Preserve exact actor/recipient/side and complete target coverage. Multi-recipient operations must preflight every participant and every destination before the first write.
5. Test active/inactive links, same/different protectors, refresh/replacement, redirect splits, shield/HP absorption, simultaneous lethal boundaries, zero/maximum marks, missing/malformed mark state, all legal target partitions, party-buff reapplication and expiry, and no-partial-mutation.
6. Integrate with the existing #771 Aegis hypothesis implementation and #817 R509 candidate coverage work. Keep legal candidate enumeration separate from the modeled action outcome.

## Acceptance — all required

- No supported Aegis action silently fails because multiple-protector or overkill behavior lacks a model; no unsupported replacement or simultaneous-lethal rule is guessed.
- Witch Hunt has source-backed mark lifecycle and complete target coverage, or a precise explicit unsupported disposition with the exact missing source input.
- Party armor penetration has source-backed reapplication/stacking/expiry behavior, or bounded non-scoreable alternatives for unresolved cases.
- Exact Engine and provider regressions pass, including cross-recipient interactions and no-partial-mutation.
- The same verified action set is preserved in all hypothesis worlds; no candidate is created or removed by a hypothesis.
- Refresh generated provenance and run the five applicable exact-head lanes. Stage D root jobs remain skipped until the actual Gate 0 and accepted R489 prerequisites exist.
- Record source, test, build and evidence receipt identities in #489.

## Work discipline and closure rule

Take this across research, Engine, provider, tests and consumers. Do not stop at the current exception guards or at a list of unresolved codes. Investigate source evidence, implement the supported cases, and isolate only the exact unsupported branch. Continue all independent Aegis, mark and party-buff work in parallel.

**Do not close this PR because one state transition remains unknown or because a related child PR merged.** If a child PR is needed, link it here and keep this parent open until the acceptance criteria are evidenced.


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

Mark counts, protector relationships, recipient states and party-buff amounts/durations can vary by actor, target, equipment/pet, party composition and turn. Resolve the actual event state per participant and exchange; do not infer a single match-wide default.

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