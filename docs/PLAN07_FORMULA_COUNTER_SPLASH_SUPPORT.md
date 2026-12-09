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

`src/core/effects.js` `mirrorAegisCounter()` accepts explicit `balancedDamageBase` and `counterMultiplier` inputs (default multiplier 10), then multiplies them by explicit outgoing, target-damage-taken, and global-damage multipliers. It uses effect-specific decimal fraction arithmetic and round-half-up before passing the resulting input to `applyDamage()`.

The existing synthetic contract `tests/independent-sibling-audit-mirror-aegis-r182-r542.cjs` checks the explicit helper boundary, including a 5.5 half-up case and a scaled case. It explicitly does **not** establish Engine attack-path integration, trigger probability, activation, automatic target selection, or historical path equivalence. The historical `balanced_damage_base` and `counter_multiplier` are therefore **candidate helper-input analogues only**; the equal row marginals are not evidence of same-event pairing, and observed nonzero states do not reveal their historical values or whether the multiplier was 10.

### Fireball splash

`data/skill_riders.json` records Fireball's current `splashRate` as 0.1. In `src/core/engine.js`, the Fireball rider is applied only when the primary attack was not evaded and the primary post-critical target damage is positive. `src/core/effects.js` `fireballSplash()` sends 10% of that primary post-critical amount to each living secondary target; the Engine excludes the primary target and ally side when building the secondary-target set.

The existing synthetic contract `tests/independent-sibling-audit-fireball-r182-r541.cjs` verifies this current modeled lane: three secondary living enemies are hit, the primary and allies are excluded, dead targets are skipped, and evasion suppresses splash. This test is Tier 1 synthetic evidence, not authenticated historical replay.

The historical `splash_ratio` is a **candidate rate input**; `splash_damage_base` and `splash_damage_input` are **candidate stage/input observations**. The current Fireball helper supplies a fixed 0.10 rate and derives each secondary input from primary post-critical damage, but there is no source-linked event join demonstrating that these historical fields belong to Fireball or identify those exact stages. Do not backfill the fixed 0.10 into historical rows, infer target count, or promote these paths to current Engine inputs.

## Same-object co-occurrence evidence increment

The bounded analyzer `scripts/historical_pvp_corpus/summarize_counter_splash_cooccurrence.py` now compares the exact five names above at their formula-object boundary, separately for:

- one standalone `logs` Parquet row, reading `d.details.formula`; and
- one nested `raw.d.state.new_logs[]` event object, reading `details.formula` inside that event.

For each observation it emits one of at most 32 fixed presence masks across the five allowlisted fields. Each field also receives a value-state count that distinguishes missing, null, exact empty string, whitespace-only string, malformed type/non-finite number, zero, negative/positive integer/fractional number, boolean, array and object shapes. Field-state and signature counts reconcile to their own observation denominator. For embedded raw events, parent snapshots with each signature are reported separately and nonexclusively: one parent may contain multiple events with different masks. The script never stores the full observation stream; it updates counters as rows/events are read.

The analyzer verifies the pinned manifest and the `logs` / `raw` Parquet sizes, row counts and file digests from the existing artifact. Synthetic coverage is appended to `tests/test_historical_pvp_match_log_analysis.py`, which is already executed by the sanitized analysis PR test workflow. The existing `analyze-pinned-match-log.yml` full-data step is intentionally not changed in this PR because #473 currently has an in-review additive edit to that same workflow file. A follow-on workflow-registration-only increment will attach the full scan to the already-downloaded artifact after #473's workflow change is integrated; no second download or Parquet conversion is needed.

**No new real-data co-occurrence counts are claimed in this commit.** The pre-existing 5,363 / 3,313 marginal counts remain marginal. The next protected-main aggregate receipt will determine whether the five paths actually share a formula object and how often, without assigning semantic meaning to any mask. Event identity, action/actor/target roles, trigger probability, order, mechanics support, helper activation, numeric equivalence and server meaning remain unverified.

## Regression and disposition

`tests/live-combat-stat-observation-r246-contract.cjs` now includes a synthetic R246 probe for all five paths. It verifies that:

- the five fields remain in `formulaFieldsPresent` and `rawFormula`;
- none is added to the named R246 `exchange` or `resolution` projection; and
- on a non-attack event they remain generic effect observations, without being reinterpreted as attack fields.

The existing R541 and R542 synthetic tests remain the evidence for the current Fireball and Mirror Aegis helper boundaries. The new R246 regression proves raw-field preservation only.

**Disposition:** five paths inventoried; two candidate Mirror Aegis helper inputs and three candidate Fireball splash-stage inputs/rate observed; historical source mapping and arithmetic equivalence remain unverified. Trigger probability, owner/recipient roles, same-event co-occurrence, and server semantics are not established. Production submission remains locked.
