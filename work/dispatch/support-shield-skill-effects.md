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