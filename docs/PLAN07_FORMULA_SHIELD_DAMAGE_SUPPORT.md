# Plan 07 — shield and damage-application formula support

**Status:** bounded path-by-path accounting of 11 historical formula leaves from the 192-path inventory. The source establishes path presence and value-state marginals. Current Engine code has an aggregate shield field, typed source-owned shield layers, a single-source absorption gate, and damage-transaction input/output fields. No historical row or event join identifies which layer/source a formula path represents.

## Scope and pinned evidence

This slice covers exactly:
`base_shield_rate`, `oathshield_remaining`, `shield_capacity`, `shield_rate`, `shield_value`, `ignore_shield`, `blocked`, `damage_before_shield`, `damage_dealt`, `damage_input`, and `dealt`.

It excludes:
- `shield_duration_full_turns`, owned by the distinct effect/proc/duration/tick crosswalk;
- `target_blocked`, `self_blocked`, `target_damage_input`, `self_damage_input`, `target_damage_dealt`, and `self_damage_dealt`, already included in the R246 resolution-stage slice;
- `healing_reduction`, included in the healing/Revive crosswalk.

The source is sanitized coverage artifact **16062205698** from run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), parser v1.0.3; manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`. This reuses the validated aggregate manifest, without a new Parquet scan or reconversion.

Denominators remain separate:
- Standalone combat logs: **7,016,751** parent rows; the family's version and viewer perspective are unknown.
- Raw snapshots: **42,296** parent rows, split into **56 player** and **42,240 spectator** snapshots.
- Nested raw `d.state.new_logs[].details.formula.*` occurrences are listed independently. They are not snapshot counts, unique events, matches, or proven joins to standalone logs.

No raw formula values, identifiers, names, or private strings are emitted. Numeric values are reduced to zero/nonzero counts, and the table keeps standalone-log parents, raw snapshot parents and nested occurrences distinct.

## Per-field evidence and consumer classification

| Historical formula path | Standalone log rows / 7,016,751 | Standalone-log value states | Raw parent snapshots / 42,296 (player / spectator) | Raw nested occurrences | Current implementation surface / support limit |
|---|---:|---|---:|---:|---|
| `base_shield_rate` | 21,870 | nonzero 21,870 | 1,174 (0 / 1,174) | 1,635 | Current shield grants use multiple fixed or explicit rates (for example Mana Shield's rate input, Divine Barrier 20%, Radiant Guard 12%, Sacred Oath 18%, and Revive 10%). No single generic `baseShieldRate` field or historical source mapping is established. **Observed rate candidate; source and operation unresolved.** |
| `oathshield_remaining` | 21,870 | nonzero 21,870 | 1,174 (0 / 1,174) | 1,635 | `validateOathShieldLayerState()` and `shield_ledger.inspectShieldLedger()` read the current typed `oathShieldLayer.remaining`. This is a direct current-state analogue, but historical applier, recipient, layer identity and same-event relationship are not established. |
| `shield_capacity` | 21,870 | nonzero 21,870 | 1,174 (0 / 1,174) | 1,635 | Current Oathshield has a `capacity`; other shield layers use `grantedTotal` or rate-derived amounts. The generic path is not proven to be Oathshield capacity or any single layer's grant ceiling. **Layer-capacity candidate; source unresolved.** |
| `shield_rate` | 22,739 | nonzero 22,739 | 1,198 (0 / 1,198) | 1,676 | Current helpers have several rate inputs/coefficients: `manaShieldAmount(coreAttackUsed, rate, flatBonus)`, Divine Barrier, Radiant Guard, Sacred Oath and Revive. This generic path does not identify which operation, base stat, recipient or rounding stage applies. |
| `shield_value` | 43,826 | nonzero 43,817; zero 9 | 2,259 (4 / 2,255) | 3,406 | Current `combatant.shield` is the aggregate shield amount. `inspectShieldLedger()` reconciles it against tracked source-owned layers and leaves the untracked residual as `genericRemaining`. **Aggregate-shield analogue; not a source-layer identity.** |
| `ignore_shield` | 49,207 | nonzero 6,740; zero 42,467 | 1,558 (5 / 1,553) | 4,489 | `applyDamage()` accepts a boolean `ignoreShield` option, and selected Engine effects explicitly pass `ignoreShield: true`. The historical path is numeric, with both zero and nonzero states; do not coerce every nonzero amount into a boolean or assume all such rows are shield-piercing actions. |
| `blocked` | 1,063,506 | nonzero 44,585; zero 1,018,921 | 7,445 (11 / 7,434) | 67,850 | `applyDamage()` returns `blocked` after the current ledger resolves absorption; `applyLoggedDamage()` also accepts a logged `blocked` component. **Direct property-name analogue; no historical transaction join or equality is proven.** |
| `damage_before_shield` | 182,480 | nonzero 182,480 | 1,261 (6 / 1,255) | 8,733 | `deterministicDamage()` exposes `target.damageBeforeShield` / `retaliation.damageBeforeShield`, and `applyDamage()` separates post-shield damage from HP-capped `dealt`. The generic historical field's target/retaliation role and exact stage are not linked. **Stage candidate only.** |
| `damage_dealt` | 182,480 | nonzero 170,698; zero 11,782 | 1,261 (6 / 1,255) | 8,733 | Current `applyDamage()` exposes `dealt`, not a separate `damage_dealt` property; `dealt` means HP removed before a possible Saint revive, while `hpDelta` is final net HP change. Do not merge this path with the separately observed `dealt` path or with R246 target/self outcomes. **Ambiguous output candidate.** |
| `damage_input` | 54,570 | nonzero 54,570 | 1,775 (5 / 1,770) | 5,217 | `applyDamage(target, amount)` accepts an incoming amount and returns it as `input`; `applyLoggedDamage()` has a `damageInput` input form. This is a candidate transaction input, not a proved pre-shield or post-multiplier stage. |
| `dealt` | 872,314 | nonzero 844,739; zero 27,575 | 7,188 (9 / 7,179) | 58,317 | `applyDamage()` returns HP removed as `dealt`; `applyLoggedDamage()` can also receive `dealt` with `blocked` as an event-time input pair. The path alone does not determine direction (input/output), target role, HP cap or Saint-revive treatment. |

### Viewer and event denominator limits

The three Oathshield-related candidates (`base_shield_rate`, `oathshield_remaining`, `shield_capacity`) share the same 21,870 standalone log rows and 1,174 raw parent snapshots, but this equality is only marginal presence. The spectator-only raw path presence does not identify an actor, source shield owner, target, or shield grant. The larger `blocked` and `dealt` marginals do not establish that they co-occur with those shield paths or with an `ignore_shield` flag in the same event. The standalone log family's perspective is unknown.

## Current maintained implementation boundaries

- `src/core/shield_ledger.js:inspectShieldLedger()` separates aggregate `shield`, tracked source-owned layers and `genericRemaining`. A generic residual is not silently labelled Oathshield, Mana Shield, Divine Barrier, Revive or another typed layer.
- `src/core/effects.js:assertShieldDamageResolvable()` permits absorption only when at most one positive shield source can be identified. Multiple positive sources without a capture-established priority throw `STRATEGY_SHIELD_LAYER_ABSORPTION_UNRESOLVED` before damage mutation.
- `src/core/effects.js:consumeShieldDamage()` consumes only the validated active source (including `generic`) and decrements the aggregate shield consistently.
- `src/core/effects.js:applyDamage()` validates nonnegative finite damage and accepts `ignoreShield` only as an own boolean option; omission defaults to `false`, while own null/undefined, numeric/string coercions, accessor and inherited flags fail with `STRATEGY_DAMAGE_IGNORE_SHIELD_INVALID` before target mutation. `applyLoggedDamage()` validates the same flag on its raw-input form and rejects `ignoreShield: true` combined with the blocked/dealt representation. Explicit boolean `true` bypasses shield; boolean `false` runs the full shield ledger. The helper returns `input`, `blocked`, `postShieldDamage`, `dealt`, `hpDelta` and revive/death details. `dealt` is HP removed before a Saint's revive; `hpDelta` reports the final net HP change. `applyAegisInterventionRedirect()` applies the same absent-default/own-data-boolean rule to `ignoreRecipientShield`; own null/undefined, non-boolean, accessor and inherited flags fail with `STRATEGY_AEGIS_REDIRECT_PIERCE_FLAG_INVALID` before either participant changes. Explicit `true` bypasses only the recipient shield; the protector share still runs through the protector's shield ledger.
- `src/core/effects.js:palladionReflect()` accepts only an actual finite nonnegative numeric absorbed amount before calculating its 50% reflected-damage input; booleans, strings, null/undefined, negative and non-finite values reject with `STRATEGY_PALLADION_REFLECT_INPUT_INVALID` before attacker mutation. Explicit zero remains valid. This is the exported helper's current input contract, not proof of historical event linkage or Palladion proc eligibility.
- `src/core/effects.js:applyLoggedDamage()` accepts exactly one complete input representation: an own finite nonnegative numeric `damageInput`, or own finite nonnegative numeric `blocked` and `dealt` values. A missing, `null`, `undefined` or malformed pair member is not synthesized as zero; mixed `damageInput` plus pair fields are rejected as ambiguous before mutation. A valid pair is summed and reconciled through the current model transaction. This helper contract must not be mistaken for proof that historical `blocked`/`dealt` marginals co-occurred in one event or used the same HP cap, shield source or event ordering.
- `src/core/effects.js:oathshieldOnStun()` treats the profile selector and max-level flag as effect-driving inputs: `balanceProfile` is restricted to an own data-property value of `capture_era` or `current`, and `maxLevel` to an own data-property boolean. Defaults apply only when absent; inherited, accessor, own-undefined/null and coercible values reject with `STRATEGY_OATHSHIELD_OPTIONS_INVALID` before owner cooldown or recipient shield mutation. This preserves the existing 0.10–0.15 requested-rate band, profile adjustment, max-level rate and owner-turn duration; the maintained Engine caller already passes explicit valid options. It is a current helper contract, not historical rate-field mapping or proc-activation evidence.
- Shield grant helpers use different bases, rates, attribution and owner-turn clocks. A generic historical rate/capacity path cannot be assigned to one of them without a row-linked rule.

## Regression evidence added

`tests/shield-damage-formula-support.cjs` is registered in `npm run test:smoke`. It verifies:
- all 11 historical names are preserved as raw R246 formula observations, absent from unsupported typed attack/defense/exchange/resolution projections, and not mutated or reinterpreted on non-attack events;
- a generic aggregate shield remains `genericRemaining`, distinct from an Oathshield source-owned layer;
- one identified Oathshield layer absorbs before HP damage and reports blocked, post-shield damage, HP removed and HP delta separately;
- a generic residual plus an active Oathshield layer fails closed before mutation when no absorption priority is established;
- explicit boolean `ignoreShield: true` bypasses shield while preserving the aggregate shield; explicit `false` permits absorption. Non-boolean, accessor and inherited bypass flags fail before mutation, and the logged blocked/dealt form rejects a bypass flag rather than silently ignoring it. `applyAegisInterventionRedirect()` also verifies absent/false/true behavior and rejects own undefined/null, non-boolean, accessor, inherited and malformed options before mutating either participant; true bypasses only the recipient shield. Numeric historical `ignore_shield` is not auto-cast to the model boolean option;
- `applyLoggedDamage()` accepts only an explicit finite `damageInput` or a complete explicit `blocked`/`dealt` pair; partial, null/undefined, malformed or mixed forms fail before target mutation, while `blocked: 0` remains valid.
- `oathshieldOnStun()` preserves the default/capture-era and current-profile rate calculations, including the explicit current max-level branch; own `maxLevel` must be boolean and own `balanceProfile` must name a supported profile. Own undefined/null/coercible, inherited and accessor values reject without invoking getters or changing either owner's cooldown or recipient shield/layer state.

These synthetic tests exercise current helper contracts, not historical event replay, formula parity, server legality or a new absorption-priority rule.

## Disposition

| Evidence layer | Result for this 11-path slice |
|---|---|
| Historical path accounting | **11 / 11 observed** with field-specific log, raw parent, viewer-context, nested occurrence and value-state counts |
| Current R246 adapter | **11 / 11 raw-preserved**; no new typed formula projection is justified by name similarity |
| Aggregate and source-owned shield state | **Partial model support:** aggregate-vs-layer distinction, Oathshield remaining/capacity validation, and a single-positive-source ledger gate are maintained |
| Damage application | **Partial model support:** blocked, post-shield, dealt and bypass boundaries are implemented; generic historical paths are not joined to one current transaction |
| Historical source/priority mapping | **Unverified:** no event-level shield source, owner, layer ordering, rate basis or exact numerical equality is established for any of the 11 fields |

The next pass should continue the remaining unclaimed fields in the 192-path census. Existing shield-layer overlap guards and production submission locks remain unchanged.
