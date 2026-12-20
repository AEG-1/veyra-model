# Actor data and model features

A value belongs to the exact actor, match, response and decision time. It is not a global default.

## Resolve values

1. Use a direct same-response runtime field when available.
2. Otherwise derive only from that actor's current supported state and a source-backed formula.
3. If neither is possible, preserve unknownness. Do not borrow another actor's value or substitute a historical value.

Keep present zero/false, absent, explicit null, malformed, inherited/accessor and reflection failure distinct. Preserve source path, response identity, actor identity and revision through Engine and model consumers.

## Model boundary

Only decision-time inputs belong in a model's features. Do not leak post-action outcomes into inputs. Public WPR schemas stay public-only; private actor inputs require a separate versioned contract and matching training/inference identity.

Add a field only when it has a real Engine, candidate or model consumer and a regression for its source binding and knownness. This is a stable contract, not a per-field inventory; source and tests carry implementation detail.
