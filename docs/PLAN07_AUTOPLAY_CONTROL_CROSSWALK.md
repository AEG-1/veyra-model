# Plan 07 — raw automation-setting and viewer-control crosswalk

**Evidence class:** pinned historical raw-snapshot field/value-state observations plus a same-row aggregate cross-tab. This is not a current-client capture, authorization study, action-acceptance result, or production permission contract.

## Inputs and provenance

- Source workflow run: https://github.com/AEG-1/veyra-model/actions/runs/47816824681
- Full-corpus artifact: **16062205690** (raw.parquet is one family inside the artifact; no reconversion is performed).
- Sanitized coverage artifact: **16062205698**, manifest SHA-256 **4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72**.
- Source archive SHA-256: **0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3be0053**.
- Parser: v1.0.3; raw snapshot denominator: **42,296** (56 player-perspective; 42,240 spectator-perspective).
- Raw Parquet identity, verified by the manifest-bound analysis: 25,628,590 bytes; SHA-256 **766137234de96b43ec684702299c6f8cd14c57b52bbe1e67f87d565b9a5d7d1c**.

The new summarizer reads the Parquet original_json column in bounded batches on the existing pinned-analysis runner. It verifies manifest/archive/Parquet identity and reports only allow-listed categorical labels and counts. No raw rows, identifiers, usernames, match keys, raw solo_control_mode strings or arbitrary side strings are serialized.

## Perspective-specific value-state observations

| Raw field | Player rows (56) | Spectator rows (42,240) | Presence / interpretation boundary |
|---|---:|---:|---|
| **match.auto_play** | false 27; true 29 | false 28,886; true 13,354 | Present on all rows; match setting state, not proof of who set it |
| **match.party_auto_play** | false 37; true 19 | false 39,977; true 2,263 | Present on all rows; separate from the ordinary match autoplay flag and viewer permission |
| **match.fast_enemy_turns** | false 35; true 21 | false 21,282; true 20,958 | Present on all rows; no turn-scheduling semantics inferred from the name |
| **match.solo_control_mode** | nonempty string 56 | nonempty string 42,240 | Present on all rows; raw values withheld and no category mapping inferred |
| **me.caravan_auto_play** | false 24; missing 32 | false 17,539; missing 24,701 | Present on 17,563/42,296 rows only; every present value is false. Missing is not false |
| **match.fully_player_controlled** | false 56 | false 42,240 | Present and false on every raw snapshot; not a substitute for individual viewer/leader flags |

These are separate marginal distributions. The equal/different marginals do not prove any same-row combination; the aggregate cross-tab below measures the combinations directly without identifying a viewer or match.

## Same-row cross-tab

