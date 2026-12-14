# Support-shield skill effects and lifecycle — active implementation directive

**Status: OPEN / NOT COMPLETE. Priority: high.**  
**Canonical parent:** [#489 mechanics and legal-candidate workstream](https://github.com/AEG-1/veyra-model/issues/489).  
**Dispatch:** [#492](https://github.com/AEG-1/veyra-model/issues/492).

This workstream completes the supported shield-producing skill family in the maintained Engine and its real strategy/action consumers. It is not a documentation-only task and must not be closed as “not planned” merely because one interaction is currently unresolved.

## Scope

Trace and complete the source-to-contract-to-Engine-to-test path for:

- Divine Barrier;
- Runic Momentum;
- Runebound Slash;
- Radiant Guard;
- Sacred Oath;
- the combined Radiant Guard / Sacred Oath grant;
- source-owned shield grant, overlap, co-grant, strip, residual and expiry behavior that changes the result of those skills.

The existing helpers already encode important conditions and formulas: Divine Barrier uses 20% of target HP damage; Runic Momentum uses 30% with the full-Runic-Energy / connected-hit / self-attribution conditions; Runebound Slash uses its 25% shield rate; Radiant Guard and Sacred Oath use 12% and 18% of max HP respectively. Treat these as existing implementation facts to verify against their original evidence and consumers, not as permission to invent missing event context.

## Required execution

1. Trace the exact event source for trigger, actor, recipient, connected/evaded status, damage basis, resource consumption, pre-existing shield layers, strip events and recipient-owner-turn expiry. Separate candidate eligibility from outcome uncertainty.
2. Complete the real Engine transitions and native strategy resolver for the supported cases. Where an event field is missing, add the smallest source-bound projection or reducer that can be justified; do not turn an absent field into zero, an empty ledger, a successful trigger, or an invented recipient.
3. Handle pre-existing tracked and generic shields, Revive isolation, Mana Shield, Oathshield, co-grants, stripping, residual amounts and owner-start residuals as explicit lifecycle states. Preserve all-or-nothing mutation: preflight every write before committing any participant.
4. Use the existing R267 hypothesis path for genuinely ambiguous event/lifecycle alternatives. Preserve the observed baseline, keep the exact same verified candidate objects in every world, assign no probabilities from scenario counts, and do not score unbounded alternatives.
5. Keep a skill legal only when its candidate and target eligibility are independently verified. An outcome hypothesis must never create, delete or authorize a legal candidate.
6. Add positive, negative, zero-damage, lethal, evaded, pre-existing-layer, overlap, co-grant, strip, residual-expiry, refresh and no-partial-mutation regressions at the actual Engine entry points and native consumer.

## Acceptance — all required

- Every supported shield skill has a complete evidence → contract → implementation → regression trace.
- Every unresolved shield, co-grant, owner-start residual and strip branch touched by this family is either resolved by source-backed behavior or represented as an explicit, bounded, non-scoreable outcome with its exact missing source input and a regression proving fail-closed behavior.
- No guessed numeric amount, recipient, trigger, refresh rule, or expiry clock is added.
- No partial roster/ledger mutation occurs on invalid or conflicting inputs.
- The action/policy consumer retains legal candidate identity and abstains only where the unresolved outcome can change ranking.
- Refresh the four tracked generated provenance outputs from the maintained build workflow. Run all five applicable exact-head lanes; report skipped Stage D root jobs as skipped, never passed.
- Update the canonical #489 evidence/acceptance record with exact source, test, build and receipt identities. Do not claim R509 acceptance from a diagnostic.

## Work discipline

Take ownership and drive this across research, mechanics, Engine, tests and consumers. Do not wait for a new assignment or stop after one helper. A missing capture field is a research task: determine whether the original capture, event sequence, another supported source or a bounded simulator alternative can establish it. If one exact branch remains unbounded, isolate that branch and keep the rest moving; leave this PR open with the precise unresolved evidence path and continue independent cases.

**Do not close this PR because it is incomplete, because one branch is evidence-blocked, or because a sub-PR has merged.** Split implementation code into child PRs when needed, but retain this parent workstream until every acceptance item above is evidenced.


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

Shield amounts, rates, durations and trigger conditions may depend on the specific actor, equipment, pet, skill rank and active match state. Resolve these at the event/turn boundary; do not install one global shield value or assume the current helper's formula inputs are globally constant.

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