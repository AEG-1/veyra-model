# Engine contract

The maintained Engine is the single executable model of game mechanics. Extend it; do not fork mechanics, candidate registries or simulator-only implementations.

## Decision flow

1. Capture one supported state response.
2. Bind match, response, controlled actor and turn together.
3. Preserve source type and presence: missing, null, zero, false, malformed, accessor and inherited are different.
4. Build candidates from supported state and rules. Keep inferred rules labelled and source-linked.
5. Start each mechanics world from the same source state. A world may produce a different candidate set and consequences.
6. Send candidates through the maintained policy and real consumer; test that path.

## Evidence

Use the exact actor's same-response data first. Derive only from that actor's current supported inputs and formula. Never borrow teammate/opponent private state or treat historical values as current state. Scenario counts are not likelihoods.

Current-client adapters describe modeled contracts; repository tests prove the implementation, not that an external server currently behaves that way. Treat unsupported behavior as unknown.

## Authority

Mechanics hypotheses may affect own-action selection. They do not prove identity, turn ownership or permission. A live write requires independent owner identity, fresh own-turn and actor binding, actual server permission, request identity, safe transport and reconciliation. No teammate/opponent actions.

Source, tests and fixtures are authoritative. This overview changes only when the cross-layer contract changes—not for each new mechanic. Detailed historical crosswalks under `docs/reference/mechanics/` are frozen reference snapshots, not work queues.
