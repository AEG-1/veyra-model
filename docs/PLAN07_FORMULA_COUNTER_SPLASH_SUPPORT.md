# Plan 07 — auxiliary counter and splash damage formula support

**Status:** bounded five-path crosswalk of the pinned historical formula inventory. This is a field-presence and current-helper support review, not historical event linkage, arithmetic parity, activation evidence, or proof of server acceptance.

## Scope and source

This review covers exactly:

- `balanced_damage_base`
- `counter_multiplier`
- `splash_damage_base`
- `splash_damage_input`
- `splash_ratio`

These five literal paths are outside the merged 43-field actor-attack/target-defense/exchange map, 31-field resolution map, 10-field post-multiplier stage map, six-field armor-penetration map, 13-field Heal/Revive map, 11-field shield/damage map, Dusk's 17-field effect/proc/duration/tick crosswalk, and the active 12-field resource-transition slice. No source or runtime code was changed.

The only historical evidence used here is sanitized coverage artifact **16062205698** from workflow run [#47816824681](https://github.com/Aeg-1/veyra-model/actions/runs/47816824681), parser v1.0.3, source archive SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`, manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`, report SHA-256 `89bf6f90a07aa06960ae8ab90e6f4644fbf7a4ef6098b712967c7108431812f1`, and coverage-ZIP SHA-256 `3cc108229be7820ee59d0f57f4e551586c0316bbcca1a14a723481494bc4ee5f`.

No raw formula values, names, account/player IDs, match identifiers, or event bodies are reproduced. The log denominator is **7,016,751** standalone log rows. The raw-parent denominator is **42,296** snapshots split into **56 player** and **42,240 spectator** parents. Nested occurrence counts are kept distinct from parent rows.

## Field-level presence

| Historical formula leaf | Standalone log rows present | Present-value states | Raw parent rows present (player / spectator) | Nested occurrences |
|---|---:|---|---:|---:|
| `balanced_damage_base` | 5,363 | nonzero number: 5,363 | 258 (1 / 257) | 728 |
| `counter_multiplier` | 5,363 | nonzero number: 5,363 | 258 (1 / 257) | 728 |
| `splash_damage_base` | 3,313 | nonzero number: 3,313 | 56 (2 / 54) | 274 |
| `splash_damage_input` | 3,313 | nonzero number: 3,313 | 56 (2 / 54) | 274 |
| `splash_ratio` | 3,313 | nonzero number: 3,313 | 56 (2 / 54) | 274 |

These are marginal path counts only. Equal marginals do **not** prove that fields co-occur in the same row, event, action, actor, match, or version. Nested log occurrences are not raw-parent counts. The 56/258 parent totals are not actor ownership or source attribution: player/spectator is the capture perspective of the parent snapshot, not a joined event role. No numeric formula values or row-level joins were accessed for this review.

## Current implementation boundaries

### Mirror Aegis counter

`src/core/effects.js` `mirrorAegisCounter()` requires an explicit own data-property `counterMultiplier` (finite, nonnegative number); the previous silent default of 10 has been removed because that value is not established by the historical path inventory. The separate `outgoingMultiplier`, `targetDamageTakenMultiplier`, and `globalDamageMultiplier` inputs retain their declared helper defaults of 1, 1, and 0.5. The helper uses effect-specific decimal fraction arithmetic and round-half-up before passing the resulting input to `applyDamage()`.

The synthetic contract `tests/independent-sibling-audit-mirror-aegis-r182-r542.cjs` checks the explicit helper boundary, including 5.5 half-up and scaled cases, zero as a valid no-op factor, and missing/undefined/inherited/accessor/malformed counter-multiplier refusal before target mutation. It explicitly does **not** establish Engine attack-path integration, trigger probability, activation, automatic target selection, or historical path equivalence. The historical `balanced_damage_base` and `counter_multiplier` remain **candidate helper-input analogues only**; same-object co-occurrence does not establish actor/event identity or arithmetic parity, and the observed positive-integer path shape does not prove that 10 is the historical multiplier.

### Fireball splash

`data/skill_riders.json` records Fireball's current `splashRate` as 0.1. In `src/core/engine.js`, the Fireball rider is applied only when the primary attack was not evaded and the primary post-critical target damage is positive; the configured `riders.splashRate` is passed directly to `fireballSplash()`. The helper requires an explicit finite nonnegative rate, applies that rate to the primary post-critical amount for each living secondary target, and treats zero as a no-op. The Engine excludes the primary target and ally side when building the secondary-target set.

The existing synthetic contract `tests/independent-sibling-audit-fireball-r182-r541.cjs` verifies this current modeled lane: three secondary living enemies are hit, the primary and allies are excluded, dead targets are skipped, and evasion suppresses splash. This test is Tier 1 synthetic evidence, not authenticated historical replay.

The historical `splash_ratio` remains a **candidate rate input**; `splash_damage_base` and `splash_damage_input` remain **candidate stage/input observations**. The current Engine rate comes from the maintained Fireball rider catalog (`splashRate: 0.1`), not from those historical fields. There is no source-linked event join demonstrating that these historical fields belong to Fireball or identify those exact stages. Do not backfill the catalog value into historical rows, infer target count, or promote these paths to current Engine inputs.

## Same-object co-occurrence evidence increment

The bounded analyzer `scripts/historical_pvp_corpus/summarize_counter_splash_cooccurrence.py` now compares the exact five names above at their formula-object boundary, separately for:

- one standalone `logs` Parquet row, reading `d.details.formula`; and
- one nested `raw.d.state.new_logs[]` event object, reading `details.formula` inside that event.

For each observation it emits one of at most 32 fixed presence masks across the five allowlisted fields. Each field also receives a value-state count that distinguishes missing, null, exact empty string, whitespace-only string, malformed type/non-finite number, zero, negative/positive integer/fractional number, boolean, array and object shapes. Field-state and signature counts reconcile to their own observation denominator. For embedded raw events, parent snapshots with each signature are reported separately and nonexclusively: one parent may contain multiple events with different masks. The script never stores the full observation stream; it updates counters as rows/events are read.

The analyzer verifies the pinned manifest and the `logs` / `raw` Parquet sizes, row counts and file digests from the existing artifact. Synthetic coverage is appended to `tests/test_historical_pvp_match_log_analysis.py`, which is already executed by the sanitized analysis PR test workflow. The existing `analyze-pinned-match-log.yml` full-data step is intentionally not changed in this PR because #473 currently has an in-review additive edit to that same workflow file. A follow-on workflow-registration-only increment will attach the full scan to the already-downloaded artifact after #473's workflow change is integrated; no second download or Parquet conversion is needed.

**Historical note — superseded by the pinned result below:** before the protected-main same-object scan was wired, only the 5,363 / 3,313 marginal path counts were available. Those marginals were not co-occurrence evidence. The completed receipt below now reports same-formula-object presence masks; the interpretation limits remain unchanged.

## First pinned-data same-object co-occurrence result

Protected-main analysis run [#48428216233](https://github.com/AEG-1/veyra-model/actions/runs/48428216233) scanned the existing pinned corpus after #476 registered this analyzer in the one-download workflow. It reused the pinned Parquet artifact without reconversion. Aggregate-only receipt [#16346858250](https://github.com/AEG-1/veyra-model/actions/runs/48428216233/artifacts/16346858250) has schema `veyra.historical_pvp_counter_splash_formula_cooccurrence.v1`. Its ZIP is 3,410 bytes and SHA-256 `2d32a8e290afeb2e40a90b85648c2317fc9f19fac5361bb97349b3b0dcf724b7`, matching GitHub artifact metadata.

The receipt binds source run `47816824681`, archive SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`, parser manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`, logs Parquet 7,016,751 rows / 559,525,865 bytes, and raw Parquet 42,296 rows / 25,628,590 bytes.

### Standalone logs

One observation is one standalone `logs` Parquet row at `d.details.formula` (denominator 7,016,751).

| Present fields among the five | Log rows |
|---|---:|
| None of the five | 7,008,075 |
| `balanced_damage_base` + `counter_multiplier` | 5,363 |
| `splash_damage_base` + `splash_damage_input` + `splash_ratio` | 3,313 |
| Any mixed counter/splash signature | 0 |

Thus the five fields do not form one five-field signature. The counter pair is present together in all 5,363 rows where either member appears; the three splash fields are present together in all 3,313 rows where any member appears. No standalone formula object contains fields from both groups.

| Field | Observed value state | Rows |
|---|---|---:|
| `balanced_damage_base` | positive integer | 5,363 |
| `counter_multiplier` | positive integer | 5,363 |
| `splash_damage_base` | positive integer | 3,313 |
| `splash_damage_input` | positive integer | 3,313 |
| `splash_ratio` | positive fractional number | 3,313 |

All other rows for each field are missing; there were no null, malformed, string, boolean, array or object values for these paths in this family. The formula object itself is missing in 2,954,586 rows and an object in 4,062,165; only 8,676 rows contain at least one of the five named fields.

### Embedded raw events

One observation is one nested `raw.d.state.new_logs[]` event object at `details.formula` (denominator 455,233 nested event objects).

| Present fields among the five | Nested event objects |
|---|---:|
| None of the five | 454,231 |
| `balanced_damage_base` + `counter_multiplier` | 728 |
| `splash_damage_base` + `splash_damage_input` + `splash_ratio` | 274 |
| Any mixed counter/splash signature | 0 |

The two groups are again disjoint at the formula-object boundary. The counter pair appears together in all 728 nested formula objects where either member appears. The splash triplet appears together in all 274 nested formula objects where any member appears.

| Field | Observed value state | Nested events |
|---|---|---:|
| `balanced_damage_base` | positive integer | 728 |
| `counter_multiplier` | positive integer | 728 |
| `splash_damage_base` | positive integer | 274 |
| `splash_damage_input` | positive integer | 274 |
| `splash_ratio` | positive fractional number | 274 |

All remaining nested-event observations for each field are missing. Formula is missing in 157,711 event objects and an object in 297,522; only 1,002 event objects contain at least one of the five fields.

### Raw snapshot parent counts (nonexclusive)

There are 42,296 raw snapshot parents. The `d.state.new_logs` container is missing in 30,161 and a nonempty array in 12,135; no empty-array, null or malformed-type containers occurred.

| Parent snapshot measure | Count |
|---|---:|
| With at least one nested formula object | 9,393 |
| With at least one of the five named fields | 313 |
| With the counter-pair signature in at least one nested event | 258 |
| With the splash-triplet signature in at least one nested event | 56 |

Parent signature counts are nonexclusive. One raw snapshot can contain more than one event with different formula masks. The parent-level signature receipt contains 258 counter-pair signature memberships and 56 splash-triplet memberships across 313 distinct parents with any named field: therefore one parent snapshot contains both signature types in separate nested events. **This does not mean the fields coexist in one formula object**; the event-level signatures above show zero mixed counter/splash formula objects.

### Interpretation and disposition

The pinned data supports this narrow structural result: a standalone formula object or embedded event formula object has either the counter pair or the splash triplet, never a mixture of the two, in the observed corpus. One raw snapshot can nevertheless contain separate nested events from both groups.

This is **not** proof of:
- Mirror Aegis or Fireball action identity, action trigger, actor/target role or event identity;
- the meaning or arithmetic of any field, invocation of `mirrorAegisCounter()`, splash behavior, or numeric equivalence with helper inputs;
- causal linkage between standalone `logs` rows and embedded `raw` events (the family denominators are separate);
- chronology, viewer direction, ownership, server acceptance, current-client behavior or mechanics support.

The helper relationships in the source/contract tests remain candidate analogues only. No runtime mechanics changed and no field is promoted to supported gameplay behavior by this receipt.

## Regression and disposition

`tests/live-combat-stat-observation-r246-contract.cjs` now includes a synthetic R246 probe for all five paths. It verifies that:

- the five fields remain in `formulaFieldsPresent` and `rawFormula`;
- none is added to the named R246 `exchange` or `resolution` projection; and
- on a non-attack event they remain generic effect observations, without being reinterpreted as attack fields.

The existing R541 and R542 synthetic tests remain the evidence for the current Fireball and Mirror Aegis helper boundaries. The new R246 regression proves raw-field preservation only.

**Disposition:** five paths inventoried; two candidate Mirror Aegis helper inputs and three candidate Fireball splash-stage inputs/rate observed; historical source mapping and arithmetic equivalence remain unverified. Trigger probability, owner/recipient roles, same-event co-occurrence, and server semantics are not established. Production submission remains locked.
