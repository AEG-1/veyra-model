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