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

Archive identity (public release asset; source identity, full ZIP CRC verification and every-line parse completed in workflow #47737119808; family/schema acceptance failed):
- Filename: `ezyZip.zip`
- SHA-256: `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`
- Compressed: 502,170,934 bytes
- Expanded: 9,995,754,059 bytes
- 20 NDJSON shards
- **Shared source:** unchanged `ezyZip.zip` is available from the public [dataset release asset](https://github.com/AEG-1/veyra-model/releases/download/dataset/ezyZip.zip). The full-corpus CI independently downloaded 502,170,934 bytes and passed SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`.
- **Full integrity/parse:** completed in #47737119808: exact archive size/SHA-256 verified, 20/20 ZIP members CRC-checked, and 7,581,330 nonblank rows parsed with zero malformed/blank lines.
- **Family/schema acceptance:** failed. The converter classified all 7,581,330 rows as `misc`, with zero matches/turns/logs/raw and no version/timestamp observations. Do not use that output as a corpus inventory.
- **Independent schema diagnosis:** Issue #163 / PR #167 verified the source independently and sampled 64 rows from each shard (1,280 total). Every sampled root row has an outer `{d,s}` envelope; existing family shapes occur under `d` and `d.state`. This explains the root-classifier miss but is not a population-wide recount or Phase 2 acceptance.
- The 97,602-row initial sample remains a separate bounded sample and is not a substitute for corrected full-corpus conversion.
- **Derived-data storage:** no validated Parquet outputs or accepted full-corpus manifest are available yet. Any 30-day Actions artifact is temporary staging, not durable team storage. Transfer validated outputs to approved external storage and verify their hashes/access before closing Work Package A.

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

The modeled endpoints are:
- `pvp_battle.php`: page/account identity
- `pvp_battle_state.php`: match/viewer/actor/turn/roster state and cursor-linked logs
- `pvp_battle_action.php`: selected skill-action request

The R245 transport contains an explicit production lock. No test or contributor should bypass it. An ambiguous response requires fresh-state reconciliation before retry; exact request acceptance and correlated resulting state are separate evidence items.

## 5. Current authority gaps to resolve

1. Verify the actual current client code paths for viewer roles, same-response `me.skills`, team-leader autoplay control and AI-defense/timeout-cycle handling. Pin exact source/version or owner-supplied source artifact.
2. Verify which fields are current player-side vs spectator-only, including freshness, missing/null behavior and cursor completeness.
3. Verify the exact request/response schema and accepted/rejected/ambiguous semantics in the current client; do not infer from old captures or an adapter test.
4. Determine what current source is authoritative for mechanic definitions, or whether specific mechanics can only be established operationally through controlled server outcomes.
5. Reconcile `data/skill_book.json` provenance without selecting one account by assumption. The current file's metadata attributes skill definitions to an `eng_v3dev.js MODEL block`; the owner also describes the catalogue/rules as reconstructed from historical logs. The file was first added as a single JSON blob in repository import commit `7e57c30e9339b4099eb5196e2c9cf06db0979b61`; its registered SHA-256 is `48b8a6618849968123595abecdefb4fafa418ac9d019f4f4ea39c6705aefaf74`. The current main tree and accessible file history contain no `eng_v3dev.js` artifact or source locator/hash, so the original source attribution is not independently corroborated. The file contains 43 skill definitions, 12 class kits and 87 membership cells; the file metadata marks only the three Revive memberships (Cleric, Saint, Inquisitor) as capture-audited, leaving 84 reference-only. All 43 names occur in the bounded historical log sample, which supports historical presence only, not source lineage, kit completeness, legality or current availability. Ask the owner for the exact `eng_v3dev.js` artifact/version/hash or original locator and a field-level explanation of which definitions came from that model versus log reconstruction.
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
- [ ] Version/build/time inventory with unresolved discrepancies explicit
- [ ] Perspective-stratified field inventory
- [ ] Family-separated Parquet with row-level lineage
- [ ] Skill/effect/event coverage reports with no frequency-to-legality inference
- [ ] Current client role/permission/source map
- [ ] Same-response controlled-actor state and inventory proof
- [ ] Request acceptance/rejection/ambiguous response and transition correlation
- [ ] R508 historical compatibility baseline
- [ ] Owner-selected vertical slice and preregistered evaluation protocol

No item in this checklist alone authorizes roots/cohorts, protected holdout access, confirmatory model fitting, qualification, production submission or activation.
