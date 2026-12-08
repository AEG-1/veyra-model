# Plan 07 — raw embedded event actor, target and skill crosswalk

**Status:** bounded source-shape and adapter-contract reconciliation. This is not a historical actor/target join, event replay, action-legality proof, formula parity, or mechanics qualification.

## Pinned input and denominators

This crosswalk reuses the accepted aggregate-only raw/misc schema receipt [artifact 16198699041](https://github.com/AEG-1/veyra-model/actions/runs/48128271294/artifacts/16198699041) from [analysis run #48128271294](https://github.com/AEG-1/veyra-model/actions/runs/48128271294). The receipt is derived from pinned Parquet artifact `16062205690` in [source run #47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), archive SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3be0053`, parser manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`.

The raw family contains **42,296 snapshot rows**. A nonempty embedded `d.state.new_logs` array is present on **12,135 parent snapshots** and contains **455,233 nested log objects**. The actor, target and skill counts below are independent path marginals. “Parent rows” counts snapshots with at least one occurrence of a path; “nested occurrences” counts values across embedded log objects and may exceed parent rows. Neither count is a unique actor, target, skill, event or match count.

No raw rows or values, field values, player/account/match identifiers, or identifier-derived hashes are emitted. This is a deterministic selection from the existing sanitized receipt; it does not reread or reconvert Parquet.

## Historical path and shape observations

All parent-row denominators below are **42,296 raw snapshots**. Table path suffixes are relative to `d.state.new_logs[].`. Child paths' parent-row presence is not a per-object missing-field count.

### Actor object

| Path | Parent rows present | Nested occurrences | Observed type / shape |
|---|---:|---:|---|
| `details.actor` | 9,393 | 297,522 | nonempty object |
| `details.actor.key` | 9,393 | 297,522 | nonempty string |
| `details.actor.name` | 9,393 | 297,522 | nonempty string |
| `details.actor.side` | 9,382 | 96,028 | nonempty string |
| `details.actor.hp_before` | 9,382 | 129,967 | positive number: 129,967 |
| `details.actor.hp_after` | 9,382 | 129,967 | positive number: 129,948; zero: 19 |
| `details.actor.shield_before` | 9,382 | 129,511 | positive number: 4,511; zero: 125,000 |
| `details.actor.shield_after` | 9,382 | 129,511 | positive number: 6,901; zero: 122,610 |

### Target object

| Path | Parent rows present | Nested occurrences | Observed type / shape |
|---|---:|---:|---|
| `details.target` | 9,385 | 160,709 | nonempty object |
| `details.target.key` | 9,385 | 160,709 | nonempty string |
| `details.target.name` | 9,385 | 160,709 | nonempty string |
| `details.target.side` | 9,382 | 96,028 | nonempty string |
| `details.target.hp_before` | 9,385 | 116,108 | positive number: 116,067; zero: 41 |
| `details.target.hp_after` | 9,385 | 116,108 | positive number: 115,893; zero: 215 |
| `details.target.shield_before` | 9,382 | 113,250 | positive number: 5,653; zero: 107,597 |
| `details.target.shield_after` | 9,382 | 113,250 | positive number: 3,826; zero: 109,424 |

### Skill object

| Path | Parent rows present | Nested occurrences | Observed type / shape |
|---|---:|---:|---|
| `details.skill` | 9,393 | 181,264 | nonempty object |
| `details.skill.name` | 9,393 | 181,264 | nonempty string |
| `details.skill.id` | 9,393 | 99,434 | number: negative 40,988; zero 45,044; positive 13,402 |
| `details.skill.cost` | 9,393 | 99,434 | number: zero 45,044; positive 54,390 |
| `details.skill.source_name` | 9,382 | 96,028 | nonempty string |
| `details.skill.is_support_followup` | 9,382 | 96,028 | numeric zero: 96,028 |

The `is_support_followup` observation is numeric zero in this receipt, not a JSON boolean. Do not coerce it into a boolean without source-contract evidence. The differing nested denominators across fields are retained rather than normalized into one event count.

## Maintained R246 observation boundaries

The current maintained adapter is `runtime/adapters/live_combat_stat_observation_research246.js`.

| Path | Adapter behavior | Classification and limit |
|---|---|---|
| Attack event (`details.kind === 'attack'`) | `buildAttackObservation` requires object-valued `details.formula`, `actor`, `target` and `skill`; nonempty actor/target keys; and actor/target sides in the fixed `ally` / `enemy` set. It emits actor and target key/name/side plus HP/shield before/after fields, and skill ID/name/source-name/cost/support-followup observations. | Typed attack-exchange observation for a current response. It does not establish that historical raw parent rows correspond to an authenticated account, a turn owner, an event in the standalone log family, or a legal action. |
| Non-attack detailed event | `buildDetailedEventObservations` keeps actor/target/skill context when each value is an object, otherwise records that context as null. It does not apply the attack-only required key/side checks. Effect, resource and support observations are emitted for their explicitly handled event-kind families; the corresponding `logRows[].rawDetails` remains available for other detailed events. | Generic response-event context, not proof of a typed attack, participant authority, target legality or a complete event lifecycle. |
| Current roster snapshot | `normalizeRosterState` separately retains current roster entries and their explicitly present fields, along with match, cursor and turn context. | A roster display snapshot is not the embedded event actor/target object and does not by itself join an event to an owner, recipient or status layer. |

The R246 attack contract's `ally` / `enemy` side check is deliberately stricter than the generic non-attack context path. The synthetic regression added with this crosswalk verifies that distinction, preserves explicit zeroes and missing/null states in observations, and verifies that extraction does not mutate its input fixture. The test exercises current adapter behavior only; its synthetic values are not historical source values.

Existing neighboring regression coverage includes `tests/live-combat-stat-observation-r246-contract.cjs`, `tests/live-combat-resolution-r246-contract.cjs`, and the R245 target-side/life-state checks in `tests/game-client-action-transport-r250-contract.cjs`. Those tests do not constitute historical event replay.

## Interpretation limits and next work

- The actor/target/skill path marginals do not establish same-row cross-field co-occurrence, unique participant identity, an actor-to-target relationship, or linkage from an embedded log object to a standalone combat-log row.
- Raw snapshot perspective is known at the parent level elsewhere in the accepted receipt, but it does not identify the controlled account or prove the nested event's actor was the viewer or turn owner.
- Names, keys, skill IDs and side values are not disclosed by the sanitized receipt. The path name and type alone do not establish semantic mappings, current target-type legality, inventory ownership or server acceptance.
- HP/shield before/after values are field-shape marginals, not paired deltas, damage, death, shield-break, or lifecycle proof. Timestamp and cursor units/identity remain unverified.
- The event skill object is distinct from current authenticated `me.skills[]` inventory. Historical event skill use does not establish a complete or currently equipped kit.
- No changes are made to Engine rules, action candidate generation, authorization, transport, or production submission.

This closes only the bounded raw embedded actor/target/skill path-to-adapter crosswalk and its synthetic adapter-boundary regression. Any claim of mechanics support still requires source-supported semantics, a maintained implementation path, positive/negative/boundary/interaction tests, and independent cross-review under Plan 07.
