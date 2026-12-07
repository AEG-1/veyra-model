# Contributing to VEYRA

## Plan and authority

[PLAN.md](PLAN.md) is the sole active priority authority: VEYRA Operating Plan 07. [Plan 06](history/PLAN_06_LOCKED.md) is preserved verbatim as historical context, not an active work queue. Issue/PR descriptions, old branches and green historical CI do not override the phase ordering in Plan 07.

[work/STATUS.md](work/STATUS.md) is the single shared queue. [docs/PRODUCT_REALITY_AND_OBSERVABILITY.md](docs/PRODUCT_REALITY_AND_OBSERVABILITY.md) is the implementation-facing source/perspective map. [docs/PRODUCT_CHARTER.md](docs/PRODUCT_CHARTER.md) is a draft decision record only; do not treat its blank owner decisions as approved.

## Current phase gates

1. **Phase 0 — ACTIVE:** Issue #169 is the only active product workstream. Resolve the five owner decisions in Plan 07 §3 and agree the evidence/authority terminology. Do not infer defaults from old implementation choices.
2. **Phase 1 — BLOCKED:** Issue #152 has delivered a repository/model inventory, but the attributable current PvP client source/build is missing. Stop expanding modeled adapter documentation. Resume source-specific verification only when the exact client/build or owner-supplied sanitized source/network capture is available.
3. **Phase 2 — DEFERRED:** Issue #148 / draft PR #155 is paused. The full-corpus integrity/parse run classified every row as `misc`; the 1,280-row envelope sample is diagnostic only. Do not edit the parser, run full conversion/profile jobs or publish Parquet until Phases 0 and 1 are accepted.
4. **Later phases — DEFERRED:** No vertical-slice architecture/implementation, mechanics promotion, roots/cohorts, training/calibration, holdout, qualification, live submission or production activation before the preceding Plan 07 acceptance gates.

Completed items are not reopened for duplication: PR #154 is a modeled-only adapter contract; Issue #163's bounded diagnostic is complete and its extra tooling PR #167 was closed unmerged. Issue #164 profiling is deferred; run #47740767341 was cancelled before profiling completed and produced no artifact. Do not rerun it.

## Evidence discipline

- A player-side `me.skills` response describes only that authenticated current actor. A spectator's empty `me.skills` does not mean a combatant has no skills; participant private inventory is hidden.
- A spectator cannot change autoplay. The attacking-side authorized team leader can set it through the client. Existing AI-defense/timeout-cycle handling is an established client capability to preserve, not a new decision dependency.
- A visible UI control or client-side candidate is not proof of server acceptance. Correlate requests with explicit responses and resulting state/log transitions.
- Historical logs reveal observed events, edge cases and discrepancies. Absence is not proof of non-existence; frequency is not legality or a probability distribution; R508 behavior is not current rules authority.
- Preserve the Plan 07 evidence classes: current controlled-actor state, server action outcome, current spectator observation, historical corpus observation, Engine/model-derived reconstruction, synthetic assumption/hypothesis and current source/rule evidence.
- Preserve absent, null, empty, zero, false, stale, malformed and not-emitted as different states.
- Never use historical human action choices/winners as optimal-action labels.

## Engineering practice

1. Check Plan 07, the shared status and relevant issues/PRs before branching. One accountable worker and one branch per deliverable.
2. State the product outcome, exact supported scope, observable acceptance test and excluded work before changing behavior.
3. Inspect attributable current source before changing mechanics. A modeled adapter or synthetic test is not live-source evidence.
4. Quarantine only unsupported fields/action envelopes where possible; do not create duplicate providers, parsers, schema audits or integration branches.
5. Add positive, negative, boundary, adversarial and regression tests. Run exact-head CI; an earlier green head does not validate a newer commit.
6. Keep generated artifacts reproducible and manifests synchronized. Do not hand-edit generated `dist/` outputs. The plan identity verifier checks the canonical Plan 07 and preserved Plan 06 paths/hashes in `npm run verify:source`.
7. Preserve exact code, data, configuration, source and decision identities in evidence.
8. Do not claim model training, qualification, server acceptance, live verification or production readiness from fixtures or synthetic tests.

## Safety and data handling

- Programmatic live action submission remains hard-locked. Do not bypass the lock for testing. Any future live action test requires explicit owner authorization.
- After ambiguous request outcomes, reconcile with fresh state before retrying; never blind-retry a potentially committed action.
- Preserve role/account/turn checks, idempotency, kill switch, diagnostics and rollback.
- Keep the ~500 MB compressed / ~10 GB expanded historical archive external because it is a large immutable corpus. Store hashes, parser, schemas and reviewed aggregates in Git. The source archive is already available from the public dataset release; accepted Parquet outputs are not.
- Do not commit cookies, tokens, authorization headers, CSRF values, session data, browser profiles or unrelated personal identifiers.
- A refreshed post-season capture is a separate immutable corpus, never an overwrite of the historical archive.

## PR checklist

- [ ] Maps to the active Plan 07 phase and an explicitly assigned issue.
- [ ] Names supported mode, actor role and action/mechanic boundary, or states why that decision remains owner-pending.
- [ ] Separates current source/runtime observations from historical or model-derived claims.
- [ ] Preserves privacy boundaries and unknown/null/zero/false distinctions.
- [ ] Includes exact-head tests and hashes; skips/failures are explicit.
- [ ] Does not enable production submission or activation.
- [ ] Does not create a duplicate plan, provider, parser, audit workflow, engine or integration branch.
