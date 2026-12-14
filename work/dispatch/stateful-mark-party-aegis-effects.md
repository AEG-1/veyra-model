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