# Actor-specific runtime value and model-feature contract

**Status:** cross-cutting implementation directive. This document does not claim that every stat, equipment level, pet level, formula operand or modifier is currently exposed. Each field must be inspected and classified from its actual source.

## Purpose

A numeric formula result or mechanic input is not automatically a universal constant. Its value may differ by actor, character level, equipment item/level/affixes, pet/level/traits, skills/passives, recipient, party context, event and current match state. Preserve those differences all the way from runtime observation/reconstruction through Engine and strategy consumers into any model feature that is valid at decision time.

The phrase **runtime value** means the value for the exact bound actor and scope, not a global default. Do not hardcode one player's value as another player's value.

## Resolve each operand in this order

1. **Direct current-runtime field.** Inspect the actual same-response state and event-log fields. When the required numeric value is explicitly exposed, consume the value directly with its original wire type/source-presence state. Bind it to the same match, response cursor/log ID, turn, actor, side, skill/action, target/recipient and event sequence as applicable. Reject malformed, stale, cross-response or ambiguous values. Do not invent a field name or assume the log contains an operand: inspect the real payload.
2. **Exact event formula/runtime output.** Values under a same-response `new_logs[].details.formula` (including any runtime-calculated value) are event/exchange observations. Bind the exact `matchId`, `logId`, actor `unitKey` and side, target `unitKey` and side, skill/action identity and cursor chronology. Use them as formula inputs/outputs for that exchange only. The current `live_combat_stat_observation.js` contract explicitly marks these as `temporalScope: this_exchange_only` and `currentStatsPromotion: forbidden_without_newer_observation_or_explicit_state_rule`. Never promote an old formula snapshot into a persistent/current character stat or carry it into later decisions without a separately validated newer source/state rule.
3. **Same-actor runtime reconstruction.** If an event confirms the mechanic but does not expose the numeric operand, reconstruct only from a matching same-match runtime snapshot for that actor and relevant recipient/event. Use the actual character/level/stats, equipment item and level/affixes, pet and level/traits, current skill/passive configuration, party context, and the supported formula inputs that the specific mechanic uses. Keep attacker/owner/applier/recipient/target roles distinct. Record every operand's exact source path, source state, response/cursor/event identity and the formula/version used; retain the computed result with that provenance. Recompute when any relevant actor/loadout/pet/skill/profile/recipient input changes.
4. **Verified current profile.** A maintained profile may supply an operand only when its identity belongs to the exact actor and its current equipment/pet/skill/loadout revision matches the runtime state for the decision. Historical profile rows and aggregate formula marginals are sensitivity/hypothesis evidence until matched to the current actor/loadout; they are not runtime defaults.
5. **Exact unresolved input.** If none of the above establishes an operand, preserve that operand as unknown/unresolved and name the precise missing source. Continue independent mechanics/features that have complete inputs. Missing is not zero, a failed trigger, a neutral multiplier, or permission to borrow another actor's value.

## Identity, chronology and cache isolation

- Bind each value to at least match identity + actor identity + actor side + source response/cursor + turn/event sequence + source scope. For mechanics that depend on another participant, also bind the exact target/recipient/protector/applier identity and side.
- Bind profile-derived values to the actor's profile/loadout revision, including equipment and pet changes. A cache key must include every relevant identity/revision; never use a global rate/stat cache or cross-actor cache.
- Keep trigger eligibility/result, formula, individual operands, computed amount, and effect ownership/expiry as separate fields. A logged trigger with complete event operands can be deterministic for that event even if the actor's underlying trigger chance is profile-specific.
- Same actor before and after an equipment/pet/level/loadout change must resolve to the correct different value. Different actors in the same match may legitimately have different values.
- Spectator-visible/public roster state does not expose private teammate/opponent inventories. Do not infer hidden equipment, pet, level, skill or profile values from class, role, historical choices or another participant. Actor-private model features must be scoped to the authenticated/authorized actor and existing privacy contract.

## Model and training integration

The runtime-value rule applies through the feature provider, training examples, model schema, model selection, calibration, inference and report outputs—not only inside an Engine helper.