Exact-head run [#48073420652](https://github.com/AEG-1/veyra-model/actions/runs/48073420652) completed successfully on PR head `1cabcb27d633a99b635dc203c4f7a48d619a601d`. It downloaded the existing pinned full-corpus artifact once, ran the synthetic tests, match/log + raw automation cross-tab analysis, and separate WPR readiness analysis, then uploaded aggregate-only receipts.

- Combined match/log/raw automation report: artifact **16173518556**, 6,949-byte ZIP, SHA-256 **5ba71b0621cb1fa6b517ac81edc9d27c7f126cc374d56ed7939e45dc8704fa07**. It contains only a 26,978-byte JSON and an 8,895-byte Markdown report.
- WPR readiness report: artifact **16173568490**.
- Raw Parquet: 25,628,590 bytes / SHA-256 **766137234de96b43ec684702299c6f8cd14c57b52bbe1e67f87d565b9a5d7d1c**.
- Coverage manifest SHA-256: **4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72**.

The generated cross-tab has **19 cells** and conserves all 42,296 rows. Its dimensions are perspective, allow-listed viewer side, is_party_leader, can_act, can_toggle_auto, auto_play, party_auto_play, fast_enemy_turns, solo_control_mode shape, caravan_auto_play state and fully_player_controlled.

| Perspective | Side | Leader | Can act | Can toggle auto | Auto play | Party auto | Fast enemy | Caravan auto state | Rows |
|---|---|---:|---:|---:|---:|---|---:|
| Player | Ally | false | true | true | true | false | false | missing | 1 |
| Player | Enemy | false | false | false | false | false | false | false | 5 |
| Player | Enemy | false | false | false | false | false | false | missing | 1 |
| Player | Enemy | false | false | false | false | false | true | false | 9 |
| Player | Enemy | false | false | false | false | false | true | missing | 12 |
| Player | Enemy | false | false | false | true | false | false | false | 4 |
| Player | Enemy | false | false | false | true | false | false | missing | 5 |
| Player | Enemy | true | false | false | true | true | false | false | 6 |
| Player | Enemy | true | false | false | true | true | false | missing | 13 |
| Spectator | Spectator | false | false | false | false | false | false | false | 3,638 |
| Spectator | Spectator | false | false | false | false | false | false | missing | 3,815 |
| Spectator | Spectator | false | false | false | false | false | true | false | 8,847 |
| Spectator | Spectator | false | false | false | false | false | true | missing | 12,111 |
| Spectator | Spectator | false | false | false | true | false | false | false | 4,003 |
| Spectator | Spectator | false | false | false | true | false | false | missing | 7,088 |
| Spectator | Spectator | true | false | false | false | false | false | false | 247 |
| Spectator | Spectator | true | false | false | false | false | false | missing | 228 |
| Spectator | Spectator | true | false | false | true | true | false | false | 804 |
| Spectator | Spectator | true | false | false | true | true | false | missing | 1,459 |

Every row has solo_control_mode as a nonempty string (the content is withheld) and fully_player_controlled=false. Only one raw row (player/ally) has can_act=true and can_toggle_auto=true; those two flags are false in the other 42,295 rows. The 2,282 rows with party_auto_play=true (19 player-perspective, 2,263 spectator-perspective) all have is_party_leader=true in that snapshot, but also have can_act=false and can_toggle_auto=false. The table reports both viewer fields in each joint cell; in particular, the one player/ally row has can_act=true and can_toggle_auto=true while the match auto_play setting is true. Thus a true party-autoplay setting is not evidence that the current viewer can toggle it. Match auto_play is true in 29 player-perspective and 13,354 spectator-perspective snapshots; it is a match-state observation, not evidence of who set it. Fast-enemy-turns is true in 21 player and 20,958 spectator snapshots.

caravan_auto_play is present only on 17,563 rows and is false on every present row. It is missing on 24,733 rows (32 player and 24,701 spectator); absence is not false. The solo_control_mode string values are never emitted or classified beyond their nonempty-string shape.

The synthetic tests prove that identical marginals can conceal different joint combinations, that absent caravan state differs from false, that malformed booleans fail closed, and that side/mode source strings are not emitted. The real pinned cross-tab reconciles every field-state marginal and the player/spectator denominators with the independently pinned coverage manifest.

## Maintained contract and interpretation

The canonical contract already keeps match.auto_play, any team autoplay setting, viewer.can_toggle_auto, viewer.is_spectator, viewer.side, viewer.is_party_leader, and turn.user_id / turn.side distinct. The inspected R244 adapter:
- normalizes match.auto_play as an optional boolean diagnostic;
- checks viewer.can_act === true, own-turn identity and me.alive === true in its client-side turn-use calculation;
- blocks manual action generation while match autoplay is active;
- retains can_act and can_toggle_auto separately in its viewer diagnostics.

The R245 transport comments explicitly keep viewer.can_act and match.auto_play as diagnostics rather than action-authority gates. These reviewed source surfaces do not establish a consumer or server contract for the historical party_auto_play, fast_enemy_turns, solo_control_mode, or caravan_auto_play fields. The static contract's role-aware autoplay note is not independently corroborated by this historical cross-tab.

In particular, match-level autoplay settings appear in spectator-perspective snapshots as well as player-perspective snapshots. This demonstrates why a true match-setting value must not be treated as proof that the current snapshot viewer can enable, disable, or control that setting. A historical viewer flag is not a server permission response.

## Disposition

- **Observed:** per-perspective raw setting/value-state marginals and the same-row aggregate cross-tab in the linked pinned-analysis receipt.
- **Supported code boundary:** current R244/R245 paths keep match autoplay, viewer toggling and ordinary action eligibility separate.
- **Unresolved:** who set each historical match-level setting, the semantics of party_auto_play / fast_enemy_turns / solo_control_mode / caravan_auto_play, the server permission required to change team-wide settings, and whether any setting changes are accepted by the current client/server.
- **Not established:** authenticated account/owner identity, turn-to-raw snapshot linkage, match/actor joins, source version semantics beyond the pinned parser report, or action permission.

No runtime behavior, model vocabulary, action transport, server permission gate or production lock is changed by this evidence slice. Production submission and activation remain disabled.
