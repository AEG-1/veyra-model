# Product reality and observability map

**Scope:** shared facts and open questions for implementation under active Plan 07.  
**Authority boundary:** this is an implementation-facing handoff, not a complete current-game rules specification. Owner-attested behavior is identified separately from repository code behavior and historical sample observations.

## 1. Perspective model

| Perspective | What the record means | Private inventory authority |
|---|---|---|
| Spectator | `me` is the spectator account; public roster/log presentation may be visible | None for participant inventories |
| Attacking-side player | Current player-side response describes the authenticated viewer/current actor | That actor's same-response `me.skills` only |
| Attacking-side team leader | The authorized leader can use the current client to set autoplay | Still only the leader's own current actor inventory; leadership does not reveal other private kits |
| Defending-side player / game-managed Defense AI | Must be distinguished by the actual viewer/controller context | Do not infer private inventory from spectator observations |
| Teammate/opponent | Other participants in the same roster | Hidden/private unless a separately authorized source exposes them |

Never interpret an empty spectator `me.skills` as zero skills or a missing player-side read. Never infer another participant's loadout from class, role, historical actions or model defaults.

## 2. Historical corpus observations

Archive identity and corrected full-corpus audit:

- Filename: `ezyZip.zip`
- SHA-256: `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`
- Compressed: 502,170,934 bytes
- Expanded bytes read: 9,995,754,059
- ZIP members: 20/20 CRC-verified; 20 unique NDJSON shards
- Corrected parser/report: v1.0.3, exact source head `b517c73391f62faa79464558abb8dbaeb3dc956a`
- Full-corpus run: [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681)
- Rows: 7,581,330 valid; zero blank lines; zero malformed rows
- Family totals: logs 7,016,751; matches 29,756; turns 492,520; raw 42,296; misc 7. Per-shard and family totals reconcile to the same corpus row count.

