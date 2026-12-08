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

The real-artifact result from the exact PR analysis head is recorded below after the pinned run completes. The generated aggregate table includes:
- perspective, allow-listed viewer side, is_party_leader, can_act, and can_toggle_auto;
- same-row auto_play, party_auto_play, fast_enemy_turns, and fully_player_controlled;
- solo_control_mode as the fixed shape category string:nonempty_string, never the source value;
- caravan_auto_play as an explicit boolean state when present, or the separate category missing.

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
