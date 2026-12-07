# Product reality and observability map

This document is a technical reference for what each source can prove. The standing objective, rules and acceptance criteria live in [Operating Plan 07](../PLAN.md); the live task queue, primary assignments and READY/BLOCKED/COMPLETE handoffs live in the [shared dispatch backlog #148](https://github.com/AEG-1/veyra-model/issues/148).

## 1. Perspective model

| Viewer/context | Can support | Cannot support |
|---|---|---|
| Authenticated player | Its own same-response private inventory, turn ownership and visible state | Private inventory of teammates/opponents |
| Spectator | Public roster, event/log and visible match state | Another participant's private skills or action authority |
| Attacking-side team leader | Leader-authorized team controls when the server permission is also true | Private inventories of other team members |
| Game-managed Defense AI | Only behavior attributable to actual server/client controller context | Assumed human-player behavior |

An empty spectator `me.skills` array is not proof that combatants have no skills. Team-wide controls must require both leader identity and server permission. Existing AI-defense/timeout-cycle handling is a capability to preserve and baseline, not a dependency for choosing a move.

## 2. Historical corpus

The pinned source archive is `ezyZip.zip`, SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`. Corrected conversion run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681) parsed 7,581,330 rows with zero blank/malformed lines and 20/20 ZIP member CRCs:
- logs 7,016,751
- matches 29,756
- turns 492,520
- raw 42,296
- misc 7

All rows passed source-lineage verification in [#47826188036](https://github.com/AEG-1/veyra-model/actions/runs/47826188036). The existing Parquet bundle is Actions artifact `16062205690`, 633,949,429 bytes; current expiry is 2027-01-06. No reconversion is required for analysis.

Match summaries record versions 0.5.2.0 (10,191) and 0.5.3.0 (19,565), and modes solo=27,773/team=1,983. Perspective is known only for raw snapshots (56 player, 42,240 spectator); logs, turns and matches remain unknown. Log `d.dt` is timezone-naive; turn/raw numeric timestamp units remain unverified; match summaries have no timestamp candidate. Candidate cursors exist for logs and raw only. Do not infer timezone, epoch, current version, private inventory or cursor semantics from these fields.

Match/log aggregate analysis is being continued in [PR #248](https://github.com/AEG-1/veyra-model/pull/248); the remaining turns/raw/misc analysis is in [Issue #252](https://github.com/AEG-1/veyra-model/issues/252). Outputs are aggregate-only.

## 3. Current client and endpoints

The owner-supplied Veyra userscript snapshot 2.9.28-dev.8 (386,890 bytes; SHA-256 `f55f79b99bfc09153a6788e95a2be2ce95a0e7de8f775bb03e3edc23cc27b140`) is VEYRA integration source, not the game's current browser-client source or a captured live server response.

Modeled integration paths include:
- `pvp.php`: lobby/match surface
- `pvp_battle.php`: battle surface
- `pvp_battle_state.php`: viewer/actor/turn/roster state and cursor-linked logs
- `pvp_battle_action.php`: character action request

The current source-capture thread is [Issue #152](https://github.com/AEG-1/veyra-model/issues/152). There is no external game build to obtain: the repository capture source uses the existing Actions login secrets to capture real external JavaScript assets and sanitized state/API shape summaries. The battle page is part of standard authenticated capture, not an optional owner-gated mode. Lead context is dusk-wolf; all agents may contribute.

## 4. Capture and runtime safety

Capture uses one same-origin sign-in POST. After login, all capture requests are same-origin GET/HEAD. Gameplay action/mutation endpoints are blocked; no game action or account/team setting is changed during source capture. Retain bounded external JavaScript source plus exact hashes and a manifest, and sanitized JSON schema/type summaries. Do not retain authenticated HTML, inline scripts, raw state values, account/player records, cookies, headers, CSRF values, HAR or screenshots.

A visible UI control, modeled adapter or source code does not prove server acceptance. Correlate exact requests with explicit server responses and subsequent state/log transitions. Ambiguous outcomes require a fresh-state reconciliation before any separate live runtime decision.

## 5. Persistent team and active collaboration

WerewuIf, replithater and dusk-wolf are persistent research/engineering agents with different areas of strongest context, not exclusive scopes. All can investigate, implement, test, review and help across match/logs, turns/state, current-client capture, automation and integration. Current threads are PR #248 and Issues #148/#152/#252/#254; these organize work but do not restrict who can contribute. Each task has one accountable primary assignee, while cross-team contribution remains open. At completion, blockage or loss of a clear next task, agents post an event-driven handoff in #148; the lead assigns the next concrete deliverable, or the worker self-claims the highest-priority unclaimed item if the lead is unavailable. Completion never ends an agent's role.

The <=15-minute timeout applies only to individual automated Actions jobs, not workers or research. Independent machine jobs run concurrently with selective retries. Source capture remains a separate concurrent workflow.

The privacy scan receipt reports personal-data-like and participant/identifier field patterns and does not authorize publication of raw data. That publication warning does not block internal aggregate analysis.
