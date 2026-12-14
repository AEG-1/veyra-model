# Plan 07 — historical raw roster-member field-to-contract crosswalk

**Status:** bounded aggregate source-path accounting and current-contract mapping; not a per-player join, complete live-client contract or mechanics qualification.

## Input and scope

This increment reuses the accepted aggregate-only raw/misc schema receipt [artifact 16198699041](https://github.com/AEG-1/veyra-model/actions/runs/48128271294) from run #48128271294, derived from pinned corpus run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681). It filters only the receipt's families.raw.field_paths; there is no additional Parquet read or conversion.

Included are the 17 named non-effect leaf members and the one collapsed dynamic member below d.state.teams.{ally,enemy}.players_by_num.{redacted_key}. The parent players_by_num map and roster-object paths are reported separately. The effects[] subtree is excluded because the effect-member crosswalk already maps its bounded shape evidence to R244; viewer me.skills[] is covered by the skill-descriptor crosswalk.

All selected leaf paths have a raw snapshot row denominator of **42,296**, with **42,296 rows present and zero rows absent** on each side. Nested occurrences are a different denominator: the ally roster has **53,305** object occurrences and the enemy roster has **53,263**. Every selected leaf path has the corresponding side's same total number of nested occurrences in this receipt. That equality of aggregate totals does not prove per-object co-occurrence; the raw identifiers/map keys were redacted and no per-object join is available.

## Complete non-effect member shape accounting

| Member | Ally occurrences | Ally value shapes | Enemy occurrences | Enemy value shapes |
|---|---:|---|---:|---|
| advanced_class_name | 53,305 | empty string 6,490; nonempty string 46,815 | 53,263 | empty string 7,137; nonempty string 46,126 |
| advanced_class_slug | 53,305 | empty string 6,490; nonempty string 46,815 | 53,263 | empty string 7,137; nonempty string 46,126 |
| advanced_resource | 53,305 | zero 11,197; positive 42,108 | 53,263 | zero 12,494; positive 40,769 |
| advanced_resource_max | 53,305 | positive 53,305 | 53,263 | positive 53,263 |
| advanced_resource_name | 53,305 | empty string 6,490; nonempty string 46,815 | 53,263 | empty string 7,137; nonempty string 46,126 |
| alive | 53,305 | false 21,008; true 32,297 | 53,263 | false 22,094; true 31,169 |
| damage_dealt | 53,305 | zero 4,639; positive 48,666 | 53,263 | zero 5,734; positive 47,529 |
| effect_badge | 53,305 | empty string 30,465; nonempty string 22,840 | 53,263 | empty string 29,469; nonempty string 23,794 |
| hp | 53,305 | zero 21,008; positive 32,297 | 53,263 | zero 22,094; positive 31,169 |
| hp_max | 53,305 | positive 53,305 | 53,263 | positive 53,263 |
| key | 53,305 | nonempty string 53,305 | 53,263 | nonempty string 53,263 |
| npc_id | 53,305 | zero 53,305 | 53,263 | zero 53,263 |
| role | 53,305 | nonempty string 53,305 | 53,263 | nonempty string 53,263 |
| shield | 53,305 | zero 51,470; positive 1,835 | 53,263 | zero 51,700; positive 1,563 |
| slot | 53,305 | positive 53,305 | 53,263 | positive 53,263 |
| tokens | 53,305 | zero 3,209; positive 50,096 | 53,263 | zero 3,155; positive 50,108 |
| username | 53,305 | nonempty string 53,305 | 53,263 | nonempty string 53,263 |
| {redacted_key} (additional dynamic member) | 53,305 | positive number 53,305 | 53,263 | positive number 53,263 |

No null, malformed-type, negative-number, boolean-false or empty-array/object shape was observed among these selected leaf paths in this pinned receipt. This is a description of these historical aggregate buckets, not an assertion about all client versions or future responses.

## Source-to-contract disposition

| Raw member/path | Maintained source/consumer | Disposition and limit |
|---|---|---|
| key | R244 normalizeClientUnitMap() requires a nonempty raw.key and normalizes unit.key; R246 records it as unitKey; R423 checks the complete same-response roster and native-ID-to-battle-key bridge. | Direct current field mapping. This does not make historical keys public identities or authenticate any participant; keys remain redacted. |
| alive | R244 retains the page-compatible Boolean truthiness projection and records the raw flag state; R423 requires a JSON boolean or exact numeric 0/1 source encoding before using the roster row for target-domain completeness. me.alive is separately required to be a JSON boolean for the controlled viewer. | Direct roster-state mapping, not owner authorization. Truthy strings and noncanonical numeric flags remain unresolved for legal-target completeness. Do not conflate a roster member's alive with authenticated viewer me.alive. |
| hp | R244 validates nonnegative finite hp; R246 records it in the current roster display snapshot; R423 compares native roster HP with R244 and uses HP/life state for living/defeated target filtering. | Direct state observation used in target consistency. It is not a per-exchange damage formula or a durable actor join. |
| hp_max | R244 normalizes hpMax; R246 preserves fields.hpMax. | Direct display/state projection. This path alone does not establish a max-HP damage formula, normalization rule or action legality. |
| shield | R244 exposes an aggregate shield value with shieldObservationScope='current_aggregate_value_not_source_owned_shield_layer_ledger'; R246 copies it into the roster observation. | Aggregate display observation only. It is not a source-owned layer ledger, nor mapped to a shield identity, applier, recipient, duration or expiry. Existing shield formula tests cover canonical layers, not parity with this aggregate member. |
| tokens | R244 normalizes the roster member as a nonnegative number; R246 copies it into the display snapshot. R244's visible button precheck uses separate viewer-level me.tokens, not this historical roster member. | Field projection only; do not treat per-unit roster tokens as the controlled viewer's balance or as a skill-cost/permission signal. |
| advanced_resource / advanced_resource_max | R244 normalizes advancedResource / advancedResourceMax; R246 records both. R385 resource readiness consumes explicit current/max aliases (advancedResource / advanced_resource, advancedResourceMax / advanced_resource_max) only alongside same-decision skill resource-cost/full-resource evidence. src/core/advanced_resource.js validates aliases and rejects conflicts. | Current resource field mapping exists, but historical roster counts do not identify the current controlled actor, an action-time resource state or a universal resource formula. Missing current/max/descriptor inputs remain unknown. |
| advanced_resource_name | R244 normalizes advancedResourceName; R246 records it. src/core/advanced_resource.js reads explicit resource-name aliases for the bounded Inquisitor Zeal owner-turn path. | Name field is mapped; shape alone does not establish which mechanic a resource belongs to. The Zeal consumer is bounded, not a universal resource scheduler. |
| advanced_class_name | R244 normalizes advancedClassName; R246 copies it to the current roster display snapshot. | Presentation/class-label metadata. It does not prove class identity, a complete loadout or legal skill inventory. |
| advanced_class_slug | R246 preserves advancedClassSlug; R244 snapshots the same own-data field into normalized `advancedClassSlug`, records `sourceFieldStates.advanced_class_slug`, and carries valid string values into Native roster metadata. | Public class-label metadata only. It does not replace the existing `advanced_class_name`/role class field, identify a complete loadout, or authorize a skill/candidate/action rule. Missing, null and malformed values remain distinct; only exact source strings are projected. |
| role | R244 normalizes role; R246 copies it to the display snapshot. | Presentation metadata only. It is not viewer.is_party_leader, a server permission, a controlled-actor identity or a class authorization signal. |
| username | R244 normalizes username; R246 copies it to the display snapshot. | Presentation/PII-bearing metadata. No username values are retained and it is never treated as an authenticated account or actor key. |
| slot | R244 and R246 derive normalized slot from the parent players_by_num object-map key (Object.entries(...).map(([slot, raw]) => ...)). They do not read/validate the separate numeric raw.slot member. | Two distinct source representations are present: a redacted dynamic map key and a numeric slot leaf. Their equality is not proved by this aggregate receipt; do not conflate them. The R250 regression injects both a conflicting numeric raw.slot and an object-valued malformed raw.slot, then asserts native position and actor-key mapping still derive from the parent map key. This guards the current adapter boundary; it does not establish historical source equivalence. |
| damage_dealt | Not projected as a roster member by R244 or R246's roster-state field map. R246's targetDamageDealt / selfDamageDealt are separate per-exchange formula paths. | Observed but unmapped in the roster contract. Do not join it to event formula damage or infer a cumulative-stat definition. |
| effect_badge | Not projected by R244's normalized effect array or its diagnostic per-member allowlist. The separate effects[] member family is crosswalked in PLAN07_RAW_EFFECT_MEMBER_SHAPE_CROSSWALK.md. | Separate badge/presentation path; not the same as an effect object, effect identity or lifecycle state. |
| npc_id | No maintained consumer was found in the R244/R246 roster field mapping or reviewed target/resource contracts. | Observed but unmapped. All-zero numeric shape is not evidence that the field is false, absent or that all roster entries are human-controlled. |
| {redacted_key} (additional dynamic member) | No static name is available in the sanitized receipt. | Unresolved; no inference from numeric positivity. It is not assumed to be value, a resource, a slot, an identity or a formula input. |

### Important distinctions retained

- players_by_num.{redacted_key} is the redacted parent map-entry key. Its value is a roster object. The nested .slot leaf is a separate numeric field and has not been reconciled to that hidden key.
- tokens_max is not an observed path in this accepted raw-family inventory. R244's optional tokensMax remains unknown when the current same-response field is absent; no maximum is inferred from tokens.
- R244's shield is explicitly an aggregate display observation, not a source-owned shield-layer ledger. Neither zero nor positive values map a layer or clock.
- R246's normalizeRosterState() marks this surface as current_roster_display_snapshot. It is an observation adapter; its fields are not automatically persistent combat stats or engine rule inputs.
- Player/spectator perspective and owner/account binding for these raw snapshots are not established here. No per-unit names, roster keys, map keys, account IDs, actor IDs or joins are emitted.

## Reproducibility and limits

The receipt-only analyzer filters the accepted sanitized JSON inventory for the two roster prefixes, requires all 17 named leaf paths and the single collapsed dynamic member on each side, reconciles row/occurrence/type/shape totals, and excludes the already-crosswalked effects subtree. The existing one-download Actions job generates the raw/misc receipt first; this analyzer consumes that JSON receipt and uploads a minimized machine-readable roster-member artifact. It does not read Parquet again.

Path/type/shape evidence is not mechanic support. No chronology, owner/actor mapping, viewer authorization, action permission, target legality, damage formula, effect lifecycle or source-version equivalence is inferred. Unmapped fields remain unknown and are not introduced into the Engine.

Relevant regression surfaces include tests/game-client-action-transport-r250-contract.cjs (R244/R423 current roster/target binding), tests/live-combat-stat-observation-r246-contract.cjs (R246 observation projection), and tests/advanced-resource-alias-consistency.cjs / tests/cost-resource-formula-support.cjs (explicit resource aliases and cost support). These tests establish their maintained adapter/helper contracts, not parity with every historical roster row.
