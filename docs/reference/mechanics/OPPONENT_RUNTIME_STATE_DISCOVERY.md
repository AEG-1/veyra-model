# Opponent runtime-state discovery and belief construction

**Capability dispatch under parent #821.** This is an implementation workstream, not a documentation/census-only finish. Begin now in parallel with mechanics.

## Mission

Discover the runtime state that changes how each opponent behaves or how its actions resolve. Build actor-specific observed/reconstructed state and explicit latent alternatives when the opponent's private loadout is not observable. Expand beyond the current skill list, formula crosswalks and known runtime fields. Do not assume today's source map is complete.

## Discovery surfaces

Inspect all useful and permitted evidence surfaces: current page/state observations, same-response event logs and sequences, exact formula snapshots, player-visible roster/effects, existing runtime adapters and field-presence maps, skill/equipment/pet metadata already available in permitted sources, the pinned historical corpus and crosswalks, existing Engine state/transition helpers, and observed before/after transitions. Search for new mechanic-bearing fields and state dimensions rather than treating current schemas as a whitelist.

Investigate whatever is useful, including but not limited to:
- actor class/advanced class, character level, base/effective stats, resource type/current/max, cooldown and charges;
- equipment/item identity where legitimately visible, equipment level/upgrade/affixes/set effects, equipment-derived combat channels and current modifier revisions;
- pet identity/type, level, stats, traits, passives and actor-specific pet contribution;
- skill inventory/rank/level, passives, loadout/rotation and action-readiness context;
- marks, shields/layers, buffs/debuffs, poison/bleed/burn/frostfire, summons, Aegis/protector links, owner/applier/recipient and effect clocks;
- party/formation/target preferences, action history, triggered procs, damage/healing/shield formulas, resource transitions and timing;
- any other newly discovered source field or interaction with explanatory or predictive value.

## Value resolution and belief representation

For each operand/value:
1. Use a correctly typed direct value from the exact current runtime response/log when it exists; bind match, response cursor/log ID, turn/event sequence, actor/side, skill/action and target/recipient.
2. Treat same-exchange formula snapshots as exchange-scoped observations, not persistent character stats.
3. Otherwise reconstruct from the same actor's current same-match profile, level, equipment/affixes, pet/traits, skill/passive state and a supported formula. Preserve exact source paths, input values, source-presence states, profile/loadout revision and formula version; recompute after changes.
4. If private opponent state is not exposed, build multiple plausible latent state hypotheses from legitimate evidence and supported mechanics. A belief/alternative is not the opponent's observed inventory. Never use unauthorized endpoints, credentials or hidden data to fill it.
5. Keep unknown, malformed, inferred, observed, reconstructed and simulator-assumption states distinct. Do not substitute global values or another actor's profile.

The hypothesis representation must support newly discovered fields and coherent multi-field transitions without becoming an unrestricted patch mechanism. Never overwrite an explicit source-present field in the observed baseline. Preserve actor/side/roster identity and live authorization fields as non-hypothesis boundaries.

## Integration

Extend the existing game-client observation/state, formula observation, and hidden-state hypothesis paths where they own the behavior. Reuse src/strategy/strategic_observable_counterfactual.js, src/strategy/live_mechanics_hypothesis_provider.js and their current consumers before proposing another provider. Feed the resulting actor-specific observed state or labelled latent alternatives to the parent #821 multi-world simulator and the WPR/Strategic Move consumers. Do not stop at a data census, static schema, docs, or a standalone helper.

## Required tests

- Two opponents in one match with different gear/item level/affixes or pet level/traits resolve different values.
- The same opponent's state changes when equipment, pet, character level, passive/skill build or profile revision changes; stale values are not reused.
- Direct event/runtime values beat derived/profile values only when same-response actor/event bindings match.
- Exchange-scoped formulas are not promoted to later persistent state.
- Hidden opponent fields produce clearly labelled latent alternatives, never observed inventory claims.
- Missing/invalid/zero distinctions and provenance survive adapter → hypothesis → Engine consumers.
- No opponent/teammate private inventory is fetched through unauthorized access and no candidate/live write permissions are changed.

## Continuation

Keep this workstream open while independent state dimensions and sources remain actionable. After a coherent increment integrates, continue discovering the next useful runtime/mechanic/feature dimension; do not wait for the entire mechanics census or stop at the current list. Coordinate shared adapter/Engine edits with #817 and the parent #821. Preserve all Stage D partition, training-lock and release gates.
