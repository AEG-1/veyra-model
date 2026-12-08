# Plan 07 raw mechanics-bearing path index

## Purpose and source

This index is a bounded follow-on to the accepted raw/misc schema-presence inventory in [PR #368](https://github.com/AEG-1/veyra-model/pull/368). It identifies the historical raw paths that should be reconciled against current source adapters and existing mechanic contracts. It does **not** classify a mechanic as supported merely because a similarly named field occurs in a historical row.

- Pinned corpus artifact: `16062205690` from [run #47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681)
- Accepted sanitized field inventory: [analysis run #48128271294](https://github.com/AEG-1/veyra-model/actions/runs/48128271294), aggregate artifact `16198699041`
- Analyzer code SHA-256: `5f2aa9ae201a71b2fcc22efcc14841abb3b471e68ee2387b8b42982dd25074f1`
- Source archive SHA-256: `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`
- The counts below use 42,296 raw snapshots. Row counts and nested value-occurrence counts are separate; roster members, effects and log objects can repeat within a single snapshot.

## Mechanic-bearing source families

| Source family | Row presence | Nested occurrences | Observed sanitized paths | What it identifies |
|---|---:|---:|---:|---|
| `d.state.me.skills[]` | 56 / 42,296 | 448 skill descriptor objects | 22 | Viewer-perspective skill descriptor schema |
| Ally roster object path | 42,296 / 42,296 | 53,305 actor objects | 26 | Ally combatant state fields; see the [#394 raw roster-member crosswalk](PLAN07_RAW_ROSTER_MEMBER_CROSSWALK.md) |
| Enemy roster object path | 42,296 / 42,296 | 53,263 actor objects | 26 | Enemy combatant state fields; see the [#394 raw roster-member crosswalk](PLAN07_RAW_ROSTER_MEMBER_CROSSWALK.md) |
| Ally `effects[]` | 20,351 / 42,296 | 34,953 effect objects | 7 | Effect-array shape and fields |
| Enemy `effects[]` | 21,306 / 42,296 | 35,823 effect objects | 7 | Effect-array shape and fields |
| `d.state.new_logs[]` | 12,135 / 42,296 | 455,233 log objects | 1 at array-item level | Embedded log event collection |
| `new_logs[].details.actor` | 9,393 / 42,296 | 297,522 actor objects | 8 | Event actor snapshot shape; see the [#393 actor/target/skill crosswalk](PLAN07_RAW_EVENT_ACTOR_TARGET_SKILL_CROSSWALK.md) |
| `new_logs[].details.target` | 9,385 / 42,296 | 160,709 target objects | 8 | Event target snapshot shape; see the [#393 actor/target/skill crosswalk](PLAN07_RAW_EVENT_ACTOR_TARGET_SKILL_CROSSWALK.md) |
| `new_logs[].details.skill` | 9,393 / 42,296 | 181,264 skill objects | 6 | Event skill snapshot shape; see the [#393 actor/target/skill crosswalk](PLAN07_RAW_EVENT_ACTOR_TARGET_SKILL_CROSSWALK.md) |
| `new_logs[].details.formula` | 9,393 / 42,296 | 297,522 formula objects | 196 | Formula-observation path family |

The nested roster paths are `d.state.teams.ally.players_by_num.{redacted_key}` and `d.state.teams.enemy.players_by_num.{redacted_key}`. Roster slot keys are redacted. The observed static leaf paths include life state, HP/max HP, shield, tokens, advanced-resource fields, class/role fields, damage-dealt, and effects. This is a structural observation, not proof that each field is reliable or belongs to a particular actor in an actionable current turn.

The sanitized effects objects expose the static fields `key`, `kind`, `label` and `turns`, plus one additional redacted key. These paths are present only when the array contains an effect object; an empty array is distinct from a nonempty array. The raw inventory observed 20,351 snapshots with ally effect objects and 21,306 with enemy effect objects. These are snapshot denominators, not unique matches or unique effect applications.

R244 now carries the container state (effectsFieldPresent / effectsFieldState) and a parallel, diagnostic-only effectMemberFieldObservations array for nonempty effect arrays. For each current adapter member (key, kind, label, turns, value), it distinguishes absent, undefined, null, whitespace-trimmed empty/nonempty string, numeric zero/positive/negative/non-finite, boolean true/false, empty/nonempty arrays, empty/nonempty objects and malformed types. Additional unmodeled member names/values are not emitted; only their per-effect count is retained. Existing normalized display fields are unchanged, and the new metadata is deliberately not forwarded into the native Engine roster. The historical redacted member is not asserted to be value, and no effect key/kind/label/turn count is mapped to a canonical effect rule or clock.

The event-log subtree contains distinct actor, target, skill and formula objects. `details` itself is null on 157,711 nested log occurrences and an object on 297,522 occurrences. The formula subtree has 196 sanitized paths including its root; dynamic/unknown formula member names are collapsed to `{redacted_key}`. The generic redacted formula-member path aggregates 1,152,336 numeric occurrences (587,959 positive-shape and 564,377 zero-shape). That aggregation deliberately prevents recovery of the original unknown member names.

## Current contract/test reconciliation targets

These are the maintained boundaries most directly relevant to the observed source families. The association is a work index, not a blanket assertion that every observed raw path is already mapped or formula-qualified.

| Source family | Maintained boundary | Existing regression/coverage |
|---|---|---|
| Current viewer, turn and same-response team roster | [R244 state adapter](../runtime/adapters/game_client_state_adapter_research244.js) | [Game-client R250 contract](../tests/game-client-action-transport-r250-contract.cjs); [R244 effects field-state](../tests/game-client-effects-field-state.cjs) |
| Historical non-effect roster members | Accepted [#394 raw roster-member crosswalk](PLAN07_RAW_ROSTER_MEMBER_CROSSWALK.md), reconciled to R244/R246/R385/R423 | R250 current-roster/target contract; [advanced-resource alias tests](../tests/advanced-resource-alias-consistency.cjs) | 17 named leaves plus one collapsed dynamic member on each side; shape-to-contract mapping only, not actor identity or historical legality |
| Same-response skill descriptor and availability | [R385 availability evidence adapter](../src/actions/native_availability_evidence_adapter_r385.js) and [R420 descriptor binding helper](../src/actions/current_viewer_skill_descriptor_metadata_r422.js) | R385/R420 contract coverage in the Game-client R250 test |
| Target descriptors and native/source roster identity | [R423 current-viewer target provider](../src/actions/current_viewer_target_provider_r423.js) | R423 mapped-identity, complete-roster and missing-bridge fail-closed regressions |
| Embedded event actor, target and skill | Accepted [#393 raw actor/target/skill crosswalk](PLAN07_RAW_EVENT_ACTOR_TARGET_SKILL_CROSSWALK.md), reconciled to R246 | [Live combat stat observation contract](../tests/live-combat-stat-observation-r246-contract.cjs); [Live combat resolution contract](../tests/live-combat-resolution-r246-contract.cjs); R250 target-side/life-state regressions |
| Event-log observation | [R246 log observation adapter](../runtime/adapters/game_client_log_observation_research246.js) | [Live combat stat observation contract](../tests/live-combat-stat-observation-r246-contract.cjs); [Live combat resolution contract](../tests/live-combat-resolution-r246-contract.cjs) |
| Shield/damage and retaliation observations | Existing canonical formula-support helpers | [Shield/damage support](../tests/shield-damage-formula-support.cjs); [retaliation support](../tests/retaliation-formula-support.cjs); [advanced retaliation](../tests/advanced-retaliation-score-formula-support.cjs) |
| Critical, healing/revive and status clocks | Existing canonical formula-support helpers and state gates | [True-critical observation](../tests/true-critical-observation-formula-support.cjs); [healing/revive support](../tests/healing-revive-formula-support.cjs); [stun duration boundary](../tests/stun-duration-boundary.cjs) |
| Skill/effect-specific 5v5 candidate and sibling coverage | Existing R182 / R4xx focused audit tests | Independent sibling audit suites in `tests/`; each retains its explicit Tier 1 / synthetic limits |

The observed raw `me.skills[]` path family appears only on 56 rows, matching the already-established player-perspective marginal; it is absent on 42,240 other raw snapshots. This helps explain why a viewer skill descriptor is not a universal roster field. The existing same-row viewer/permission cross-tabs remain the source for perspective-specific conclusions; this index adds no new viewer-to-owner or permission inference.


The accepted [#394 raw roster-member crosswalk](PLAN07_RAW_ROSTER_MEMBER_CROSSWALK.md) and [#393 raw embedded actor/target/skill crosswalk](PLAN07_RAW_EVENT_ACTOR_TARGET_SKILL_CROSSWALK.md) now close the bounded source-shape/path-to-adapter accounting for those two families. They do not close the wider 192-leaf formula-to-mechanics mapping, skill descriptor semantics, or historical actor/event linkage. The crosswalks use the same accepted sanitized receipt and add no raw values, names, player/account identifiers or Parquet reread.

## Unresolved work and safe next steps

1. Reconcile the 196 formula-path family against the canonical mechanics contracts one field at a time. Mark each path as source-observed, contract-mapped, implemented, tested, or still unknown; do not infer a formula from a field name.
2. The bounded historical roster effect-member comparison is documented in [the raw effect-member shape crosswalk](PLAN07_RAW_EFFECT_MEMBER_SHAPE_CROSSWALK.md): `key/kind/label/turns` correspond to R244's diagnostic allowlist at the field/type-shape level, while the dynamic extra member remains unmapped. Canonical effect identity, ownership, lifecycle and clock mappings remain unresolved.
3. The non-effect roster member path-to-contract accounting is now bounded in [the accepted #394 crosswalk](PLAN07_RAW_ROSTER_MEMBER_CROSSWALK.md): 17 named leaves and one collapsed dynamic member on each side. Remaining gaps are explicit: `advanced_class_slug`, `damage_dealt`, `effect_badge`, `npc_id` and the dynamic member are not promoted into Engine semantics; raw `slot` is not equated with the redacted parent map key.
4. The embedded `new_logs[].details.actor/target/skill` path-to-R246 boundary is now bounded in [the accepted #393 crosswalk](PLAN07_RAW_EVENT_ACTOR_TARGET_SKILL_CROSSWALK.md). The source-family marginals are not an actor/target/event join; source-key identity, cursor continuity, timestamp units, event ordering and viewer/owner binding remain unproven.
5. Reconcile the 448 historical `me.skills[]` descriptors' cost/target/resource fields against R385 and the native skill catalog. These are historical observations, not current authenticated inventory.
6. Use allowlisted enums or shape/count categories for any next distinct-signature aggregate. Unknown/dynamic labels and formula keys remain collapsed; no raw strings, account/player IDs or per-row event sequences are emitted.

## Evidence limits

- This is historical schema/path evidence, not current-client contract proof.
- Snapshot-row denominators are not unique matches, turns, actors, or sessions.
- Nested occurrences may exceed snapshot rows by design.
- Static path names do not establish value semantics, formula correctness, action legality, current ownership, server permission, or source completeness.
- The pinned HTML dumps are static-only and the current sign-in GET remains 403/no-form; no capture route or source-version claim is changed here.
- WPR remains `not_fit_shared_root_ancestry_unverified`; this path index does not establish shared root ancestry or qualification.
- Production submission and activation remain disabled.
