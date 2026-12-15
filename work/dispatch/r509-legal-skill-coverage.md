# Actor-bound legal skill inventory and R509 coverage — active implementation directive

**Status: OPEN / NOT COMPLETE. Priority: highest; this is the training-entry dependency.**  
**Canonical parent:** [#489 mechanics and legal-candidate workstream](https://github.com/AEG-1/veyra-model/issues/489).  
**Training dependency:** [#487](https://github.com/AEG-1/veyra-model/issues/487).  
**Protocol dependency:** [#488](https://github.com/AEG-1/veyra-model/issues/488).  
**Dispatch:** [#492](https://github.com/AEG-1/veyra-model/issues/492).

Finish the maintained current-viewer legal-skill provider and the accepted R509 coverage receipt for the declared training domains. This is not another census-only PR. The deliverable is valid, complete candidate sets with exact actor/target/readiness/cost provenance, implemented through the canonical provider and consumed by the training runner.

## Required execution

1. Reconcile the 174 R509 action-domain rows with the six declared study cells and the actual supported class-skill domains. Maintain the distinction between:
   - current-viewer response-bound candidate evidence (R422/R423);
   - offline R550 candidate completeness, including complete targetCoverage partitions;
   - R447 action-envelope outcome evidence;
   - reference-only/synthetic assumptions.
   Never substitute one domain's evidence for another.
2. For every declared supported domain, bind the current actor's exact skill inventory and each candidate's skill identity, class membership, cost/token source, advanced-resource readiness, cooldown/charge/status/mode requirements, complete target partition, action envelope and source-response identity.
3. Complete source-to-contract-to-provider-to-test integration in the maintained current_viewer_native_legal_action_provider.js, native_action_catalog.js, and their existing consumers. Do not create a competing provider or a second skill registry.
4. Complete candidate eligibility for Revive, Aegis and support/recipient-targeted skills only when the exact source response proves the full eligible and excluded populations. A hypothesis cannot invent target membership or create an action. If a target partition is incomplete, preserve explicit non-coverage and do not emit a partial candidate set as complete.
5. Reconcile all already-open work that affects the same consumers: Heal #800 / R509 diagnostic #809, conditional riders #812, Poison/Bleed #771, Judgment Seal #806 and the Burn/Frostfire branches #813/#814. Preserve their source-bound outcomes and integrate rather than duplicate them.
6. Generate the accepted candidate-coverage receipt with reproducible source, provider, schema, runner, tests, build and digest identities. Obtain the required independent internal review recorded in #489. A diagnostic artifact or passing CI job is not the accepted receipt.

## Acceptance — all required

- The full declared training-domain candidate set is proven complete for every cell claimed supported. Every unsupported domain remains explicit; no synthetic assumption is promoted into an observed loadout or valid candidate.
- The receipt consumed by #487 is accepted under #489's existing review contract and binds exact source/provider/test/build identities.
- All candidate identity, order/partition, cost/readiness, target and action-envelope regressions pass through the real provider and consumers.
- The five applicable exact-head lanes pass on the final synchronized head, with current generated provenance. Report Stage D entry/root/self-play/fit jobs as skipped or blocked until their real prerequisites are present.
- Update #489 with the exact 174-row disposition and accepted receipt. Do not mark coverage accepted based on a draft matrix.

## Work discipline and closure rule

This is the highest-priority product blocker. Every available contributor may work across research, provider, Engine, tests, data and runner integration; no one is restricted to documentation or a single file. Take ownership, continue independent domains in parallel, and use the exact current sources rather than waiting for new assignment.

A missing capture or incomplete target partition is not permission to close the workstream. Investigate the underlying source and implement every domain that can be supported. For any genuinely unavailable domain, preserve an explicit, reproducible unsupported disposition with its exact missing source requirement, and keep the overall workstream open while all independent supported domains and receipt work proceed.

**Do not close this PR as “not planned”, “blocked”, or “complete” while the acceptance criteria are unmet.** If a subdomain needs a separate code PR, link it here and keep this parent open until the accepted whole-domain receipt exists.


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

The candidate inventory and action envelope must bind to the exact current controlled actor, skill/loadout, equipment/pet state, match, turn and response. Do not replace actor-specific evidence with class-kit reference data or a global skill list.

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

## Exhaustive skill-effect mapping

Do not stop at proving the candidate exists. Audit every skill and rider in `data/skill_book.json` and `data/skill_riders.json` against the actual Engine resolver, native transition and current-viewer action envelope. For each declared effect field, record exactly one of: implemented end-to-end with a real Engine-path test; runtime-derived from actor/loadout/event inputs with a real consumer test; conditional hypothesis with explicit provenance and bounded alternatives; or unresolved with the precise missing input and owner. A formula in the JSON catalog or a callable helper without a real event call site is not implementation completion. Cross-link the owning capability PR (#800/#812/#815/#816/#818 and existing integrated rider PRs) and keep the mapping current. Test that actor-specific modifiers and profile-dependent rates are refreshed when equipment/pet/skill state changes.