The earlier full parse [#47737119808](https://github.com/AEG-1/veyra-model/actions/runs/47737119808) is retained as diagnostic history only: its converter incorrectly classified all rows as `misc`. Do not use that failed family inventory.

The corrected v1.0.3 report and manifest were directly inspected. Match-summary `d.ver` is present on all 29,756 match rows and is reported separately as 0.5.2.0 (10,191) and 0.5.3.0 (19,565). These are historical field observations, not a claim about the current live version. Match modes are solo=27,773 and team=1,983. Perspective is known only for raw rows (56 player; 42,240 spectator); logs, turns and matches remain unknown. Log `d.dt` values are timezone-naive; turn/raw `d.t` numeric units remain unverified; matches have no timestamp candidate. Cursor candidates exist for logs (`d.logId`) and raw (`d.state.last_log_id`) only. Raw `d.src` is absent on 12,135 rows. No timezone, epoch unit, perspective or cursor semantics are inferred beyond these observations.

Report SHA-256: `89bf6f90a07aa06960ae8ab90e6f4644fbf7a4ef6098b712967c7108431812f1`. Manifest SHA-256: `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`.

**Independent row-lineage verification:** [run #47826188036](https://github.com/AEG-1/veyra-model/actions/runs/47826188036) independently verified all 7,581,330 Parquet rows against the pinned ZIP. Every source shard/line coordinate is unique and accounted for once; byte offsets and row SHA-256 values match the original lines; all five family Parquet sizes, hashes, row counts and ZSTD descriptors reconcile. Compact lineage receipt artifact: `16063370512`.

**Remaining WP-A gates:** the Parquet bundle and compact report remain temporary Actions staging, not durable shared distribution. Raw-field privacy review is a separate, one-off read-only heuristic audit in [PR #215](https://github.com/AEG-1/veyra-model/pull/215); it cannot prove anonymity or authorize release. A second independent full-data review and durable distribution with independently verified release asset hashes/access are still required. Keep [Issue #148](https://github.com/AEG-1/veyra-model/issues/148) open and [PR #155](https://github.com/AEG-1/veyra-model/pull/155) Draft. Do not rerun the full corpus or start profiling, Work Packages B–D, mechanics promotion, training, holdout access or qualification under the current WP-A authorization.

Bounded sample:
- 97,602 records from the first up to 5,000 rows per shard; zero sample parse errors.
- Families: 1 header, 4,999 matches, 5,000 turns, 80,000 logs, 7,596 raw states and six ancillary rows.
- Header version `0.5.3.0`; sampled match summaries version `0.5.2.0`. Keep as separate observations.
- 7,588/7,596 raw rows are spectator view; all 7,588 of those have empty `me.skills`. The other eight rows are non-spectator enemy-side views and have eight skill entries.
- Match-summary skill fields have the same perspective dependence. Empty/null values where `mySide` and `myKey` are null are not negative inventory evidence.
- All 43 names in current `data/skill_book.json` occur in sampled `logs.details.skill.name`. This is observed historical presence only; it does not prove all class-kit memberships, legality or current version availability.
- Sampled logs include info, attack, advanced-resource, status, passive, heal, advanced-effect, equipment-passive, support, splash and revive families. Rare events should be surfaced with their source row and version, not generalized into trigger rates.

Potential mechanic candidates such as `Heal Block`, `Confusion`, display-only shield labels and delayed/effect lifecycle behavior require cross-checking. Their presence in old records does not prove that the current implementation is missing a rule; lack of a direct name in one inspected module does not prove there is no generic handler elsewhere.

## 3. Autoplay and AI/timeout handling

Owner clarification:
- Spectators cannot enable autoplay.
- The attacking-side authorized team leader can set autoplay through the existing client.
- The existing client already handles AI-defense/timeout-cycle detection/handling.
- Therefore autoplay is not a prerequisite for Veyra's core decision loop and should not trigger a new subsystem by default.

Repository adapter behavior:
- `runtime/adapters/game_client_state_adapter_research244.js` reads `match.auto_play` as a boolean diagnostic, binds `viewer.is_party_leader` to team request eligibility and keeps `viewer.can_act` as a separate UI diagnostic.
- It uses `me.skills` from the same response as the current viewer's inventory.
- The adapter's modeled request eligibility is based on viewer turn identity, actor alive state and party-leader authority for team matches; it does not treat autoplay as legality.
- These are repository code behaviors, not proof that the live game still serializes every field exactly this way.

Preserve `match.auto_play`, any team-autoplay field, `viewer.can_toggle_auto`, `viewer.is_spectator`, `viewer.side`, `viewer.is_party_leader` and turn identity with exact perspective. A spectator row with autoplay false and toggle permission false is expected. A true value may have been set by an authorized attacking-side leader; it does not imply spectator permission.

## 4. Existing client/API code surface

The current repository contains modeled contracts for:
- `runtime/adapters/game_client_state_adapter_research244.js`: state normalization, current-viewer skill descriptors, public roster, viewer-turn and team-leader handling, UI layout diagnostics and target pools.
- `runtime/adapters/game_client_action_transport_research245.js`: action request mapping, actor/turn checks, request correlation, explicit rejection/acceptance/ambiguous result classification and a hard-disabled production submission lock.
- `runtime/adapters/live_combat_stat_observation_research246.js`: observed combat-stat inputs and formula snapshots.
- `runtime/adapters/live_decision_observation_research248.js`: decision-time observation and source/perspective boundaries.
- `src/strategy/strategic_counterfactual_runner_research173.js`: bounded deterministic research runner. Its own header states that it is not a universal scheduler, resource simulator or authoritative legality provider.

These modules are useful source to inspect and baseline. They do not independently prove live endpoint availability, current server semantics, completeness of candidate actions or that a live POST was attempted/accepted.

### Owner-supplied Veyra userscript snapshot — 2026-12-07

The owner supplied ==UserScript==.txt, Veyra userscript version 2.9.28-dev.8, 386,890 bytes, SHA-256 f55f79b99bfc09153a6788e95a2be2ce95a0e7de8f775bb03e3edc23cc27b140. It targets the PvP and battle pages and contains a modular core/adapter API v1, the website-state adapter, the browser runtime, and fetch/POST integration for pvp_battle_state.php and pvp_battle_action.php.

The runtime's own code checks that the returned turn user ID matches st.me.user_id, that the turn side matches the viewer side, and that the controlled actor is alive and permitted to act before selecting and submitting a skill. It also checks selected actions against the legal-action set and sends an expected turn, request ID and CSRF token. These are implementation claims evidenced by this uploaded source; they are **not** independent evidence that the current game server accepts the schema or request semantics.

Two authorization gaps in the uploaded implementation must be fixed before it can satisfy the approved boundary: it does not pin the original account ID across the entire run/match (so an account switch could change the current st.me.user_id), and its party-autoplay branch checks can_toggle_auto but does not explicitly require is_party_leader. Team-wide controls must require both, and character actions must remain limited to the pinned account's own turn. The party-speed setting is enabled by default in this snapshot; it must be separated from core action selection and default off unless an explicitly authorized leader control is intentionally used.

This uploaded artifact is a Veyra integration source snapshot, not the game's own browser-client source, not a captured live state response and not a captured action result. Phase 1 therefore remains blocked on attributable current game-side source or a sanitized current live state/action capture.

The modeled endpoints are:
- `pvp_battle.php`: page/account identity
- `pvp_battle_state.php`: match/viewer/actor/turn/roster state and cursor-linked logs
- `pvp_battle_action.php`: selected skill-action request

The R245 transport contains an explicit production lock. No test or contributor should bypass it. An ambiguous response requires fresh-state reconciliation before retry; exact request acceptance and correlated resulting state are separate evidence items.

## 5. Current authority gaps to resolve

1. Verify the actual current game-side client code paths and/or a sanitized current live state/action capture for viewer roles, same-response `me.skills`, team-leader autoplay control and AI-defense/timeout-cycle handling. The owner-supplied Veyra userscript snapshot is integration evidence, not the missing game-side source/capture.
2. Verify which fields are current player-side vs spectator-only, including freshness, missing/null behavior and cursor completeness.
3. Verify the exact request/response schema and accepted/rejected/ambiguous semantics in the current client; do not infer from old captures or an adapter test.
4. Determine what current source is authoritative for mechanic definitions, or whether specific mechanics can only be established operationally through controlled server outcomes.
5. Reconcile `data/skill_book.json` provenance. The owner-supplied Veyra userscript 2.9.28-dev.8 snapshot has SHA-256 f55f79b99bfc09153a6788e95a2be2ce95a0e7de8f775bb03e3edc23cc27b140. Its embedded MODEL matches all 43 catalogue skill definitions and the shared barBonus, barBonusDef, roleOf and ult data. It contains 83 base class-kit memberships; skill_book.json contains 87, with only four additions: Revive for Cleric, Inquisitor and Saint, and Taunt for Paladin. The three Revive cells retain their Research.23 capture-audited annotation (capture files unavailable for independent inspection); Paladin Taunt remains reference-only. The snapshot has no `eng_v3dev.js` string, original source locator/hash or `build_model.py` contents. The current catalogue relationship is reconciled; the historical ancestor/build-input lineage remains explicitly unverified. See [the approved Phase 0 charter](PRODUCT_CHARTER.md).
6. Determine whether the current client already supplies an end-to-end product workflow beyond the modular browser decision library. Do not force the repository artifact layout to define the product surface.
7. Close the modeled action-path match-identity gap before any future transport authorization: reconcile every populated response identity with the requested match and bind that one identity throughout the decision.
8. Audit cost fallback semantics across R244/R245 so display defaults cannot turn missing/null/empty/false into factual zero values.
9. Add the currently absent behavioral adapter tests; exported symbol assertions are not proof of a working current-viewer-to-result path.

## 6. Smallest credible demonstrator

The preferred first slice is one owner-selected mode, one authenticated controlled actor and one bounded action family:

1. Read one fresh current player-side state response.
2. Bind exact account, actor, side, turn and freshness.
3. Use only that actor's returned inventory and public state fields that are actually present.
4. Construct and explain candidates only within the verified action/mechanic boundary.
5. Produce a recommendation without claiming the candidate set is exhaustive where it is not.
6. In a non-production controlled test, correlate the chosen request or user-executed action with acceptance/rejection and resulting state/log transition.
7. Test stale state, actor mismatch, target change, missing/null/empty/zero/false fields, explicit rejection, ambiguous timeout and reconciliation.

This is a decision-quality and observability proof, not global Engine qualification. Programmatic live action submission stays locked unless the owner separately authorizes a controlled test.

## 7. Historical vs current evidence checklist

- [x] Full archive SHA and ZIP CRC verification
- [x] Full NDJSON line parse and per-shard counts
- [x] Version, timestamp and cursor candidate inventory with unresolved semantics explicit
- [x] Perspective-stratified field inventory, preserving unknown buckets
- [x] Family-separated Parquet with all-row source-lineage verification
- [ ] Skill/effect/event coverage reports with no frequency-to-legality inference
- [ ] Current client role/permission/source map
- [ ] Same-response controlled-actor state and inventory proof
- [ ] Request acceptance/rejection/ambiguous response and transition correlation
- [ ] R508 historical compatibility baseline
- [ ] Owner-selected vertical slice and preregistered evaluation protocol

No item in this checklist alone authorizes roots/cohorts, protected holdout access, confirmatory model fitting, qualification, production submission or activation.
