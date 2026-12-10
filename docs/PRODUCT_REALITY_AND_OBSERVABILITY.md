# Product reality and observability map

This document is a technical reference for what each source can prove. The standing objective, rules and acceptance criteria live in [Operating Plan 07](../PLAN.md); the live task queue, primary assignments and READY/BLOCKED/COMPLETE handoffs live in the [shared dispatch backlog #492](https://github.com/AEG-1/veyra-model/issues/492).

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

Current-client page/script/state evidence is accepted from the owner-approved alternative receipt below; the former credentialed live capture job has been retired. There is no external game build to obtain. The workflow file `.github/workflows/phase1-readonly-client-capture.yml` now runs credential-free local syntax/contract checks only and cannot dispatch a live capture. The approved source is the exact owner-supplied, logged-in DevTools observation linked below; no additional live retries are planned.

### Owner-approved alternative: manual GET-only observation (2026-12-08)

Issue [#329 comment 7527176800](https://github.com/AEG-1/veyra-model/issues/329#issuecomment-7527176800) contains the original sanitized DevTools receipt generated at `2026-12-08T18:37:41.284Z`, explicitly scoped as `manual_logged_in_browser_devtools_get_only`. The owner explicitly approved it as the §10 item 1 alternative source in [the acceptance PR comment](https://github.com/AEG-1/veyra-model/pull/503#issuecomment-7574598486). Its normalized, versioned JSON copy is [`docs/evidence/current-client/manual-devtools-2026-12-08.json`](evidence/current-client/manual-devtools-2026-12-08.json), SHA-256 `5092060c26ed362aba617894bd3528b1aba3aebcd83c28d5b6b5e3b547b5fc0a`. The approval reference, source identity, timestamp and digest are also bound in `work/CURRENT_ENGINE.json`.

The receipt reports:
- Same-origin lobby `GET /pvp.php` and battle-page `GET /pvp_battle.php` both returned HTTP 200. It observed 17 forms / 12 scripts on the lobby page and 1 form / 12 scripts on the battle page.
- One external JavaScript asset was fingerprinted in memory: 2,819 bytes, SHA-256 `2549ee5fc8e3143025cd77fd042efc02b5e5ffd3f5d62007114dad175b5ab9d1`. No script body or asset path was retained.
- Same-origin `GET /pvp_battle_state.php` returned HTTP 200 with parseable JSON. Its allowlisted shape includes numeric `me.user_id` and `turn.user_id`; `me.skills[]` entries with string `id`, `name`, `type`, `target` and numeric `cost` / `resource_cost`; roster `effects[]`; and cursor-linked `new_logs[]` with nested skill/target objects.
- The battle-page static-signal scan detected references consistent with the state endpoint, action endpoint, log cursor, turn identity, team-control permission, current-actor skills and cost descriptors. These are static script signals only; they do not show that an action request was sent or accepted.

**Keep the limits explicit.** This GET-only observation does not establish the exact `POST /pvp_battle_action.php` payload, headers, CSRF handling, response schema, server acceptance/rejection behavior or resulting action transition. The action-endpoint signal is not a request trace. The allowlisted shape uses wildcard paths and truncates log samples; it does not enumerate every response field. In particular, no explicit `requires_full_resource` / advanced-skill metadata field was observed in this receipt, so those descriptors remain unknown rather than absent. The party-leader static signal was not detected; that does not prove the server state lacks a leader field.

The receipt marks page HTML, inline script bodies, response bodies, cookies, authorization headers, CSRF values, request bodies, HAR, screenshots, source excerpts, external asset paths and account/match identifiers as not retained. That minimization is part of the accepted alternative. The separate reviewed-main capture last reached same-origin `GET /signin.php` and received HTTP 403 with no usable form controls; those runs are historical diagnostics. This receipt closes the current-client page/script/state-shape capture deliverable, but does not prove action POST/CSRF/server acceptance or a resulting action transition. Those semantics remain unknown and fail closed.

## 4. Capture and runtime safety

Capture uses one same-origin sign-in POST. After login, all capture requests are same-origin GET/HEAD. Gameplay action/mutation endpoints, unknown routes and cross-origin redirects are blocked; no game action or account/team setting is changed. The collector inspects a bounded number/size of external JavaScript assets in memory and records hashes, size/type and safe static signals with sanitized JSON schema/type summaries. It does not retain raw JavaScript bodies, authenticated HTML, inline scripts, raw state values, account/player records, cookies, headers, CSRF values, HAR or screenshots.

A visible UI control, modeled adapter or source code does not prove server acceptance. Correlate exact requests with explicit server responses and subsequent state/log transitions. Ambiguous outcomes require a fresh-state reconciliation before any separate live runtime decision.

## 5. Persistent team and active collaboration

Contributors are cross-functional; initial areas of experience are context, not exclusive scopes or permanent assignments. Anyone may investigate, implement, test, review, pair or take over from the last published branch/commit/artifact. Issue #492 is the live dispatch queue; after a milestone or when blocked, an agent selects the highest-impact unfulfilled, unowned, actionable work there. The Tech Lead can help coordinate and integrate but does not assign or gate routine work. If any person is absent, independent work continues and takeovers use published state. Completion never ends an agent's role.

Short Actions jobs are preferred only when a correct natural split is efficient. Longer, including multi-hour, runs are valid when partitioning adds overhead or threatens join correctness. A running job is never a team-wide hold: agents continue independent work, reuse successful artifacts and rerun only affected work.

The privacy scan receipt reports personal-data-like and participant/identifier field patterns and does not authorize publication of raw data. That publication warning does not block internal aggregate analysis.
