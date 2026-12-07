# Current work status

**Active authority:** [Operating Plan 07](../PLAN.md), owner-directed successor merged to `main` as `15ff28775c6c812048d9088a1ab0ed712f3b301d`.  
**Plan SHA-256:** `8f665bcb6e52316c210c3131b3d846fd4f89c9b0943af07c05d0e35bc39c308e`.  
**Historical predecessor:** [Plan 06, preserved verbatim](../history/PLAN_06_LOCKED.md), prior SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`.  
**Rebaseline PR:** [#151](https://github.com/AEG-1/veyra-model/pull/151), merged.  
**Plan 07 post-merge CI:** [run #47725765341](https://github.com/AEG-1/veyra-model/actions/runs/47725765341) passed on merge commit; manifest update [run #47725828736](https://github.com/AEG-1/veyra-model/actions/runs/47725828736) also passed.

## Historical corpus storage blocker

The original `ezyZip.zip` (502,170,934 bytes; SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`; 9,995,754,059 expanded bytes) remains in the current ChatGPT working storage only. It is **not yet hosted in a durable team-shared location**, so collaborators cannot retrieve it from this repo's manifest alone. Do not treat the description, hash or local sandbox link as a shared backup. Upload the unchanged original to a shared object store, create a contributor-accessible download link, verify a complete download and matching SHA-256, then record that exact URI here and in Issue #148. Do not delete the local copy until remote verification succeeds.

## Active work queue

1. **Issue #152 — current-client role and observability audit**, assigned to WerewuIf. Read-only audit of the current client source, same-response actor state, spectator/player/team-leader permissions, autoplay, AI-defense/timeout cycle, match identity, cursor and action outcomes. Do not claim live verification without the source/build evidence.
2. **Issue #153 — R245 match identity and cost unknownness**, assigned to replithater. Bind every populated response match ID to the requested match before engine input/policy; preserve absent/null/empty/false costs distinctly; register injected/no-network behavioral tests. Keep production POST locked.
3. **Issue #148 — historical corpus Work Package A**, assigned to dusk-wolf. Read-only full archive SHA/CRC/line parse, schema/version/perspective inventory and family-separated Parquet with row lineage. Do not edit catalogue or mechanics.
4. After these inputs are accepted, define one minimum controlled-actor vertical slice (one mode, one actor, one bounded action family) and one implementation branch.

## Owner-confirmed product/runtime facts

### Spectator and skill inventory
The historical sample is predominantly spectator-view. In spectator rows, `me` is the spectator account and participant private inventories are intentionally hidden. Empty spectator `me.skills` is expected; it is not a zero-skill observation or a failed player inventory fetch. A player-side `me.skills` response describes only that authorized current actor. Never infer teammate/opponent inventories.

### Autoplay and AI/timeout behavior
A spectator cannot enable autoplay. The attacking-side authorized team leader can set autoplay through the existing client. Preserve autoplay and permission flags together with viewer side/role. The current client already has AI-defense/timeout-cycle detection/handling; baseline and preserve it. Autoplay is optional match/team flow control, not a prerequisite for the core decision loop.

### Historical source limitations
The old corpus was used to reconstruct the owner-authored catalogue/rules model and tune R508. It is old and developers subsequently changed mechanics. It supports historical observation and discovery, not current canonical rules or complete legal-action domains. The `skill_book.json` attribution to an `eng_v3dev.js MODEL block` remains a lineage question to resolve, not a fact to overwrite.

## Current adapter findings to close before any transport authorization

Contributor review found that the registered smoke tests do not behaviorally exercise the full R244/R245/R249 state → request → response/reconciliation path. The current R245 action path accepts a separate caller match ID and does not yet bind all populated response match-identity fields before engine-input/policy. R248's first-non-nullish selection and R249's observation decorator are not action-path enforcement. R244/R245 UI-style cost fallbacks can collapse absent/null/empty/false to zero. Issue #153 owns the bounded fix/tests. The live POST lock remains engaged; no live action is claimed.

## Preserved engineering baseline

- R508 historical cumulative Engine baseline: 12,785,202 bytes; SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`.
- 74 registered modular source modules remain on `main`; the browser decision kernel is not by itself a complete userscript/host runtime.
- Existing R509–R545 provider, scheduler and skill-audit work remains historical implementation/evidence. Its Tier 1 assumed loadouts and limited sibling proofs are not upgraded by this reset.
- CI run #47725765341 and #47725828736 passed repository preflight, all registered source/data hashes, deterministic builds, output hashes/syntax, modular smoke/equivalence and fail-closed release checks. The legacy monolith suite was skipped because the source is not in the repository.

## Superseded Plan 06 work

All open Plan 06 PRs were closed without merge after #151; their branches, commits, tests and review/CI receipts remain preserved. No Plan 06 child code was merged to `main`. Selectively reuse a code delta only after checking it against Plan 07 scope and tests.

## Repository governance

The current GitHub API state for `main` is `protected=false`, with required status-check enforcement off. Issue #3 remains open for the repository owner/admin to enable PR review and the required stable checks. Do not describe `main` as protected until the setting is applied and verified.

## Non-claims and safety

No current canonical ruleset is fully authenticated. Full archive CRC/parse remains pending. No Tier 0 roots are admitted. No confirmatory training/calibration or model qualification is underway. No WPR/old Annex A qualification is implied. Programmatic live action submission and production activation remain disabled.
