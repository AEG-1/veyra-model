# Current work status

**Authority:** [PLAN.md](../PLAN.md)  
**Team dispatch:** [Issue #148](https://github.com/AEG-1/veyra-model/issues/148)  
**Snapshot base:** `main` at `cf306ebc52a0e6bfa8690184db302f915337e151`  
**State:** project in progress; no production activation is claimed.

## Current evidence

### Pinned historical source and match/log analysis

- Reuse the existing lineage-pinned Parquet artifact `16062205690` from [source run #47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681): 7,581,330 rows across the five reviewed families. Do not reconvert unchanged input.
- The bounded schema-v2 match/log analysis is integrated by [PR #248](https://github.com/AEG-1/veyra-model/pull/248), merged as `091aa1fd0c811022bd5bca318f52d3805d8609e9`. The exact-head full-corpus rerun in [#47994492899](https://github.com/AEG-1/veyra-model/actions/runs/47994492899) uploaded match/log receipt [artifact 16139055729](https://github.com/AEG-1/veyra-model/actions/runs/47994492899).
- The analysis covers 29,756 match summaries and 7,016,751 log rows: all 29,756 summary IDs join to logs, 38 log-only IDs remain, and no summary lacks logs. Source-row log-ID order is not established as server sequence semantics.
- Event-kind coverage keeps explicit field-state denominators and counts distinct source-token cardinalities without emitting raw tokens or stable fingerprints. Six unknown top-level tokens and five unknown object-valued detail tokens remain pooled in `other_redacted`. Zero allowlisted effect-lifecycle observations do not prove there are no unrecognized lifecycle signatures.
- This is bounded descriptive evidence, not exhaustive cross-family mechanics coverage, privacy/publication clearance, WP-A acceptance, current legality or production qualification.

### WPR readiness and session grouping

- [PR #274](https://github.com/AEG-1/veyra-model/pull/274) integrated the historical target/split readiness audit as `a5dca0bd71b9876d2b85a2a51ebdedc7f3417cf2`; [PR #280](https://github.com/AEG-1/veyra-model/pull/280) integrated the aggregate-only `matches.d.sessionId` candidate-grouping diagnostic as `4ef95eb942ac90437cf0251d48b47f9355893c3e`.
- The refreshed pinned-artifact receipt is [artifact 16137319657](https://github.com/AEG-1/veyra-model/actions/runs/47994492899). It covers 29,756 match summaries, 42,296 raw snapshots (42,240 spectator / 56 player-perspective), 492,520 turn rows, 12,121 in-progress raw snapshots, and 12,082 preterminal feature rows with terminal labels.
- Only 11,987 of those 12,082 eligible feature matches have actor identity; 95 do not. Actor grouping yields six components, with the largest containing 99.925% of eligible matches. A four-way split cannot put at least two components and both outcome classes into each partition; the untouched confirmation partition is empty.
- The session candidate has three distinct keys, each linked to 101+ matches. One candidate session spans multiple actor components; diagnostic-only unioning would collapse six components to one. The receipt explicitly keeps `used_for_partition_assignment=false` and `root_identity_established=false`: co-occurrence is not proof of shared initial-state ancestry.
- WPR remains **not fit** (`not_fit_shared_root_ancestry_unverified`). Prediction time, forecast horizon and shared-root ancestry are not established; qualification is not assessed. Do not train, tune, score or claim a qualified model from this audit.

### Turn, actor, skill and Engine increments

- [PR #283](https://github.com/AEG-1/veyra-model/pull/283) integrated the turn/actor/roster/cursor evidence crosswalk as `fd0374d4f45a022634f5997cc650a0da4914435b`. It preserves the unknown perspective of the 492,520-row turns family and separates historical timestamp/cursor candidates from the current R244/R245/R246 contracts.
- [PR #276](https://github.com/AEG-1/veyra-model/pull/276) integrated the reproducible 192-path historical scalar-formula inventory as `3ed7bf9eb14a66d1ed8fb0135a78d4b14de76be6`. It preserves separate log/raw row denominators and nested occurrences; it is a path/value-state census, not formula parity or verified current mechanics.
- [PR #277](https://github.com/AEG-1/veyra-model/pull/277) integrated the seven-path skill descriptor/inventory crosswalk. [PR #284](https://github.com/AEG-1/veyra-model/pull/284) integrated the bounded 25-candidate census as `924eecaba1fbde0bfbd71cfcadc03ae20ebd8105`: eight paths have nonzero observations (seven mapped skill-related paths and one unclassified misc object); 17 are unobserved across all five reviewed families. Exact-head repository preflight passed and independent review is recorded. This enumerated census is not proof that no other skill-bearing paths exist.
- [PR #281](https://github.com/AEG-1/veyra-model/pull/281) integrated the Engine guard against conflicting resource maximum aliases as `d70156fde1c00b0d6b916be61ebc5991bf1b933e`. It adds fail-closed alias consistency coverage; it does not expand resource gain/consumption formulas or establish new historical mechanics.
- [PR #278](https://github.com/AEG-1/veyra-model/pull/278) integrated privacy-safe Stage E shadow diagnostics as `c707248474d4d16d994e6cf5256d0788acd7b2cd`. Diagnostics remain observational; this does not complete the browser host adapter or release production submission.
- [PR #286](https://github.com/AEG-1/veyra-model/pull/286) integrated the R244 roster-effects field-state correction as `22651639ed55e6bb5fc02db16c5af04e5dde0d09`: missing, explicit null, empty array, nonempty array and malformed top-level wire types are now distinct additive observations. The existing display projection and Engine effect semantics are unchanged.
- [PR #287](https://github.com/AEG-1/veyra-model/pull/287) integrated the historical turn-FX, raw roster-effect/badge, match-badge and nested event-context crosswalk as `436a57a57c7a1ba8f4602847322d7d0400b3458c`. Its row/occurrence denominators remain separate; no historical effect identity, actor join, expiry clock or Engine parity is inferred.
- [PR #289](https://github.com/AEG-1/veyra-model/pull/289) integrated the digest-pinned target/result crosswalk as `62aa5c6182baf67c7c696b37f3c74b703a96fdbf`. It preserves four match version/mode cohorts, player/spectator winner-side context, target candidate paths, explicit-null target level and aggregate damage; no result/target semantic mapping or event attribution is inferred.
- [PR #290](https://github.com/AEG-1/veyra-model/pull/290) integrated the R244 same-response account-identity guard as `eb9985a8bf7bc513a4447473e5fb6b9dfb2155d4`: a matching turn owner cannot make a state viewer-eligible when `me.user_id` differs from page `USER_ID`. Exact Engine run [#47998191183](https://github.com/AEG-1/veyra-model/actions/runs/47998191183) passed source integrity, deterministic builds, output checksums/syntax, smoke/equivalence and fail-closed release validation.
- [PR #293](https://github.com/AEG-1/veyra-model/pull/293) integrated the 43-path R246 attack/defense/exchange observation classification as `cf306ebc52a0e6bfa8690184db302f915337e151`. Exact R246 projection is now regression-tested, with independent broad Engine arithmetic tests; historical field-to-equation parity remains unverified. Engine run [#47998691027](https://github.com/AEG-1/veyra-model/actions/runs/47998691027) and lineage verifier run [#47998691035](https://github.com/AEG-1/veyra-model/actions/runs/47998691035) passed their applicable gates.
- Exact-head Engine validation [#47996736340](https://github.com/AEG-1/veyra-model/actions/runs/47996736340) passed source integrity, deterministic builds, generated-output checksum/syntax, full smoke/equivalence and fail-closed release validation for the R244 field-state increment. The maintained source and generated-output pins now match the checked-in artifacts.

### Current-client capture boundary

- [PR #282](https://github.com/AEG-1/veyra-model/pull/282) corrected the collector's unnecessary anonymous lobby-2xx prerequisite and merged as `ca29accc3d86e2bf12759c2aaeb88eb779208597`. The route, origin and write allowlists were not expanded.
- The reviewed-main capture [run #47995253329](https://github.com/AEG-1/veyra-model/actions/runs/47995253329) then reached the same-origin `/signin.php` GET, which returned HTTP 403. Sanitized receipt `16139241414` records `authentication.attempted=false`, `signInPostsAllowed=0`, no form/controls, no page scripts or state responses, and no credentials read.
- This is an actual upstream sign-in-route denial, not merely the former anonymous lobby preflight. Do not retry under unchanged conditions, change routes/origins, or work around the denial. Resume only after a materially changed authorized sign-in/source condition.

The privacy receipt continues to prohibit public raw-Parquet release while allowing minimized aggregate-only internal analysis. Historical evidence, synthetic tests and passing repository checks do not substitute for current authenticated source, server acceptance, complete mechanics coverage or qualification.

## Current delivery focus

- **Current-client capture and source interpretation:** [#152](https://github.com/AEG-1/veyra-model/issues/152), assigned to Dusk; blocked at the same-origin sign-in GET 403. No unchanged retry or route-around.
- **Turn/state/raw/misc and mechanics discovery:** [#252](https://github.com/AEG-1/veyra-model/issues/252), assigned to Replithater. Several bounded evidence increments are integrated; the broader mechanics/signature census remains open.
- **Historical WPR readiness:** [#272](https://github.com/AEG-1/veyra-model/issues/272), assigned to Dusk. Current evidence remains no-fit and no qualification; candidate session grouping does not establish shared-root ancestry.
- **Shared Actions/data reliability:** [#254](https://github.com/AEG-1/veyra-model/issues/254) is complete. The full match/log and WPR aggregate analysis ran within the existing 15-minute job cap; no partition/reducer redesign was needed.

- **Browser host integration:** [PR #294](https://github.com/AEG-1/veyra-model/pull/294) extracts the shared current-viewer seven-gate provider into a browser-portable module, makes the shadow host own that provider on explicit Start, and rejects page-supplied legal-provider overrides. Exact-head Engine run [#47998820708](https://github.com/AEG-1/veyra-model/actions/runs/47998820708) passed preflight, all 75 registered source modules, deterministic builds, output checksum/syntax, full smoke/equivalence and fail-closed release validation; independent review is requested. This remains an offline integration increment, not an installable userscript or current-client page adapter.
