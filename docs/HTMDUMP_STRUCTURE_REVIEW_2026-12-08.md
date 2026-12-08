# Pinned htmldump structure review — 2026-12-08

**Evidence class:** sanitized static-source structure only. This is not an authenticated current-client capture, a server-behavior observation, or an authorization result.

## Provenance

A read-only GitHub Actions run [#48003869732](https://github.com/AEG-1/veyra-model/actions/runs/48003869732) downloaded the three assets from the `htmldump` release, verified the release sizes and SHA-256 values below, and parsed each file as inert input. No HTML or JavaScript was executed and no game/site request was made by the scanner.

| Pinned asset | Bytes | SHA-256 |
|---|---:|---|
| `PvP_Pre_Season.html` | 233,136 | `69803d2a1664bd676a4e21de6feacdb6dcca647fdd8255529d12185b0155bc65` |
| `Solo_PvP_Match.html` | 205,101 | `11c23d54d3df2be57320bb7e1160ec5145e24d75854d3585fc6c281e63536d7e` |
| `my-file.txt` | 418,632 | `eeea8c232b7ddf5e63464130cccdf6f9316ea9699c9ae6a59f66dd91c4998cb9` |

The scanner wrote only `veyra-htmldump-structural-report.json` to artifact `sanitized-htmldump-structure` (ID `16142366463`, ZIP SHA-256 `5907bc6aff7a0d62e9df64547b502dec4ba86b1a90b9a5e82433bd2540f61786`). The archive contained one JSON file (6,486 bytes). Raw inputs were confined to the ephemeral runner and removed by an always-run cleanup step. No source file was uploaded.

The raw release assets have since been deleted from the `htmldump` release. The artifact is the retained evidence of this one successful scan; the scanner workflow's PR path now runs its synthetic contract tests without re-downloading deleted inputs. A manual source scan can run only if the pinned release assets are restored through an authorized process.

## Structural counts

| Page | Forms | Hidden inputs | Scripts | Fetch call sites | Fetch sites with nearby POST method pattern |
|---|---:|---:|---:|---:|---:|
| Pre-season HTML | 18 (17 POST, 1 GET) | 45 | 13 (11 inline, 2 external) | 11 | 10 |
| Solo match HTML | 1 GET | 1 | 13 (11 inline, 2 external) | 11 | 10 |
| `my-file.txt` | 1 GET | 1 | 14 (11 inline, 3 external) | 11 | 10 |
| **Total** | **20 (17 POST, 3 GET)** | **47** | **40 (33 inline, 7 external)** | **33** | **30** |

The debug-marker counter found 30 Eruda/Chobitsu references in `my-file.txt`; none in the other two files. This file parses as a third HTML document rather than a plain-text report.

Other inert source-reference totals were: nine `document.cookie` references, 16 CSRF-term references, 19 user-ID-term references, and 22 local-storage references. No WebSocket or EventSource constructors were detected. These are occurrence counts only; the report did not record any actual cookie, token, account value, input name/value, URL, or script source.

## Interpretation limits

- “Fetch call site with nearby POST method pattern” is a bounded static-text heuristic. It is not proof that a request executed, reached a server, succeeded, or used a particular endpoint.
- Form and input counts describe markup structure, not valid controls, current permissions, server acceptance or a usable automation flow.
- The three assets are not provenance-complete authenticated capture receipts. The debug-instrumented duplicate is not a canonical source fixture.
- The report deliberately omits raw markup, input names and values, cookies, CSRF/session/account values, query strings, fragments, endpoint hosts and script URLs.
- This result does not change the current-client capture blocker. The last approved protected-main capture [#47995253329](https://github.com/AEG-1/veyra-model/actions/runs/47995253329) reached same-origin `GET /signin.php` and received HTTP 403 with no form controls; authentication was not attempted, no credentials were read, and no sign-in POST was allowed. The release-asset deletion does not change that sign-in condition. Per #152's stop rule, do not retry that unchanged route or try an alternate route to work around it.
