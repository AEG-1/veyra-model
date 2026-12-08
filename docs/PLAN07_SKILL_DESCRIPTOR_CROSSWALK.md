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

This crosswalk is a synthesis of existing sanitized aggregates and current maintained contracts. It adds no new Parquet query, raw-row analysis or source implementation. The source path inventory for #252 and Dusk's separate effect/proc crosswalk remain independently open; this document does not claim exhaustive mechanics coverage, live-client parity, class/skill legality, model quality or production qualification.
