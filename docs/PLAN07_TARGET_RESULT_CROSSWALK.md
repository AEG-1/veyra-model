# Plan 07 — target, match-result and aggregate outcome crosswalk

**Status:** bounded aggregate evidence and current-contract crosswalk. This is not a historical row join, winner-code decoder, target-type translation, damage formula validation, live-client capture, or qualification.

## Inputs and denominators

This review reuses sanitized coverage artifact **16062205698** from source run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), parser v1.0.3. The manifest SHA-256 is **4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72**. Family denominators:

| Family | Rows | Context |
|---|---:|---|
| Match summaries | 29,756 | 0.5.2.0 / 0.5.3.0, solo / team; perspective unknown |
| Raw snapshots | 42,296 | 56 player-perspective / 42,240 spectator-perspective |
| Combat logs | 7,016,751 | Perspective/version unknown |
| Turn snapshots | 492,520 | Perspective/version unknown |

Only path names, row/occurrence counts and sanitized value-state classes are reported. No result strings, winner values, target labels, participant names, IDs, raw rows or private inventory values are emitted. Nested roster-entry/descriptor occurrences are kept separate from parent-row counts. No Parquet row was re-read and no conversion was repeated. The pinned aggregate can be regenerated with `scripts/historical_pvp_corpus/summarize_target_result_crosswalk.py` by passing the original sanitized coverage ZIP to `--coverage-archive` and an output path to `--output`. The builder verifies the ZIP, manifest, report and source archive pins before emitting only the path/count/value-state summary; synthetic contract tests are in `tests/test_historical_pvp_target_result_crosswalk.py` and the privacy-audit workflow runs them on changes.

## Match result and winner-state candidates

The match-summary paths use a 29,756-row denominator:

| Path | Rows with path | Observed value-state accounting | Interpretation limit |
|---|---:|---|---|
| d.ended | 29,756 | 0.5.2.0 solo: true 9,101 / false 1; team: true 1,089. 0.5.3.0 solo: true 18,616 / false 55; team: true 879 / false 15. | A historical boolean field, not a decoded current client terminal event. |
| d.result | 29,756 | Explicit null 71; nonempty string 29,685. By cohort: 0.5.2.0 solo 1 null / 9,101 strings; 0.5.2.0 team 1,089 strings; 0.5.3.0 solo 55 null / 18,616 strings; 0.5.3.0 team 15 null / 879 strings. | String values are withheld. Their encoding and relationship to the current ally / enemy winner-side convention are unknown. |
| d.winner | 29,685 | Nonempty string on every row where the path is present; absent on 71 rows. The 71 absences occur as 1 / 0 / 55 / 15 across the same four cohorts. | Values are withheld. Equal context-level counts between null result and absent winner do not establish same-row co-occurrence or semantics. |

The d.ended false counts also equal the null-result and absent-winner counts within each cohort. Those matching marginals are a consistency clue only; they are not a row-level join receipt. Match summaries remain unknown-perspective data.

The raw family has a separate 42,296-snapshot denominator:

| Raw-state path | Player context (56 rows) | Spectator context (42,240 rows) | Interpretation limit |
|---|---|---|---|
| d.state.match.ended | false 14 / true 42 | false 12,121 / true 30,119 | A snapshot field, not a match-summary join. |
| d.state.match.winner_side | empty string 14 / nonempty string 42 | empty string 12,121 / nonempty string 30,119 | Actual strings are withheld; nonempty is not proof of ally or enemy. |
| d.state.season_match.winner_side | empty string 14 / nonempty string 42 | empty string 12,121 / nonempty string 30,119 | Same marginal states as match.winner_side; identical marginals do not prove values or alias semantics are identical row by row. |

The raw winner-side and ended counts are context-stratified, but they are still field marginals. The sanitized review does not expose a join from raw snapshots to match-summary IDs or from raw winner-side strings to the d.result / d.winner values. Player/spectator context does not identify the authenticated account or connect to the unknown-perspective turn snapshots.

## Historical target-bearing paths

These paths are candidates in different data domains. Their values remain redacted.

| Family / path | Parent rows with path | Nested occurrences | Observed type/state | Limit |
|---|---:|---:|---|---|
| Matches d.skills[].target | 41 / 29,756 | 328 descriptor occurrences | Nonempty string on all 41 parent rows | Match-summary skill descriptor metadata; not proof of a target selected in an action. |
| Turns d.me.skills[].target | 672 / 492,520 | 5,376 descriptor occurrences | Nonempty string on all 672 rows | Turn-family perspective is unknown; cannot attribute descriptors to the controlled account. |
| Raw d.state.me.skills[].target | 56 / 42,296 | 448 descriptor occurrences | Nonempty string on all 56 rows; all occur in player-perspective context | Player-perspective parent context is known, but it does not establish account identity, turn ownership or same-row linkage to the turns family. |
| Logs d.derived.target | 1,557,675 / 7,016,751 | 1,557,675 | Nonempty string on every present row | Derived event target candidate; values and relationship to structured details.target are withheld. |
| Logs d.derived.targetCls | 1,557,675 / 7,016,751 | 1,557,675 | Nonempty string on every present row | Class-like target annotation candidate; not a canonical Engine target class. |
| Logs d.derived.targetLvl | 1,557,675 / 7,016,751 | 1,557,675 | Explicit null on every present row | Preserve null; do not infer or fill a target level. |
| Logs d.derived.targetSide | 1,557,675 / 7,016,751 | 1,557,675 | Nonempty string on every present row | Side-like target annotation candidate; not proved to use the current ally / enemy domain. |

