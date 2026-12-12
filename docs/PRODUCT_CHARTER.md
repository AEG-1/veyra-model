# VEYRA product direction

This charter records the approved product outcome. The binding product, evidence, safety and release contract is [Operating Plan 07](../PLAN.md); this document does not create a parallel plan or approval path.

## Product

VEYRA is an installable browser userscript backed by the maintained modular decision Engine. After the user starts a match, it autonomously observes the current state, constructs and evaluates legal candidates, chooses and submits actions for the authenticated owner's account on that account's own fresh turn, reconciles the result and recovers safely.

The finished product supports solo and team/party play and expands action coverage from evidence rather than an arbitrary starter whitelist. Win-probability prediction is a core capability, evaluated separately for calibration and usefulness. Success means better decisions and match outcomes against strong reproducible baselines while maintaining strict execution reliability.

## Approved operating decisions

- **Primary surface:** browser userscript. Headless and offline tools support development, research and evaluation; they are not a substitute deployed product.
- **Autonomy:** autonomous own-turn decision and submission is the product target after explicit user start. Per-action confirmation is not the target.
- **Identity:** one authenticated owner account only. Never submit an action for a teammate or opponent.
- **Team controls:** require verified leader identity and the corresponding server permission. A UI control or one signal alone is insufficient.
- **Matchmaking:** the user starts the match/run. Unattended matchmaking is not approved.
- **Evaluation:** measure decision quality, WPR calibration, illegal/rejected actions, ambiguity/reconciliation, duplicate submissions and latency against named baselines with denominators and uncertainty.
- **Architecture:** maintained modular browser Engine is the forward path. Historical Engine/model versions remain identified as provenance and compatibility references, not product identities.

## Evidence and safety

Historical records, current controlled-actor responses, spectator observations, Engine reconstructions and synthetic scenarios are distinct evidence classes. Missing fields remain unknown in the observed baseline but can still be explored in separate offline hypothesis worlds. A hypothesis never becomes an observed rule by approval or repetition, and cannot enter live candidate legality or submission until the relevant Plan evidence and acceptance criteria promote it.

The current-client source evidence accepted by the Plan is the owner-approved, sanitized, logged-in, GET-only DevTools receipt recorded in [the original owner comment](https://github.com/AEG-1/veyra-model/issues/329#issuecomment-7527176800) and versioned in [the evidence directory](evidence/current-client/manual-devtools-2026-12-08.json). It does not prove the action POST, CSRF handling, server acceptance/rejection or post-action transition. The credentialed live-capture workflow is retired; do not recreate it without a new explicit Plan amendment.

Internal aggregate research may proceed while publication/privacy review is open. Raw identifiers, private inventory, raw Parquet rows, session material and credentials must not appear in committed or public artifacts. Live gameplay submission and production activation remain disabled until the full Plan §10 criteria are satisfied and the owner explicitly authorizes release.

See [the Plan](../PLAN.md) for the complete product contract, evidence classes, release criteria and current-client limitations.
