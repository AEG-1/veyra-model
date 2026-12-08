# Current work status

**Authority:** [PLAN.md](../PLAN.md)  
**Team dispatch:** [Issue #148](https://github.com/AEG-1/veyra-model/issues/148)  
**State:** project in progress; no production activation is claimed.

## Current evidence

- Existing Parquet artifact `16062205690` from run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681) contains 7,581,330 rows and remains lineage-pinned. Reuse it; do not reconvert unchanged data.
- Match/log analysis completed against that artifact in [run #47939351971](https://github.com/AEG-1/veyra-model/actions/runs/47939351971), producing aggregate-only artifact `16112104607`. The result covers 29,756 match summaries and 7,016,751 logs; PR #248 is open for current-head validation and independent review.
- The match/log receipt is bounded descriptive evidence. It does not establish exhaustive mechanics coverage, privacy clearance, WP-A acceptance or publication authorization. Unknown event kinds are pooled as `other_redacted`.
- Authenticated current game-client source has not yet been captured. Previous 403/no-form receipts are pre-auth diagnostics only.
- The privacy receipt blocks public raw-Parquet release. It does not block minimized aggregate-only internal analysis.

## Current delivery focus

- Capture and source interpretation: [#152](https://github.com/AEG-1/veyra-model/issues/152).
- Match/log evidence: [PR #248](https://github.com/AEG-1/veyra-model/pull/248).
- Turn/state/raw/misc and mechanics discovery: [#252](https://github.com/AEG-1/veyra-model/issues/252).
- Shared Actions/data reliability proof [#254](https://github.com/AEG-1/veyra-model/issues/254) is complete; no partition redesign was needed after the full analysis completed in about 2m42s.

See #148 for live ownership and next work. This file changes only when a material evidence or product milestone changes.
