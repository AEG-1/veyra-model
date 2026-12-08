# Plan 07 — post-multiplier damage-stage output support

**Status:** bounded classification of ten remaining historical formula leaves from the 192-path inventory. This is a stage-output support check, not historic value parity, event replay, or proof that source actor/self/target role labels have identical Engine meaning.

## Pinned evidence and path accounting

The ten paths are all present in the 192 named formula-leaf inventory and are disjoint from the merged 43-field attack/exchange slice, the 31-field R246 resolution set, and Dusk's 17 effect/proc/duration/tick paths.

The source is sanitized coverage artifact **16062205698** from run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), parser v1.0.3, manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`. No raw formula values, IDs, names or participant identifiers are reproduced. No Parquet rows were re-read and no conversion was repeated.

| Family/path surface | Parent rows with path | Family denominator | Path occurrences / nested observations |
|---|---:|---:|---:|
| Standalone combat logs, each of the ten `d.details.formula.*` fields | 932,573 | 7,016,751 | 932,573 each |
| Embedded raw `d.state.new_logs[].details.formula.*`, each field | 9,382 (11 player / 9,371 spectator) | 42,296 snapshots | 96,028 each |

These are family-specific parent-row and occurrence counts. The raw parent rows contain nested `new_logs`; 96,028 is a nested occurrence count, not a parent snapshot count or unique event/match count. The combat-log family perspective/version is unknown. Matching aggregate path counts do not establish same-row co-occurrence or identity.

The target-side stage paths each have **932,454 numeric nonzero / 119 numeric zero** observations. The self/retaliation-side stage paths each have **878,787 numeric nonzero / 53,786 numeric zero** observations. These are type-state classes only; no numeric formula values are published.

## Per-path current calculation support

The canonical current function is `src/core/combat_math.js` `deterministicDamage()`. Its current stage output is regression-tested in `tests/live-combat-stat-observation-r246-contract.cjs`. The exact field-by-field disposition is:

| Historical formula leaf | Current calculator stage | Role label in source name | Support classification |
|---|---|---|---|
| `after_outgoing_target_damage` | `stages.afterOutgoing` | target | direct stage-output analogue |
| `after_power_slash_target_damage` | `stages.afterPowerSlash` | target | direct stage-output analogue |
| `after_turn_bonus_target_damage` | `stages.afterTurnBonus` | target | direct stage-output analogue |
| `after_global_multiplier_target_damage` | `stages.afterGlobal` | target | direct stage-output analogue |
| `after_exchange_buff_target_damage` | `stages.afterExchangeBuff` | target | direct stage-output analogue |
| `after_outgoing_self_damage` | `—` | self/retaliation | no direct retaliation-stage output |
| `after_power_slash_self_damage` | `—` | self/retaliation | no direct retaliation-stage output |
| `after_turn_bonus_self_damage` | `stages.retaliationAfterTurnBonus` | self/retaliation | direct stage-output analogue |
| `after_global_multiplier_self_damage` | `stages.retaliationAfterGlobal` | self/retaliation | direct stage-output analogue |
| `after_exchange_buff_self_damage` | `—` | self/retaliation | no named exchange-buff retaliation output; correspondence remains ambiguous |

The five target-side leaves have direct named stage-output analogues. The two self/retaliation leaves for turn bonus and global multiplier have direct named retaliation stage outputs. The other three self/retaliation leaves have no corresponding `retaliationAfterOutgoing`, `retaliationAfterPowerSlash`, or `retaliationAfterExchangeBuff` property in the maintained calculator output. Do not invent these outputs or infer their values from target-side stages.

## Regression evidence and interpretation limits

The merged R246/combat-math contract already checks a fixed deterministic input fixture, including exact current stage outputs:

- Target path candidates: `afterOutgoing=286`, `afterPowerSlash=429`, `afterTurnBonus=472`, `afterGlobal=236`, and `afterExchangeBuff=234`.
- Retaliation path candidates: `retaliationAfterTurnBonus=50` and `retaliationAfterGlobal=25`.

This PR extends that contract to bind the ten historical *names* to the seven current stage analogues and to assert the three missing self-side stage keys are not present. The test validates the maintained model output shape and deterministic boundary fixture; it does not replay historic values, prove numeric equality, or establish that a historical `self` field is precisely the Engine retaliation path.

The separate R246 response adapter preserves these formula names inside `rawFormula`; they are not among the explicit 43 attack/exchange or 31 resolution projection maps. This slice does not add new semantic projection keys to R246 because the three unsupported self-side correspondences remain uncertain.

**Disposition:** seven of ten fields have named current stage-output analogues; three self-side fields remain unsupported/ambiguous. Historical arithmetic equivalence remains unverified. Production submission remains locked.
