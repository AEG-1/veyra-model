# Current work status

**Authority:** [PLAN.md](../PLAN.md)  
**Team dispatch:** [Issue #148](https://github.com/AEG-1/veyra-model/issues/148)  
**State:** project in progress; no production activation is claimed.

## Current evidence

- Existing Parquet artifact `16062205690` from run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681) contains 7,581,330 rows and remains lineage-pinned. Reuse it; do not reconvert unchanged data.
- Schema-v2 match/log analysis completed on exact analyzer head `acc77a029ea4b8f2000001a3da6411f7d153dee7` in [run #47967171177](https://github.com/AEG-1/veyra-model/actions/runs/47967171177), producing aggregate-only artifact `16126049679` (ZIP SHA-256 `afbc0e222b0ef6f649c7147187bc62188559e884e9af52eeaae2068f49e99c16`).
- The result covers 29,756 match summaries and 7,016,751 logs; all 29,756 summary IDs join to logs, 38 log-only IDs remain, and no summary lacks logs.
- Sanitized event signatures: top-level kind has 7,016,751 nonempty-string values and six distinct unknown source tokens in `other_redacted`; object-valued details has 4,062,165 rows, all with nonempty-string kind and five distinct unknown tokens in `other_redacted`. `details` shape is 2,954,586 null and 4,062,165 object rows. All state and category denominators reconcile.
- No raw event tokens or stable unsalted token hashes are emitted. The six/five unknown signatures are cardinality-only; their semantics are unresolved. Zero allowlisted effect-lifecycle buckets is not evidence that no unrecognized lifecycle events exist.
- This is bounded descriptive evidence, not exhaustive cross-family mechanics coverage, privacy clearance, WP-A acceptance or publication authorization. PR #248 remains open for independent review.
- Authenticated current game-client source has not yet been captured. Previous 403/no-form receipts are pre-auth diagnostics only.
- The privacy receipt blocks public raw-Parquet release. It does not block minimized aggregate-only internal analysis.

## Current delivery focus

- Capture and source interpretation: [#152](https://github.com/AEG-1/veyra-model/issues/152).
- Match/log evidence: [PR #248](https://github.com/AEG-1/veyra-model/pull/248).
- Turn/state/raw/misc and mechanics discovery: [#252](https://github.com/AEG-1/veyra-model/issues/252).
- Shared Actions/data reliability proof [#254](https://github.com/AEG-1/veyra-model/issues/254) is complete. The schema-v2 full analysis completed in 3m36s end-to-end, within the 15-minute job cap; no partition/reducer redesign was needed.

See #148 for live ownership and next work. This file changes only when a material evidence or product milestone changes.