- A feature is eligible only when its value was available at that decision cutoff. A formula output produced after the decision/action may label the outcome or support later state, but it must not leak backwards into that same decision's input features.
- Preserve actor identity only as a controlled structural binding for the correct per-actor join; do not export account IDs, usernames, raw private identifiers or secret/session data into model rows.
- Preserve feature value, known/missing/invalid state, source class, source path/field, match/cursor/turn/event scope, formula version and profile/loadout revision in the provenance lineage. Do not collapse unknown into zero. If a model requires fixed-width numeric tensors, use a documented missing-value encoding **plus an explicit knownness mask**.
- Represent actor-specific features per actor/role, not as one match-global stat. Where two sides' private states are not equally visible, do not mirror, impute or compare hidden fields as though both were observed.
- The current R557 public-state WPR schema is intentionally public-only and explicitly excludes actor-private combat statistics and skill/equipment/build inventories. Do not silently add private values to that frozen public schema or change an already-trained model's inputs. If valid runtime actor-specific features are to reach a model, create a separately versioned feature/observation schema and provider identity with explicit scope/privacy/knownness rules; update training and inference together and preserve exact model/feature/config hashes. Keep existing public WPR and legacy trained-model contracts unchanged unless a separately validated migration is authorized.
- The current `strategic_value_features.js` public-state schema must likewise not consume event-after-decision formula values as if they were decision-time inputs. Introduce actor-specific inputs through an explicit, versioned extension/provider contract rather than an undocumented field injection.
- Keep training, selection, calibration and untouched confirmation boundaries intact. Feature/provider changes require regenerated provenance and must not cause early access to a later partition.

## Required verification

At minimum, registered tests must prove:

1. Two actors in one match with different equipment levels/affixes and different pet levels/traits resolve distinct correct values with no cross-actor contamination.
2. The same actor receives updated feature/mechanic values after equipment, pet, character-level, skill/passive or profile revision changes.
3. A directly exposed same-response runtime value is preferred and bound to the correct event/actor; malformed, absent, stale or cross-response values remain explicit.
4. A formula/runtime value from one exchange is not promoted into the next turn's persistent stats or decision-time model features.
5. An operand reconstructed from runtime has complete source/formula provenance and computes from the correct actor/recipient inputs.
6. Missing inputs stay missing with a knownness mask; zero remains a real numeric zero only when observed/derived as zero.
7. Private opponent/teammate inventory and actor-private statistics do not cross the public projection or spectator boundary.
8. Training and inference emit the exact same versioned feature schema/provider identity; model loading rejects incompatible or incomplete feature identities.

## Current inspected boundaries and work required

- `runtime/adapters/live_combat_stat_observation.js` already ingests exact attack formula snapshots, but marks them `this_exchange_only` and forbids promotion into current stats without newer evidence or an explicit state rule.
- The R422 v2 current-viewer skill descriptor binding also carries a typed `readinessSourceStates` map for cooldown, charges and `available`. It distinguishes absent, inherited, alias conflicts, JSON null, own undefined, empty/whitespace strings, booleans, numbers and numeric strings without executing accessors. The per-world candidate presentation preserves this source-state label beside the normalized value; these fields remain `observational_only_not_legality` and do not change candidate availability, Engine legality or policy scores. This is source knownness, not proof that those labels control server action acceptance. The R824 opponent-belief projection now accepts only this v2 binding, carries the same `sourceWireState` onto the controlled actor's per-skill descriptor feature rows, and hashes it into world knownness; the projected rows remain `decisionEligible: false`.
- The R244 bridge now conditionally promotes direct same-response own-data fields `attack_core_effective`, `equipment_attack`, `pet_attack_contribution`, `defense_core_effective`, `equipment_defense`, `pet_defense_contribution` and `pet_defense_raw_total` into the Native combat profile. Attack channels are scoped to the normalizer-bound current viewer turn row; target defense channels come only from each target's own row. Missing, null, malformed, inherited and accessor fields remain distinct and cannot complete the profile. This does not reconstruct gear/affix/pet/level/passive inputs or establish their current inventory/revision. The sanitized current-client receipt contains generic numeric roster shapes, not proof that every one of these exact field names is present in a live response; treat profile availability as conditional and keep absent fields unresolved.
- `src/strategy/strategic_value_features.js` is a public-state feature schema; `training/wpr/policy_win_features.js` explicitly excludes private combat statistics and equipment/build inventories. Do not weaken those privacy boundaries. Determine whether any eligible current-viewer/actor-only values can be exposed through a separate, versioned feature path and integrated consistently into training and inference.
- Do not claim this work complete from documentation, formula-path names, a helper, or synthetic fixtures alone. Trace source → adapter → actor-bound resolver → Engine/consumer → feature provider → training/inference → registered tests → generated provenance and exact-head checks.

A worker may report a field as unresolved only after verifying the actual current runtime/log and same-actor profile paths. The reason must identify the precise absent or contradictory operand; continue all independent source-supported fields and model integration.
