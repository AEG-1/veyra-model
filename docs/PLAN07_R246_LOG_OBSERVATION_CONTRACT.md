# R246 read-only log observation and cursor contract

**Status:** synthetic regression for the maintained R246 read-only log adapter and strict identifier parsing. This document describes only the repository adapter contract; it is not a claim about unverified server-side cursor semantics.

## Source and implementation boundary

The adapter is `runtime/adapters/game_client_log_observation_research246.js`. It consumes one structured battle-state response and returns read-only log/effect/resource/support observations. It does not issue requests, submit actions, mutate Engine state, or authorize an action.

The adapter accepts identifier inputs only when they are either:
- JSON numbers that are safe integers greater than or equal to zero; or
- decimal digit strings that convert to safe integers greater than or equal to zero.

Decimal strings remain supported because structured responses may serialize numeric identifiers as strings. Booleans, `null`, empty or whitespace strings, fractional/exponent/hex strings, arrays, objects, non-finite values, negative values, and unsafe integers are rejected with `GAME_CLIENT_LOG_INTEGER_INVALID`. This is intentional type validation: JavaScript's general `Number(...)` coercion must not turn `true`, `null`, or `''` into plausible cursor or log IDs.

The enclosing response still requires `ok === true`, object-valued `match` and `season_match`, a positive match ID, a nonnegative response `last_log_id`, and an array-valued `new_logs`. Each log row must be an object with a positive ID. IDs must be strictly increasing and greater than the exact supplied request cursor; the reported `last_log_id` cannot be behind the last returned row. Invalid response shape, duplicate/out-of-order/overlapping IDs, or a behind-row watermark fails closed.

## Cursor-bounded coverage

The `afterLogId` argument is the request's `since_log_id`, not a replacement for it inferred from the response. When supplied, the adapter checks each returned row against that cursor and computes missing numeric ID ranges from `afterLogId + 1` through the reported `last_log_id`.

- `coverageKnown` is true only when a non-null request cursor was supplied.
- `contiguousFromCursor` is true only when the cursor is known and no numeric ID gap was found.
- An empty batch is contiguous when the watermark has not advanced; if the watermark advanced, the missing range is reported.
- With no request cursor (including `null`), `coverageKnown` and `contiguousFromCursor` are false. Returned rows alone do not establish a full-history boundary.

A contiguous result is limited to a gapless numeric ID sequence from the supplied cursor through the response watermark in that one adapter call. It does not prove that the cursor represents the beginning of a match, that IDs are chronological timestamps, that the server returned a complete event history, or that rows belong to a particular actor, viewer, turn, action, or permission context.

## Event and timestamp projection

The adapter retains the structured `details` object when present and separately marks whether it is an object. Missing, `null`, or non-object details produce no actor/target/skill projection. Attack observations, passive/status effect observations, advanced-resource observations, and support/heal/revive/splash observations remain separate event categories; no raw field name or category is promoted into mechanics or authorization by this contract.

The optional `datetime` value is rendered through the adapter's string conversion for display: absent or `null` becomes `null`; other supplied values become strings. It is not parsed, normalized, converted to UTC, or used to establish event order. Units, timezone, and relationship to turn progression remain unknown.

## Regression and limits

`tests/game-client-log-observation-r246-contract.cjs` is synthetic-only and is registered in `npm run test:smoke`. It covers:
- numeric and decimal-string identifier acceptance plus rejection of coercible malformed types;
- explicit versus absent request cursor, contiguous/gapped/empty batches and exact gap ranges;
- duplicate, out-of-order, cursor-overlapping, zero and malformed IDs, and response watermark regression;
- malformed response records and match mismatch;
- details absent/null/non-object, non-attack event routing, source immutability, and display-only datetime conversion.

No historical Parquet rows are reread for this contract. No live-client request/capture, gameplay POST, source-version inference, timestamp interpretation, actor ownership, permission claim, formula parity, WPR qualification, or production activation is included. The production submission boundary remains locked.
