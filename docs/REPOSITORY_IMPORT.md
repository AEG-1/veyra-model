# Minimal repository import checklist

## Active authority

- Repository: [AEG-1/veyra-model](https://github.com/AEG-1/veyra-model)
- Default branch: `main`
- Active requirements: root [`PLAN.md`](../PLAN.md), VEYRA Operating Plan 06 (locked).
- This repository currently contains governance and source contracts; it is not yet a runnable Engine checkout.

## One cumulative Engine baseline

The current locally verified cumulative Engine is **R501**, built directly on the exact R500 parent. Import this one cumulative file only:

- Repository file: `Veyra_Headless_Automator_R501.cjs`
- Engine bytes: 12,702,876
- Engine SHA-256: `9f1e76bcc4784af01badd038df1710e0d5a7b3f1efd18124dfbf12e21cc8db0b`
- Immediate R500 parent SHA-256: `7fb359c817af4e2d1d55a70ea15afd96f71d577f8f0888fdbecf88a896842da0` (lineage identity only; do not import a parallel R500 Engine snapshot).
- Locked Plan 06 SHA-256: `611a8792b83405660409a12c8535b9a446a4b4f4af9054ba7c81d8038f8c9b96`
- Exact two-file handoff ZIP SHA-256: `356f356c37ac0a6040a573c7a8d2db3ea4bbfbfa12b702d549612c58d5253aef`

The Engine ZIP itself must contain exactly `Veyra_Headless_Automator_R501.txt` and `PLAN.md`, with `PLAN_SHA256=611a8792b83405660409a12c8535b9a446a4b4f4af9054ba7c81d8038f8c9b96` in the ZIP comment. It was checked for exactly two root entries and ZIP integrity.

## Minimal reproducibility scope

1. Import the exact R501 cumulative Engine and verify byte count and SHA-256.
2. Retain only the frozen R461 audit/replay fixture required by the R496/R497 self-tests, the minimum R496/R497 tools/templates/receipts needed to reproduce those self-tests, and their exact manifests. R461 is audit-only, not another active Engine.
3. Preserve the R500 package and R501 local test receipts as verified handoff evidence, not as duplicate Engine versions in the repository.
4. R501 fast and slow tests both pass locally. Each includes 6/6 offline-provider regression checks; this is not root qualification.
5. Re-run syntax, fast, slow and frozen-source self-tests from the imported GitHub checkout before calling the import complete.

Do not import R460 or other intermediate Engine snapshots, predecessor-report collections, R507/R508/R509 run diaries, duplicate plans or raw capture archives. Import source/test artifacts only when required to reproduce an active acceptance check.

## Source and credential handling

The [Game API and UI source contract](GAME_SOURCE_AND_UI_CONTRACT.md) records endpoint/field semantics and their evidence limits. Keep raw HAR files, cookies, authorization headers and private captures local. Publish only sanitized request metadata, approved response evidence, manifests and integrity receipts.

## Acceptance state

R501 is verified locally but is **not yet committed to GitHub**. Until the exact source and minimum required fixtures are imported and tests pass from this checkout, do not describe the repository as runnable or the Engine as independently reproduced from GitHub. Current source-intake status remains zero captures, zero validated identity snapshots, zero linked cursor matches and zero Tier 0 roots. Production submission and activation remain hard-locked.