Each of the four d.derived.target* paths is absent from the other **5,459,076** log rows. Their matching path-presence totals do not establish same-row identity, nor a one-to-one join to the separately observed d.details.target object. The structured actor/target keys, names, side and HP/shield fields are separately accounted for in [the effect-state/event-context crosswalk](PLAN07_EFFECT_STATE_CROSSWALK.md).

## Aggregate outcome observations

The roster summaries expose damage_dealt as an aggregate, not an event-level result:

| Family / path | Parent rows | Roster-entry occurrences | Sanitized state observations |
|---|---:|---:|---|
| Matches d.roster.{redacted_key}.raw.damage_dealt | 29,756 / 29,756 | 75,310 | Numeric nonzero/zero observations vary by version/mode; per-row roster entries can exceed one, so value-state totals exceed parent rows. |
| Raw ally d.state.teams.ally.players_by_num.{redacted_key}.damage_dealt | 42,296 / 42,296 | 53,305 | Player: 53 nonzero / 6 zero entry observations; spectator: 39,226 nonzero / 3,380 zero. |
| Raw enemy d.state.teams.enemy.players_by_num.{redacted_key}.damage_dealt | 42,296 / 42,296 | 53,263 | Player: 53 nonzero / 6 zero entry observations; spectator: 38,488 nonzero / 4,276 zero. |

For match summaries, all four version/mode cohorts have the roster damage_dealt path on every parent row. The entry-level values remain aggregate output observations and are not tied to the event-level dealt, HP delta or shield allocation fields. The raw snapshot split also shows those roster aggregates on spectator rows; they are not private player inventory or an authenticated decision-time outcome.

## Maintained code and regression crosswalk

| Surface | Maintained behavior | Evidence boundary |
|---|---|---|
| runtime/adapters/game_client_state_adapter_research244.js — normalizeSkill | Reads the current controlled actor's live me.skills[].target into targetType (with the page-modelled default enemy), while preserving descriptor metadata and source-field presence. Only enemy, self, ally_alive and ally_dead have known page panels. | Historical descriptor strings are withheld and their semantics/version context do not establish this current response contract. Name/path similarity is not a translation table. |
| R244 — target-pool builder | Derives rule target keys from the full current teams.ally/enemy.players_by_num roster and the current target type. Visible formation slots are a separate UI diagnostic; self casts use the page's empty-target form. | Historical d.skills[].target, turn inventory or raw inventory rows do not establish a current target pool, selected target, or server-side legality. |
| runtime/adapters/game_client_action_transport_research245.js — buildGameClientUseSkillRequestResearch245 | Rechecks current actor/account/turn/party-leader, exact skill inventory and costs; restricts target type to the four known values; rejects multiple targets; maps explicit native ID to battle key; checks the live roster, target side and life state. Self casts send an empty target_key; non-self actions need one explicit target. The action endpoint response is the final acceptance authority. | The adapter's modeled target request is stricter than historical path presence. Production submission remains locked; these checks do not constitute server acceptance. |
| runtime/adapters/live_combat_stat_observation_research246.js | Keeps current response log details and builds structured attack observations from current attack events, including supplied actor/target fields. Response cursor gaps block downstream Engine evaluation. | A response-batch observation is not a reconstruction of the historical match-summary or snapshot fields above. |
| src/core/terminal_state.js — evaluateTerminalState | Validates explicit canonical captured-match terminal tuples or derives elimination outcomes from an alive/HP-consistent ally/enemy roster. R173 imports it in both complete counterfactual branch simulation and runEngineSelfPlayMatch; resolveKnownTerminalOutcome gates terminal rows/events on a known winner or explicitly confirmed draw. | src/core/engine.js does not import this helper in its ordinary per-exchange path. R173's use is a bounded deterministic research-simulator contract, not a live-client adapter or historical result mapping. R244 exposes match.ended and a string match.winnerSide, but no evidence maps historical result/winner strings to canonical values or proves a draw encoding. |
| tests/game-client-action-transport-r250-contract.cjs | Includes synthetic R245 target-side mismatch and target-life-state mismatch rejection cases, alongside the action/identity/cursor/production-lock contract. | These are current adapter boundary tests, not historical target/result replay or target-type equivalence tests. No positive historical parity claim follows from them. |

| tests/terminal-state-contract.cjs | Directly tests nonterminal roster, each elimination winner, simultaneous-elimination unknownness, explicit captured winner/draw, strict terminal tuple resolution and malformed roster/terminal inputs; registered in `npm run test:smoke`. | Synthetic contract evidence for the bounded R173 terminal consumer only; it does not establish any historical result/winner meaning, live-client mapping or server acceptance. |

## Disposition and next evidence

1. **Observed:** match-summary end/result/winner path states by version/mode; raw end/winner-side states by player/spectator; skill-descriptor, derived-log target and roster damage aggregate paths by their own denominators.
2. **Maintained contract:** current target selection is based on the authenticated live skill descriptor, the complete current roster, explicit target type, exact native-ID-to-battle-key mapping, target side/life validation, and final server response. Bounded R173 counterfactual/self-play terminal outcomes require an explicit canonical captured winner/confirmed draw or a validated elimination result; simultaneous elimination and missing/contradictory outcomes remain unknown and fail closed. This does not wire the helper into `src/core/engine.js`'s ordinary per-exchange path.
3. **Not established:** historical result or winner string meanings; exact result/winner same-row relation; raw-to-summary or turn-to-viewer join; target label to current target-type mapping; derived target to structured target identity; target-level semantics; damage-summary to individual event attribution; historical winner/draw legality, live-client terminal mapping or current server acceptance.

Do not infer winner side from a result string, infer draw from null, convert a generic target label into a current target type, or reconstruct HP/damage from aggregate roster totals. These are candidate fields for later owner-approved current-client/source evidence. Production submission remains locked.
