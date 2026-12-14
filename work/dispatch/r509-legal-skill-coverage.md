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