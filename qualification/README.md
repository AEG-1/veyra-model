# Qualification evidence

[Plan 06](../PLAN.md), including Annex A V2, is the sole qualification authority. The small `production-release.json` is a fail-closed release-state manifest used by the build guard; it does not grant authorization.

The full R455 training and R457 WPR receipts are audit evidence, not player-runtime dependencies. Their complete multi-megabyte payloads remain in the separate evidence package identified by the current manifest. Only compact build/qualification metadata and checksums needed by the source workflow belong here.

R455 remains synthetic-only and not source-authenticated or production-eligible. Current Tier 0 roots admitted: zero; no Gate Q/P/D/E pass is claimed. Do not infer qualification from local synthetic tests or the presence of a receipt.
