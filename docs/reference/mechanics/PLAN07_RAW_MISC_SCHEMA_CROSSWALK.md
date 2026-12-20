# Plan 07 raw/misc schema-presence crosswalk

## Accepted source and analysis receipt

This is a historical source-shape inventory only. It does not establish live-client semantics, authenticated state, actor/turn joins, server permission, mechanics formulas, or authorization.

- Pinned corpus artifact: Actions artifact `16062205690`, produced by source run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681)
- Source archive SHA-256: `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`
- Parser manifest SHA-256: `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`
- Analyzer code SHA-256: `5f2aa9ae201a71b2fcc22efcc14841abb3b471e68ee2387b8b42982dd25074f1`
- Corrected PR-head analysis run: [#48128271294](https://github.com/AEG-1/veyra-model/actions/runs/48128271294), head `26fcfbdaa0a409bf57b9883df0ec85e0feb7c2df`
- Aggregate-only output artifact: `16198699041` (`veyra-pinned-raw-misc-schema`), SHA-256 `4058d3f12c7cb5eae7d4d542c20ccb150a24d381320cb29c9b14f87adfbf3b4c`
- Corrected analysis run completed successfully: synthetic analysis tests and the one-download pinned artifact job both passed; match/log and WPR analysis receipts were also uploaded.

## Field-path inventory

The analyzer reads only the two pinned Parquet families and reuses the static schema-key redaction allowlist from `audit_raw_privacy.py`. It does not reconvert or redownload the original archive.

| Family | Row denominator | Observed sanitized field paths | Parquet bytes | Parquet SHA-256 |
|---|---:|---:|---:|---|
| raw | 42,296 | 373 | 25,628,590 | `766137234de96b43ec684702299c6f8cd14c57b52bbe1e67f87d565b9a5d7d1c` |
| misc | 7 | 204 | 113,823 | `591844a352c17183dea44234d61463147e46e327c86006856dc2517a0e377e7e` |

The full path-by-path table, type/shape counts, row-presence counts, and source file identities are in the aggregate JSON/Markdown artifact above. No paths were truncated. Unknown or dynamic object keys are collapsed to `{redacted_key}`.

For every emitted field path, `rows_present + rows_absent = family row denominator`. Field presence is counted at most once per row. Nested value-type/shape counts are *occurrences*, not rows, so they may exceed the row denominator when arrays repeat a path. The report preserves null, boolean true/false, zero/nonzero numbers, empty/nonempty strings, arrays and objects, and malformed JSON-number/type states separately.

## Existing raw automation paths

These five fields have an explicit boolean contract in the existing raw automation crosswalk. The new inventory independently reproduces the whole-family marginals:

| Raw path | Rows present | Rows absent | True | False | Null | Malformed |
|---|---:|---:|---:|---:|---:|---:|
| `d.state.match.auto_play` | 42,296 | 0 | 13,383 | 28,913 | 0 | 0 |
| `d.state.match.party_auto_play` | 42,296 | 0 | 2,282 | 40,014 | 0 | 0 |
| `d.state.match.fast_enemy_turns` | 42,296 | 0 | 20,979 | 21,317 | 0 | 0 |
| `d.state.match.fully_player_controlled` | 42,296 | 0 | 0 | 42,296 | 0 | 0 |
| `d.state.me.caravan_auto_play` | 17,563 | 24,733 | 0 | 17,563 | 0 | 0 |

The `caravan_auto_play` absent count remains distinct from explicit false. These are full-family marginals, not a same-row relationship to an individual viewer, owner, turn, permission or actor. The already-merged PR #331 same-row automation/viewer cross-tab remains the source for those previously reported tuples; this inventory does not replace it.

## Misc shape examples

The seven misc rows contain 204 sanitized paths. Some single-row structures contain repeated nested occurrences: for example, `d.cls.{redacted_key}` is present on one row with 12 nested object occurrences; `d.matchup.{redacted_key}` is present on one row with 144 occurrences; and `d.skill.{redacted_key}` is present on one row with 80 occurrences. Dynamic key segments remain redacted. These counts describe source structure only; they do not establish class/skill mechanics, values, formula semantics or mapping coverage.

## WPR disposition from the same corrected run

The companion WPR readiness artifact `16198303512` retains:

- `baseline_decision = not_fit_shared_root_ancestry_unverified`
- Six actor-connected components; the largest contains approximately 99.925% of eligible matches.
- The candidate `matches.d.sessionId` links multiple actor components into one candidate component, but `root_identity_established = false`. Co-occurrence is not proof of shared initial-state ancestry.
- No untouched confirmation partition; qualification remains `not_assessed`.

This scan does not relax that no-fit disposition or promote historical outcomes into optimal-action labels.

## Privacy and interpretation boundary

- No raw source rows, source values, participant/player/account identifiers, names, credentials, cookies, tokens, or raw Parquet are written to the report or repository.
- Static field names survive only via the existing allowlist; unknown/dynamic keys collapse to a generic placeholder.
- No joins across raw, turns, matches, accounts or participants are introduced.
- No timestamp units/order, live-client semantics, permissions, action eligibility or current source contract are inferred.
- This is an input inventory for the broader #252 mechanics/path-signature census, not a completed mechanics census or Plan 07 final acceptance.
- Production submission and activation remain disabled.
