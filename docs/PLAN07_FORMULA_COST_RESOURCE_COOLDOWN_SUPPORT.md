# Plan 07 — skill-cost, advanced-resource and cooldown formula support

**Status:** bounded accounting of 12 historical formula leaves. These paths provide evidence of historical fields and current model consumers, but not a joined skill-cost equation, a complete resource transition tuple on the same event, or an owner-turn cooldown rule.

## Scope and pinned evidence

This crosswalk covers the nine announced cost/resource/cooldown paths plus the three adjacent advanced-resource transition fields required by the maintained replay contract:

- Skill-cost candidates: `skill_cost_base`, `skill_cost_effective`, `skill_cost_multiplier`, `skill_cost_scaled`.
- Resource transition candidates: `resource`, `consumed_before_gain`, `before`, `after`, `max`.
- Other candidates: `free_token_chance`, `cooldown_own_turns`, `solo_rate_multiplier`.

It does not include the separately owned `free_token_proc` path, event/inventory descriptor `d.details.skill.cost` or `d.me.skills.cost`, and does not replace current R245 live descriptor cost/availability checks.

Source: sanitized coverage artifact **16062205698** from run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), parser v1.0.3; manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`. No Parquet reconversion or raw-row inspection was performed. The existing manifest is a sanitized aggregate; actual skill/resource strings and numeric values are not emitted.

Denominators:
- Standalone combat logs: **7,016,751** parent rows; viewer/version context unknown.
- Raw state snapshots: **42,296** parent rows, split **56 player** / **42,240 spectator**.
- Raw embedded events: path-specific parent snapshot rows and nested occurrences are both reported. Nested event occurrences are not unique matches or linked standalone log IDs.

## Per-field path evidence

| Historical path | Standalone log parents / 7,016,751 | Log value-state counts | Raw snapshot parents / 42,296 (player / spectator) | Raw nested occurrences | Boundary classification |
|---|---:|---|---:|---:|---|
| `skill_cost_base` | 1,020,953 | zero 628,675; nonzero 392,278 | 9,393 (11 / 9,382) | 99,434 | Candidate canonical base-cost observation; not joined to a named skill or the separate descriptor cost field. |
| `skill_cost_effective` | 1,020,953 | zero 628,675; nonzero 392,278 | 9,393 (11 / 9,382) | 99,434 | Candidate post-modifier cost observation; no historical equation or event-level link to base/multiplier/scaled is established. |
| `skill_cost_multiplier` | 1,020,953 | nonzero 1,020,953 | 9,393 (11 / 9,382) | 99,434 | Multiplier candidate; the aggregate reveals only nonzero state, not the value or whether it equals the separate 2026-11-06 cohort's multiplier of 1. |
| `skill_cost_scaled` | 1,020,953 | zero 628,675; nonzero 392,278 | 9,393 (11 / 9,382) | 99,434 | Candidate scaled-cost observation; it is not proven equal to effective cost or to the current action's explicit token cost. |
| `resource` | 1,263,460 | nonempty string 1,263,460 | 8,760 (11 / 8,749) | 81,830 | Nonempty string label candidate. The current Engine's `resource` is a numeric meter; its identity is separate (`advancedResourceName`). Do not coerce or equate the historical string with a current meter balance. |
| `consumed_before_gain` | 1,263,460 | zero 969,100; nonzero 294,360 | 8,760 (11 / 8,749) | 81,830 | Numeric zero/nonzero flag candidate. Current replay accepts only boolean or numeric 0/1. The sanitized nonzero bucket does not prove every historical nonzero value was exactly 1. |
| `before` | 1,263,460 | zero 331,427; nonzero 932,033 | 8,760 (11 / 8,749) | 81,830 | Candidate pre-gain resource amount. Generic field name; no same-row tuple join to `resource`, `after`, `max` or `consumed_before_gain` is exposed. |
| `after` | 1,263,460 | nonzero 1,263,460 | 8,760 (11 / 8,749) | 81,830 | Candidate post-gain resource amount; values and relationship to `before` remain unverified. |
| `max` | 1,263,460 | nonzero 1,263,460 | 8,760 (11 / 8,749) | 81,830 | Candidate resource maximum; no same-row equality to current roster `resourceMax` is established. |
| `free_token_chance` | 1,020,953 | zero 1,020,953 | 9,393 (11 / 9,382) | 99,434 | Numeric probability candidate with all observed log states zero. Not the separately owned `free_token_proc` boolean outcome and not evidence that no other free-token mechanism exists. |
| `cooldown_own_turns` | 21,870 | nonzero 21,870 | 1,174 (0 / 1,174) | 1,635 | Narrow spectator-only raw presence. Current live active-skill cooldown evidence uses descriptor fields `cooldownRemaining` / `cooldown_remaining`; this is not a validated mapping. |
| `solo_rate_multiplier` | 21,870 | nonzero 21,870 | 1,174 (0 / 1,174) | 1,635 | Narrow spectator-only raw presence. Mode-specific eligibility and resource scopes are not a rate multiplier; no current consumer or semantic mapping is established. |

### Raw perspective state buckets

For context completeness, the sanitized manifest reports these raw context value-state buckets. They are reproduced as reported, not reinterpreted as an exhaustive decomposition of all nested occurrences:

- The four skill-cost fields: player `skill_cost_base/effective/scaled` state buckets are nonzero 11 / zero 7; spectator buckets are nonzero 9,160 / zero 7,085. For `skill_cost_multiplier`, player nonzero 11 and spectator nonzero 9,382.
- `free_token_chance`: zero on all 11 player and 9,382 spectator parent-context state buckets.
- `resource`: nonempty string on all 11 player and 8,749 spectator parent-context state buckets.
- `consumed_before_gain`: player nonzero 2 / zero 11; spectator nonzero 3,429 / zero 8,749.
- `before`: player nonzero 8 / zero 11; spectator nonzero 7,056 / zero 8,749. `after` and `max` are nonzero on 11 player and 8,749 spectator parent-context state buckets.
- `cooldown_own_turns` and `solo_rate_multiplier`: absent from player-perspective snapshots; spectator nonzero state bucket 1,174 each.

Raw value-state buckets and nested occurrence totals are separate manifest aggregates and do not generally sum to one another. For example, four skill-cost paths have 99,434 nested occurrences but the context value-state buckets sum to a different total. Do not subtract or reconcile these aggregates as though they counted the same unit of observation.

## Separate skill-cost evidence and maintained consumer boundary

### Cost sources remain distinct

1. `data/skill_book.json` defines the current canonical base token cost for 43 named skills. `src/actions/native_action_catalog.js:validateCanonicalSkillTokenCost()` reads this value and rejects a supplied catalog cost that disagrees. Its effective cost is the canonical base cost; the native catalog does not derive it from these historical formula leaves.
2. `data/skill_cost_reference_2026-11-06.json` is a separate historical cohort from capture parts 18–20: **590,876** normalized events, **132,269** skill-cost rows and **12,145** matches. It contains the same 43 skill names as the skill book; for all 43, its cohort summary reports base cost = effective cost = scaled cost and multiplier 1. This is a separate cohort-level reference, not a per-row join to the 1,020,953 `skill_cost_*` formula observations.
3. `src/core/skill_rules.js` loads and deep-freezes the skill book, rider book and cost reference; `getSkill()` returns canonical `cost` and the distinct `costEvidence` record.
4. `runtime/adapters/game_client_action_transport_research245.js` reads current same-response `me.skills.cost` and `me.skills.resource_cost` evidence, preserves source presence/raw type, and refuses modeled fallback costs as live verification for request authority. Existing R250 tests cover absent, null, empty, false, explicit zero and numeric/string zero cases.
5. `src/core/native_transition.js:validateTokenTransition()` consumes an explicit action-level token ledger: cost, gain, max, cost phase, after-action gain phase and gain-only-if-alive. Cost is debited at its declared phase; gain is applied afterwards and can be suppressed on actor death. This is a separate action settlement contract, not an automatic formula mapping from `skill_cost_effective`.

Equal row counts are not a join. In particular, the four formula cost paths each have 1,020,953 rows, as does the historical `d.details.skill.cost` descriptor marginal, but this does not prove they co-occur on the same event or carry the same value/units.

### Advanced-resource transition contract

- `src/core/advanced_resource.js:readAdvancedResource()` reads a numeric meter and reconciles aliases and maxima. An owned `null` or `undefined` resource/max alias is explicit unknown state (`RESOURCE_STATE_UNKNOWN`) and fails closed; only a genuinely absent alias can use the legacy synthetic-caller defaults of 0 / 100. R244 preserves present-null roster observations, so this distinction reaches the Engine rather than being normalized away. The current identity label is carried separately in `advancedResourceName`; current live resource readiness uses exact skill/resource/mode evidence rather than a class-name guess.
- `applyAdvancedResourceAction()` optionally consumes a full meter before an action and applies the established +25 post-action gain, suppressing that gain when the actor dies.
- `applyCapturedAdvancedResourceTransition()` requires `before`, `after`, `max`, and `consumed_before_gain`; it validates the current/max state, requires consumed-before-gain to be boolean or numeric 0/1, verifies the pre-gain amount, and requires the captured after-value to match the capped +25 gain.
- The manifest gives equal path-presence counts for `resource`, `consumed_before_gain`, `before`, `after`, and `max`. That is consistent with a resource-transition family but is not evidence that those five leaves co-occur in every same row or match the current helper's exact state/order. The string label path `resource` is not the current numeric meter field.

### Free-token and cooldown boundaries

- `free_token_chance` is an observed numeric path with zero state on all standalone logs. `free_token_proc` is a separate boolean/proc path accounted for by the effect/proc owner. No probability is inferred from the zero path, and no proc outcome is backfilled from it.
- `src/actions/native_availability_evidence_adapter_r385.js` consumes explicit current live descriptor cooldown/charge evidence (`cooldownRemaining`, `cooldown_remaining`, and charge aliases). It intentionally distinguishes active skill cooldown from passive Oathshield's effect clock. The current `src/core/turn_scheduler.js` does not implement `cooldown_own_turns` as a general formula rule.
- No current Engine calculation maps `solo_rate_multiplier`; exact solo/team readiness rules remain mode- and skill/resource-scoped gates, not a general damage or cost multiplier.

## Regression evidence added

`tests/cost-resource-formula-support.cjs` is registered in `npm run test:smoke`. It verifies:

- All 12 fields survive R246 `rawFormula` / `formulaFieldsPresent`, remain absent from unrelated typed attack/defense/exchange/resolution projections, preserve null/zero/type distinctions, and do not mutate the source payload or receive attack projections on non-attack logs.
- The separate 43-skill cost-reference cohort is internally consistent with the canonical skill-book costs, without using that as a historical formula join.
- Current advanced-resource consumption/gain behavior and complete captured tuple replay; invalid `consumed_before_gain=2` fails before mutation.
- Native action token cost settlement for before-action and after-action phases, post-action gain suppression on actor death, and independent resource-transition settlement after the action resolver.
- An unaffordable token cost rejects before action completion.

These tests exercise current model/helper contracts and raw observation preservation. They are not historical event replay, numeric formula equivalence, live-server authorization or a general solo/cooldown rule.

## Disposition

| Evidence layer | Result for this 12-path slice |
|---|---|
| Historical path accounting | **12 / 12 observed**, with path-specific log parents, raw parent contexts and nested occurrences |
| R246 observation adapter | **12 / 12 raw-preserved**, not promoted into unrelated typed formula fields |
| Canonical and observed skill-cost support | **Separate sources established** (43 current skill-book entries and a 43-name, 132,269-row cohort reference); no formula-path join or value parity |
| Action token/resource lifecycle | **Maintained model support** via explicit token ledgers and advanced-resource transition replay; historical tuple linkage remains unproven |
| Free-token probability | **Unmodeled from this path**; all observed `free_token_chance` log states are zero and the proc outcome is a different field |
| Cooldown / solo multiplier | **Historical observations only**; no supported general mapping from the named fields to the current active-cooldown gate or mode-specific readiness rules |

Continue with the remaining unowned paths in the 192-field mechanics inventory. No production action rule or submission control is changed by this slice.
