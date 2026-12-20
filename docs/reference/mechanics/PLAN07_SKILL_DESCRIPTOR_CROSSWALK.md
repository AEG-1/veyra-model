# Plan 07 — historical skill-descriptor and inventory crosswalk

**Status:** bounded evidence-to-contract mapping; not a current-client legality proof, complete mechanics census or model qualification.

**Repository source snapshot:** `main` at `f3ccb194536d88bca7c784517a6458039048e1cc`.

## Inputs and provenance

This crosswalk consolidates already-published sanitized outputs; it does not re-read or reconvert the Parquet corpus.

- Source/conversion run: [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), converter v1.0.3.
- Coverage manifest: artifact `16062205698` (the Actions artifact is the source for the path/family row denominators and context classifications).
- Sanitized source-content review: artifact `16086910996`, 190,577 bytes, SHA-256 `6bd9e985448b8ef036ef4fbdefd9c8e04b9ef3e1079133562409dc7a299720ec`.
- Canonical source archive identity from `work/CURRENT_ENGINE.json`: SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`.

The sanitized source-content review is described in [#252's published evidence note](https://github.com/AEG-1/veyra-model/issues/252#issuecomment-7504275161). The raw/player-vs-spectator context stratification is described in [the cross-family correction](https://github.com/AEG-1/veyra-model/issues/252#issuecomment-7504788337). Counts below retain their original family/descriptor denominators; descriptor occurrences, snapshot rows and distinct names are not interchangeable.

## Historical descriptor inventory

| Historical path | Family denominator and observed presence | Descriptor/name and type-state summary | Interpretation limit |
|---|---|---|---|
| `d.details.skill` | 7,016,751 combat-log rows; present on 2,284,413 rows | 2,284,413 descriptor objects; 43 unique names, all matching the 43 name-only reference definitions in `data/skill_book.json`. Descriptor `id` and `cost` each occur on 1,020,953 descriptors. Numeric IDs: negative 217,083 / zero 628,675 / positive 175,195. Costs: zero 628,675 / positive 392,278. | Name-only reference match; numeric event-descriptor IDs are not mapped to current-viewer inventory IDs. Cost does not establish current token/resource meaning. |
| `d.derived.skill` | 7,016,751 combat-log rows; string field present on 1,557,675 | 40 unique names matching the reference-name set | Separate derived string path, not the same object or identity as `d.details.skill`. |
| `d.details.source_skill` | 7,016,751 combat-log rows; present on 3,313 | One unique known name | Sparse event annotation; not proof of a source actor, legal action or current inventory. |
| `d.state.new_logs[].details.skill` | 42,296 raw snapshot rows; nested descriptor present on 9,393 | 181,264 descriptor objects; 43 unique names. Nested `id` and `cost` each occur on 99,434 descriptors. IDs: negative 40,988 / zero 45,044 / positive 13,402. Costs: zero 45,044 / positive 54,390. | Embedded event descriptors retain the same identity caveat as combat logs; their occurrence counts are not raw snapshot-row counts. |
| `d.me.skills` | 492,520 turn rows; array present on all rows | 491,848 empty / 672 nonempty; 5,376 descriptors across 8 unique names. Descriptor IDs and targets are nonempty strings. Costs: positive 4,704 / zero 672. Separate `full` flag: false 4,704 / true 672. | Turn-row perspective is unknown. Marginal `myTurn`, alive and skill-inventory counts are not a same-row eligibility cross-tab. |
| `d.skills` | 29,756 match-summary rows; array present on all rows | 29,715 empty / 41 nonempty; 328 descriptors across 8 unique names. IDs are nonempty strings. Costs: positive 287 / zero 41. Separate `full` flag: false 287 / true 41. | Summary descriptors are aggregate match-summary content, not necessarily an actor's decision-time inventory. |
| `d.state.me.skills` | 42,296 raw snapshot rows; array present on all rows | 42,240 empty / 56 nonempty; 448 descriptors across 8 unique names. IDs are nonempty strings. Costs: positive 392 / zero 56. | Context-stratified raw snapshots show all 56 player-perspective rows have nonempty `me.skills`, while all 42,240 spectator rows have empty `me.skills`; this does not identify the account owner or establish a turn. |

For `d.details.skill`, `d.derived.skill` and `d.details.source_skill`, the denominator is combat-log rows (7,016,751). For nested raw-log descriptors, the denominator is raw snapshot rows (42,296), while the 181,264 count is nested descriptor objects. For turn, match and raw actor inventory arrays, descriptor counts are distinct from row counts. Do not sum counts across these families or infer a cross-family join: the sanitized artifact does not publish the underlying IDs or a join receipt.

## Maintained source and contract surfaces

| Surface | What is implemented | What the historical fields do not prove |
|---|---|---|
| `data/skill_book.json` | 43 named reference definitions, 12 class kits and 87 class-skill memberships. Supplies base costs, multipliers, family/kind and ultimate flags. Its own source note says Revive membership for Cleric/Saint/Inquisitor is capture-audited; other class-kit cells remain reference data unless separately audited. | The 43-name match is not proof that every historical descriptor ID, cost, class kit or skill availability maps to this table. |
| `data/skill_riders.json` | 20 named skill-rider entries. Its policy wires only deterministic riders with explicit numeric rules; unknown proc eligibility is not guessed. | A historical descriptor name does not establish a rider trigger, numeric value, eligibility or event association. |
| `src/core/skill_rules.js` | Deep-freezes the canonical skill/rider/cost inputs; `getSkill`, `classesForSkill` and `barRules` expose the modeled rule surface. | A name lookup or the generic fallback returned for an unknown name is not, by itself, legal-action evidence. The action catalog performs a separate canonical-cost check and fails when a name has no fixed canonical cost. |
| `src/actions/current_viewer_skill_descriptor_metadata_r422.js` | Normalizes known descriptor metadata (numeric/text/boolean fields, allowed modes, icon and advanced fields), records the source fields present, and preserves the JSON `rawDescriptor`. | Metadata is observational; it does not override native formulas, costs, targeting or availability. Historical `full` is not proven equivalent to `requires_full_resource`. |
| `runtime/adapters/game_client_state_adapter_research244.js` | Normalizes the current response's `me.skills` array, records field presence and descriptor metadata, rejects duplicate client skill IDs, and exposes a current-viewer inventory provider only when viewer/actor/turn bindings match. Duplicate display names cannot be projected into its name-only native inventory. | This is a modeled current-response contract, not proof that the historical turn/match/raw rows came from the same authenticated viewer or same game version. |
| `runtime/adapters/game_client_action_transport_research245.js` | Resolves the selected native skill to exactly one live `payload.me.skills` row by name, requires its nonempty live descriptor ID, rejects duplicate IDs/names, verifies observed token/resource cost fields and token-cost agreement, then checks target type and live roster binding before building a request. | The historical numeric `d.details.skill.id` values are not used as current request IDs. Historical cost buckets do not authorize a request; only the exact current response is checked. |
| `docs/ENGINE_AND_SOURCE_CONTRACT.md` | Defines `me.skills` as the current viewer/controlled actor's private inventory in a player-side state; spectator `me.skills` belongs to the spectator and must not be reinterpreted as a participant inventory. | Neither `myTurn` marginals nor empty spectator inventory prove another participant's private inventory or action authority. |

## Current raw `d.state.me.skills[]` member-to-contract crosswalk

The accepted aggregate-only raw/misc schema receipt `16198699041` reports the current-viewer skill array on all 42,296 raw snapshots, but with 42,240 empty arrays and 56 nonempty player-perspective arrays. Those 56 rows contain 448 nested descriptor objects across eight name-only historical skill labels. All 21 observed descriptor leaf paths below are present in 56 snapshot rows (42,240 absent); nested occurrence counts are not snapshot rows or unique descriptors beyond this artifact's object accounting.

| Observed member | Nested occurrences / observed shape | Maintained projection | Classification and limit |
|---|---:|---|---|
| `id` | 448 nonempty strings | R244 `id` / `sourceFieldsPresent.id`; R420 binding identity; R245 exact live descriptor-ID check | Decision-critical inventory identity in the current-response contract; historical string IDs are not joined to event numeric IDs |
| `name` | 448 nonempty strings | R244 `name`; R420 binding name; R245 selected-skill resolution | Decision-critical lookup key in the maintained path; historical names are name-only observations, not authenticated loadout proof |
| `target` | 448 nonempty strings | R244 `targetType`; R420 typed `targetType`; R423 uses the current descriptor with the complete same-response roster | Decision-critical target-kind input; historical strings do not prove target semantics or server acceptance |
| `cost` | 448 numbers (392 positive, 56 zero) | R244 `tokenCost` plus `costEvidence` / field-presence; R245 strict live token-cost and canonical-cost checks | Decision-critical token-cost input in the modeled current-response contract; historical numeric values do not establish a universal event-cost formula |
| `resource_cost` | 224 numbers (56 positive, 168 zero) | R244 `resourceCost` plus field-presence; R420 `descriptorResourceCost`; R385 current-viewer resource-readiness gate | Decision-critical only when explicit and bound to the same response; absent remains unknown and cannot be replaced by a guessed cost |
| `requires_full_resource` | 224 numbers (56 positive, 168 zero) | R244 `requiresFullResource`; R420 typed boolean; R385 full-resource readiness gate | Decision-critical only after explicit 0/1 normalization and same-response actor-resource binding; historical numeric flag alone does not prove semantics across versions |
| `advanced_skill_id` | 224 positive numbers | R244 `advancedSkillId` / `isAdvanced`; R420 `advancedSkillId` | Inventory/display classification metadata; not a stable mapping to canonical skill IDs, loadout legality or a readiness gate |
| `skill_numeric_id` | 448 numbers (280 negative, 56 zero, 112 positive) | R420 `skillNumericId` and raw descriptor | Observation-only numeric metadata; no crosswalk to string inventory `id` or event `details.skill.id` |
| `type` | 448 nonempty strings | R420 `descriptorType` and raw descriptor | Observation-only descriptor classification; does not replace canonical native action kind or prove mechanics |
| `effect_id` | 448 numbers (336 zero, 112 positive) | R420 `effectId` and raw descriptor | Observation-only reference; no effect-registry identity or application semantics inferred |
| `rate` | 448 numbers (336 zero, 112 positive) | R420 `rate` and raw descriptor | Observation-only numeric metadata; not interpreted as a proc probability, multiplier or formula |
| `flat_bonus` | 448 numbers, all zero | R420 `flatBonus` and raw descriptor | Observation-only numeric metadata; no effect on native formulas or candidate scoring |
| `cost_base` | 448 numbers (56 zero, 392 positive) | R420 `costBase` and raw descriptor | Observation-only cost metadata; not used as the action token/resource cost |
| `cost_scaled` | 448 numbers (56 zero, 392 positive) | R420 `costScaled` and raw descriptor | Observation-only cost metadata; no scale equation inferred |
| `cost_multiplier` | 448 positive numbers | R420 `costMultiplier` and raw descriptor | Observation-only multiplier metadata; not applied to current token/resource costs |
| `free_token_chance` | 448 numbers, all zero | R420 `freeTokenChance` and raw descriptor | Observation-only metadata; zero observations do not establish a numeric probability or chance rule |
| `advanced_class_id` | 224 positive numbers | R420 `advancedClassId` and raw descriptor | Observation-only class metadata; not a class-ID registry or identity binding |
| `advanced_effect_key` | 224 nonempty strings | R420 `advancedEffectKey` and raw descriptor | Observation-only effect-key metadata; no owner, lifecycle or effect-rule mapping inferred |
| `advanced_effect_json` | 224 nonempty strings | R420 `advancedEffectJson` and raw descriptor | Preserved JSON string metadata; the adapter does not execute or infer rules from its contents |
| `damage_mult` | 224 positive numbers | R420 `damageMultiplier` and raw descriptor | Observation-only numeric metadata; not injected into deterministic combat math or treated as server formula evidence |
| `icon` | 448 nonempty strings | R420 `icon` and raw descriptor | Presentation metadata only; not action identity, legality or mechanics evidence |

R244 deliberately exposes a smaller normalized skill object for inventory and current action construction. R420 normalizes the additional descriptor members into `descriptorMetadata`, records the complete sorted `sourceFieldsPresent` member list, and preserves `rawDescriptor` as JSON. R422 v2 additionally preserves the wire-knownness of cooldown, charge and `available` descriptors in `readinessSourceStates` (absent, inherited, aliases, null, undefined, empty string, primitive wire type, or numeric-string class); the live candidate presentation carries that label without treating these fields as legality predicates or policy inputs. The R824 controlled-actor belief projection accepts this schema, publishes the same label as `sourceWireState` on its per-skill feature rows, and includes it in world knownness digests. Those feature rows remain `decisionEligible: false`. R245 creates the descriptor binding from that exact normalized same-response `me.skills` state; R385/R423 consume only the relevant resource/target/identity evidence. The other metadata fields are preserved for traceability, not silently promoted into native formulas or eligibility.

The focused R250/R420 regression uses an explicit synthetic rich descriptor to assert that all 21 observed keys survive the maintained binding, the decision-critical typed values are projected, and explicit zero values remain zero. It does not assert that any metadata-only field changes legal candidates. The player-perspective/spectator distinction above remains historical cohort evidence only: it does not identify an owner, prove that the viewer was on turn, or reveal teammate/opponent private skills. Current inventory authority still comes from the exact authenticated viewer response, and the action endpoint remains the final acceptance authority.
## Supplemental current-page observation — owner-supplied manual GET-only receipt

An owner-supplied sanitized DevTools observation was posted on 2026-12-08 in [issue #329](https://github.com/AEG-1/veyra-model/issues/329#issuecomment-7527176800). Its declared scope is `manual_logged_in_browser_devtools_get_only`; the report records successful logged-in lobby and battle page GETs and a parseable HTTP 200 `pvp_battle_state.php` JSON response. This is a supplemental manual observation, not output from the approved protected-main capture workflow.

The report explicitly names these current-response `me.skills[]` descriptor members:

| Explicit path | Reported shape | Bounded observation |
|---|---|---|
| `id` | string | Present in the sanitized shape sample; no identifier value retained |
| `name` | string | Present in the sanitized shape sample; no skill-name value retained |
| `type` | string | Present as a descriptor field; no skill semantics inferred |
| `target` | string | Present as a descriptor field; no target-rule semantics inferred |
| `cost` | number; explicit-zero and nonzero classes | Both numeric classes occur in the sanitized sample; no exact cost values retained |
| `resource_cost` | number; explicit-zero and nonzero classes | Both numeric classes occur in the sanitized sample; no exact resource-cost values retained |

The same response shape report includes `me.user_id` and `turn.user_id` as numeric fields, `turn.side` as a string, roster `effects[]`, and `new_logs[]` with nested skill/target/actor-like objects. A single external JavaScript asset is fingerprinted (2,819 bytes; SHA-256 `2549ee5fc8e3143025cd77fd042efc02b5e5ffd3f5d62007114dad175b5ab9d1`); boolean inline-script signals are lexical source observations, not proof of executed behavior or server permission. The report confirms raw HTML, inline script bodies, response bodies, cookies, authorization headers, CSRF values, request bodies, HAR, screenshots, source excerpts, external paths and account/match identifiers were not retained.

**Unknown remains unknown:** generic `$.me.skills[].*:number` and `$.me.skills[].*:string` paths hide field names. This report does not explicitly identify `requires_full_resource`, `advanced_skill_id`, `skill_numeric_id` or the advanced effect/cost metadata; no presence or absence is inferred for those keys. It also contains no retained account/turn values, so it cannot establish same-account own-turn binding, a legal candidate set, team-leader/server permission, action request acceptance or a current skill-loadout identity.

**Release boundary:** this manual receipt is not a `verified` collector record or a `verified_alternative` under `scripts/build-release.js`. It does not include the required approved capture scope, authenticated sign-in attempt/success, pre-auth lobby probe, full read-only security counters (including the single validated sign-in POST), owner-approval reference, immutable source identity and matching source SHA. Because the manual observation deliberately stayed GET-only, those missing fields must not be fabricated. Use it only as supplemental current-page shape evidence; it does not replace the approved capture or satisfy Plan §10's current-client evidence item.

## Existing regression and qualification evidence

- `tests/game-client-action-transport-r250-contract.cjs` covers exact live skill-ID/name resolution, duplicate ID and duplicate-name rejection, missing/null/empty/false cost fallbacks that block request construction, explicit zero cost, malformed cost and canonical/live cost mismatch, plus target side/life checks. It tests the current adapter/transport contract; it does not validate a historical row against a live server.
- `tests/offline-action-domain-matrix-r509.cjs` independently checks 174 class × skill × mode rows (12 class names × reference membership rows × two modes). Six rows are capture-audited Revive membership across Cleric/Saint/Inquisitor; 168 remain reference-only. Actor loadout authentication is false, qualification eligibility is false, and the matrix has zero `complete` rows.
- `tests/offline-actor-loadout-manifest-r510.cjs` verifies Tier 1 synthetic actor-bound loadout assumptions and digest binding. Synthetic manifests are not authenticated player inventories or Tier 0 evidence.

## Required distinctions and disposition

1. **Event descriptor IDs and inventory IDs are different fields and identity domains.** Log/nested-log `d.details.skill.id` is summarized as numeric negative/zero/positive values; turn/match/raw `me.skills[].id` is summarized as a nonempty string. No ID crosswalk is available.
2. **Names are a lossy bridge.** The 43 known names are a name-only comparison against the reference skill book. `d.derived.skill` is a separate string path. Neither provides a stable ID mapping or proves current loadout.
3. **Cost is not a single shared semantic.** Historical event descriptor cost, snapshot descriptor cost, canonical base token cost and live request token/resource costs are kept separate. `full` is a historical field flag; no equivalence with a current resource gate is established.
4. **Perspective remains family-specific.** The 56 player-perspective raw rows have nonempty `d.state.me.skills`; the 42,240 spectator rows have empty inventory. Turn snapshots remain perspective-unknown, and match summaries are not actor-bound here.
5. **Class-kit evidence remains bounded.** The 174-row matrix leaves 168 reference-only rows; no actor loadout is authenticated. Do not treat `skill_book.json` class kits or historical name presence as current server legality.
6. **Unknown descriptors remain fail-closed at request construction.** The canonical action catalog validates that a selected skill has a fixed nonnegative integer token cost in `skill_book.json`; R245 separately requires an exact live descriptor and verified cost. No synthetic or historical aggregate is substituted for those checks.

This initial crosswalk synthesizes existing sanitized aggregates and current maintained contracts. The broader #252 mechanic-bearing path/signature inventory and Dusk's separate effect/proc coverage remain open; this document does not claim exhaustive mechanics coverage, live-client parity, class/skill legality, model quality or production qualification.

## Supplemental 25-candidate skill-like path census

This supplement expands the seven mapped paths above using the already-published sanitized source-content review from source run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), parser v1.0.3. The downloaded review JSON is 190,577 bytes with SHA-256 `6bd9e985448b8ef036ef4fbdefd9c8e04b9ef3e1079133562409dc7a299720ec`. Its privacy receipt states that raw skill IDs and names are not emitted. No Parquet rows were inspected, no input was reconverted, and no raw values were reproduced for this supplement.

The source-content review enumerates **25 candidate paths** across the logs (7,016,751 rows), matches (29,756), raw snapshots (42,296), turns (492,520) and misc (7) families. Eight candidates have nonzero path observations. Seven are the typed skill/descriptor or inventory paths already mapped in this crosswalk; the eighth, `d.skill`, is only a single unclassified misc object. The other 17 candidates have zero path observations in every reviewed family.

### Nonzero candidates

| Candidate path | Family denominator; rows with path | Entry/descriptor count and observed shape | Bounded interpretation |
|---|---:|---|---|
| `d.details.skill` | logs: 2,284,413 / 7,016,751 | 2,284,413 objects; 43 name-only known names. `name` present on all objects. `id` and `cost` each present on 1,020,953; numeric ID states: 217,083 negative / 628,675 zero / 175,195 positive; cost states: 628,675 zero / 392,278 positive. | Event descriptor observations; numeric event IDs and costs are not current inventory IDs or verified current token/resource semantics. |
| `d.derived.skill` | logs: 1,557,675 / 7,016,751 | 1,557,675 scalar strings; 40 name-only known names. | Derived string label, not a descriptor object or stable ID. |
| `d.details.source_skill` | logs: 3,313 / 7,016,751 | 3,313 scalar strings; one name-only known name. | Sparse source-skill annotation; it does not prove an actor, legal action or inventory. |
| `d.me.skills` | turns: array on 492,520 / 492,520 | 491,848 empty arrays / 672 nonempty; 5,376 descriptor objects across 8 name-only known names. ID, name, target, cost and `full` present on all 5,376 objects; IDs are nonempty strings; cost 4,704 positive / 672 zero; `full` false 4,704 / true 672. | Turn perspective remains unknown. The descriptor totals and the marginal turn fields do not establish a same-row authenticated actor/current-turn join. |
| `d.skills` | matches: array on 29,756 / 29,756 | 29,715 empty / 41 nonempty; 328 descriptor objects across 8 name-only known names. ID, name, target, cost and `full` present on all objects; IDs are nonempty strings; cost 287 positive / 41 zero; `full` false 287 / true 41. | Match-summary inventory-like content is not bound here to a particular actor or decision-time loadout. |
| `d.state.me.skills` | raw: array on 42,296 / 42,296 | 42,240 empty / 56 nonempty; 448 descriptor objects across 8 name-only known names. ID, name, target and cost present on all objects; IDs are nonempty strings; cost 392 positive / 56 zero. | The already-published raw-context split places all 56 nonempty arrays in player-perspective snapshots and all 42,240 empty arrays in spectator snapshots. This still does not identify an account owner or prove turn ownership. |
| `d.state.new_logs[].details.skill` | raw: 9,393 / 42,296 parent snapshot rows | 181,264 nested descriptor objects across 43 name-only known names; `name` on all objects. `id` and `cost` each on 99,434 objects; IDs: 40,988 negative / 45,044 zero / 13,402 positive; costs: 45,044 zero / 54,390 positive. | Nested event descriptor counts are not raw parent-row counts. Identity and cost caveats match the combat-log descriptor path. |
| `d.skill` | misc: 1 / 7 | One object at this path; no recognized `name`, `id`, `cost` or `target` field was counted. | **Unclassified object only.** The path name and object shape are insufficient to call this a skill descriptor or mechanics observation. |

The seven mapped paths above are the same seven covered in the main crosswalk tables; this supplement adds a complete candidate-path accounting view, not another semantic mapping. Name matches remain explicitly name-only. Do not merge the repeated 43-name or 8-name sets into ID identities, class availability, current legality or a cross-family actor join.

### Candidates with no observed path rows

For each path below, the sanitized review reports `rowsWithPath=0` and `descriptorCount=0` in every reviewed family (logs, matches, raw, turns and misc):

| Candidate path | Candidate family surface |
|---|---|
| `d.derived.skills` | logs / derived |
| `d.derived.source_skill` | logs / derived |
| `d.details.skills` | logs / details |
| `d.new_logs[].details.skill` | logs / nested new-log details |
| `d.new_logs[].details.skills` | logs / nested new-log details |
| `d.players[].skills` | logs / player array |
| `d.roster{}.skills` | logs / roster map |
| `d.state.new_logs[].details.skills` | raw / nested snapshot log details |
| `d.state.new_logs[].skill` | raw / nested snapshot log |
| `d.state.players[].skills` | raw / player array |
| `d.state.roster{}.skills` | raw / roster map |
| `d.state.skill` | raw / state scalar/object candidate |
| `d.state.skills` | raw / state collection candidate |
| `d.state.teams.ally.players_by_num{}.skills` | raw / ally roster entry |
| `d.state.teams.enemy.players_by_num{}.skills` | raw / enemy roster entry |
| `d.teams.ally.players_by_num{}.skills` | logs / ally roster entry |
| `d.teams.enemy.players_by_num{}.skills` | logs / enemy roster entry |

Zero means not observed at these enumerated candidate paths in the inspected family aggregates. It does not prove that no other unenumerated skill-bearing path exists, nor that a path could not occur in another source version or capture context.

### Census disposition

- **25** enumerated candidate paths: **8** with a nonzero observation, **17** with no observed path rows.
- Of the eight nonzero candidates, **7** are skill-related paths already mapped above and **1** is the unclassified misc `d.skill` object.
- The row denominator is family-specific; array parent rows, nested descriptor occurrences and scalar string occurrences are separate measures and must not be summed together.
- The source review's 43- and 8-name comparisons are reference-name observations only. Numeric event descriptor IDs, string inventory IDs, costs and the historical `full` flag remain different evidence domains.
- No source semantics, actor linkage, action legality, formula equivalence, class-kit completeness or server acceptance is inferred from these counts. Existing R244/R245 exact current-response gates and the production submission lock remain unchanged.

**Reproducibility check performed on the downloaded review JSON:** SHA-256 and byte size matched the published issue/PR provenance; assertions confirmed 25 candidate paths, 8 with nonzero rows, 17 with zero rows across all five families, and the stated family denominators. The supplement is documentation-only; it adds no registry, runtime logic, new data scan or generated output.
