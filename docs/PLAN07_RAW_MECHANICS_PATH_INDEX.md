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
| `d.state.me.skills[]` | 56 / 42,296 | 448 skill descriptor objects | 22 | Viewer-perspective skill descriptor schema; see the [accepted #383 skill-descriptor crosswalk](PLAN07_SKILL_DESCRIPTOR_CROSSWALK.md) |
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

## Same-row event signature work

The nested log actor, target and skill path marginals are now supplemented by an aggregate-only same-row signature implementation in [the raw event signature crosswalk](PLAN07_RAW_EVENT_SIGNATURE_CROSSWALK.md). It uses R246's maintained event-kind and `ally/enemy` side enums plus object/presence shapes, while collapsing unknown values and emitting no raw participant, skill, text, timestamp, log-ID or formula values. The report separates event occurrences from per-snapshot rows; it is not a sequence or actor/turn ownership join.

Protected-main analysis workflow [#48235673535](https://github.com/AEG-1/veyra-model/actions/runs/48235673535) completed and uploaded the aggregate same-row signature receipt [16252530872](https://github.com/AEG-1/veyra-model/actions/runs/48235673535/artifacts/16252530872). It records 455,233 nested-event occurrences across 42,296 snapshots and 14 bounded signatures using the R246 event-kind and ally/enemy side allowlists. This proves same-row structural co-occurrence only; it is not event order, actor ownership, viewer-relative direction, mechanics support or current-client semantics. See [the raw event signature crosswalk](PLAN07_RAW_EVENT_SIGNATURE_CROSSWALK.md).

## Current contract/test reconciliation targets

These are the maintained boundaries most directly relevant to the observed source families. The association is a work index, not a blanket assertion that every observed raw path is already mapped or formula-qualified.

| Source family | Maintained boundary | Existing regression/coverage |
|---|---|---|
| Current viewer, turn and same-response team roster | [R244 state adapter](../runtime/adapters/game_client_state_adapter_research244.js) | [Game-client R250 contract](../tests/game-client-action-transport-r250-contract.cjs); [R244 effects field-state](../tests/game-client-effects-field-state.cjs) |
| Historical non-effect roster members | Accepted [#394 raw roster-member crosswalk](PLAN07_RAW_ROSTER_MEMBER_CROSSWALK.md), reconciled to R244/R246/R385/R423 | R250 current-roster/target contract; [advanced-resource alias tests](../tests/advanced-resource-alias-consistency.cjs). 17 named leaves plus one collapsed dynamic member on each side; shape-to-contract mapping only, not actor identity or historical legality |
| Historical viewer skill descriptors and same-response availability | [Accepted #383 448-descriptor crosswalk](PLAN07_SKILL_DESCRIPTOR_CROSSWALK.md); [R244/R420 descriptor binding](../src/actions/current_viewer_skill_descriptor_metadata_r422.js); [R385 availability evidence](../src/actions/native_availability_evidence_adapter_r385.js) | [R250/R420 contract coverage](../tests/game-client-action-transport-r250-contract.cjs); metadata-only members remain traceability evidence, not candidate/formula inputs |
| Target descriptors and native/source roster identity | [R423 current-viewer target provider](../src/actions/current_viewer_target_provider_r423.js) | R423 mapped-identity, complete-roster and missing-bridge fail-closed regressions |
| Embedded event actor, target and skill | Accepted [#393 raw actor/target/skill crosswalk](PLAN07_RAW_EVENT_ACTOR_TARGET_SKILL_CROSSWALK.md), reconciled to R246 | [Live combat stat observation contract](../tests/live-combat-stat-observation-r246-contract.cjs); [Live combat resolution contract](../tests/live-combat-resolution-r246-contract.cjs); R250 target-side/life-state regressions |
| Event-log observation | [R246 log observation adapter](../runtime/adapters/game_client_log_observation_research246.js) | [Live combat stat observation contract](../tests/live-combat-stat-observation-r246-contract.cjs); [Live combat resolution contract](../tests/live-combat-resolution-r246-contract.cjs) |
| Shield/damage and retaliation observations | Existing canonical formula-support helpers | [Shield/damage support](../tests/shield-damage-formula-support.cjs); [retaliation support](../tests/retaliation-formula-support.cjs); [advanced retaliation](../tests/advanced-retaliation-score-formula-support.cjs) |
| Critical, healing/revive and status clocks | Existing canonical formula-support helpers and state gates | [True-critical observation](../tests/true-critical-observation-formula-support.cjs); [healing/revive support](../tests/healing-revive-formula-support.cjs); [stun duration boundary](../tests/stun-duration-boundary.cjs) |
| Skill/effect-specific 5v5 candidate and sibling coverage | Existing R182 / R4xx focused audit tests | Independent sibling audit suites in `tests/`; each retains its explicit Tier 1 / synthetic limits |

The observed raw `me.skills[]` path family appears only on 56 rows, matching the already-established player-perspective marginal; it is absent on 42,240 other raw snapshots. This helps explain why a viewer skill descriptor is not a universal roster field. The accepted [#383 skill-descriptor crosswalk](PLAN07_SKILL_DESCRIPTOR_CROSSWALK.md) maps all 21 observed descriptor members across the 448 objects to the maintained R244/R420/R385/R245 surfaces and the existing R250/R420 regression. Decision-critical same-response fields remain distinct from observation-only metadata; the crosswalk adds no historical ID join, viewer-to-owner inference, or historical legality claim. The existing same-row viewer/permission cross-tabs remain the source for perspective-specific conclusions.


The accepted [#394 raw roster-member crosswalk](PLAN07_RAW_ROSTER_MEMBER_CROSSWALK.md), [#393 raw embedded actor/target/skill crosswalk](PLAN07_RAW_EVENT_ACTOR_TARGET_SKILL_CROSSWALK.md), and [#383 viewer skill-descriptor crosswalk](PLAN07_SKILL_DESCRIPTOR_CROSSWALK.md) now close the bounded source-shape/path-to-adapter accounting for those three families. The #383 work maps the 21 observed `d.state.me.skills[]` members across 448 descriptors to the current adapter/binding/test surfaces, while retaining the distinction between historical observation and current authenticated inventory. These crosswalks do not establish historical value semantics, stable descriptor-ID joins, server legality, or historical actor/event linkage; they reuse accepted sanitized artifacts and add no raw values, names, player/account identifiers or Parquet reread.

## Unresolved work and safe next steps

1. **Documentation path coverage is now bounded:** the 192 named documented paths in the raw embedded formula family (190 scalar leaves plus the two array-valued parents `attack_notes` and `defense_notes`) reconcile exactly once to 15 existing per-path crosswalk documents. Both array-valued parents are type-checked and included in the documentation denominator; the formula object root, two array-item markers and one redacted dynamic-member marker remain outside it. The check verifies documentation membership and field JSON types only. Semantic meaning, event co-occurrence, actor ownership, equations, numeric parity, live-source linkage and implementation support remain independently classified or unknown; do not infer them from a field name or document membership.
2. The bounded historical roster effect-member comparison is documented in [the raw effect-member shape crosswalk](PLAN07_RAW_EFFECT_MEMBER_SHAPE_CROSSWALK.md): `key/kind/label/turns` correspond to R244's diagnostic allowlist at the field/type-shape level, while the dynamic extra member remains unmapped. Canonical effect identity, ownership, lifecycle and clock mappings remain unresolved.
3. The non-effect roster member path-to-contract accounting is now bounded in [the accepted #394 crosswalk](PLAN07_RAW_ROSTER_MEMBER_CROSSWALK.md): 17 named leaves and one collapsed dynamic member on each side. Remaining gaps are explicit: `advanced_class_slug`, `damage_dealt`, `effect_badge`, `npc_id` and the dynamic member are not promoted into Engine semantics; raw `slot` is not equated with the redacted parent map key.
4. The embedded `new_logs[].details.actor/target/skill` path-to-R246 boundary is bounded in [the accepted #393 crosswalk](PLAN07_RAW_EVENT_ACTOR_TARGET_SKILL_CROSSWALK.md). Source-key identity, cursor continuity, timestamp units, event ordering and viewer/owner binding remain unproven. Protected-main scan [#48237786427](https://github.com/AEG-1/veyra-model/actions/runs/48237786427) completed the typed same-match `new_logs[].id` → `logs.d.logId` comparison: 455,233 embedded occurrences yielded 442,178 exactly-one-row candidates, 13,055 no-row, zero ambiguous and 14 joined shape signatures. See the complete [#444 embedded/standalone linkage crosswalk](PLAN07_RAW_EMBEDDED_STANDALONE_LOG_LINKAGE.md). Repeated event occurrences and candidate pairs are separate denominators; this is structural same-match linkage, not event identity, chronology, replay completeness, actor ownership or semantic equivalence.
5. Preserve the outstanding descriptor limits recorded in the [#383 crosswalk](PLAN07_SKILL_DESCRIPTOR_CROSSWALK.md): historical descriptor IDs are not joined to event-descriptor IDs or current authenticated inventory; name matches are not stable identity; historical cost values do not authorize requests; and metadata-only members remain observational. Do not equate historical `full` with `requires_full_resource` or promote metadata to formulas/readiness without new source-backed evidence.
6. Use allowlisted enums or shape/count categories for any next distinct-signature aggregate. Unknown/dynamic labels and formula keys remain collapsed; no raw strings, account/player IDs or per-row event sequences are emitted.

## Turns/raw match-group coverage

The [turns/raw match-group coverage crosswalk](PLAN07_TURNS_RAW_MATCH_GROUP_COVERAGE.md) reports exact-typed `d.matchId` group coverage between the pinned turns and raw families. Protected-main run [#48397025128](https://github.com/AEG-1/veyra-model/actions/runs/48397025128), reusing the accepted Parquet source, completed the corrected v2 viewer-context scan and uploaded [receipt #16331237600](https://github.com/AEG-1/veyra-model/actions/runs/48397025128/artifacts/16331237600): 12,028 shared groups, 18,172 raw-only groups, zero turns-only groups; the shared groups are 14 player-context-only and 12,014 spectator-context-only. Within overlap, 28 player + 24,001 spectator raw snapshots and 672 + 491,848 turns rows reconcile; raw-only groups contain 28 player + 18,239 spectator snapshots. Raw viewer context uses only the accepted same-row `d.state.viewer.is_spectator` boolean (56 false/player; 42,240 true/spectator). This remains group-level coverage only, not turn-to-snapshot row linkage, actor/viewer identity, chronology, cursor semantics or permission evidence.

## Evidence limits

- This is historical schema/path evidence, not current-client contract proof.
- Snapshot-row denominators are not unique matches, turns, actors, or sessions.
- Nested occurrences may exceed snapshot rows by design.
- Static path names do not establish value semantics, formula correctness, action legality, current ownership, server permission, or source completeness.
- The pinned HTML dumps are static-only and the current sign-in GET remains 403/no-form; no capture route or source-version claim is changed here.
- WPR remains `not_fit_shared_root_ancestry_unverified`; this path index does not establish shared root ancestry or qualification.
- Production submission and activation remain disabled.
