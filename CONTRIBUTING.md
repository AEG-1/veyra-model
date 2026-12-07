# Contributing to VEYRA

## Plan and authority

The owner has initiated a controlled successor rebaseline. The root [PLAN.md](PLAN.md) on the successor branch is Operating Plan 07, **DRAFT — OWNER / CONTRIBUTOR REVIEW REQUIRED**. The previous [Operating Plan 06](docs/archive/PLAN_06_LOCKED.md) is archived verbatim. Do not treat the successor draft as approved until the owner approves and merges its PR. Do not resume the old Plan 06 Tier 0/1 sequence merely because an old PR or CI job passes.

[work/STATUS.md](work/STATUS.md) is the single shared queue. [docs/PRODUCT_REALITY_AND_OBSERVABILITY.md](docs/PRODUCT_REALITY_AND_OBSERVABILITY.md) is the common field/perspective/source map. Issues and PRs carry implementation ownership and review, not competing roadmaps.

## Current queue

1. Successor-plan review: Issue #150 and its single draft PR. No competing plan or integration branch.
2. Historical archive preparation: Issue #148 Work Package A only — immutable archive integrity, full schema inventory and reproducible family-separated Parquet. The assigned worker must keep this read-only and outside the Engine branch.
3. Current client/runtime observability and product-surface audit: review the exact supplied client contract and existing adapters; distinguish modeled behavior from current live verification.
4. Other Plan 06 PRs and Phase 1 provider/mechanics work are paused until the successor is approved and the new scope is assigned.

## Evidence discipline

- A player-side `me.skills` response describes only that authenticated current actor. A spectator's empty `me.skills` does not mean a combatant has no skills; participant private inventory is hidden.
- A spectator cannot change autoplay. The attacking-side authorized team leader can set it through the client. The existing AI-defense/timeout-cycle handling is already a client capability to baseline, not a new dependency for move selection.
- A visible UI control or client-side candidate is not proof of server acceptance. Correlate requests with explicit responses and resulting state/log transitions.
- Historical logs can reveal observed events, edge cases and discrepancies. Absence is not proof of non-existence; frequency is not legality or a probability distribution; R508 behavior is not current rules authority.
- Separate current controlled-actor state, server action outcomes, current spectator observations, historical records, Engine/model reconstructions, synthetic assumptions and current source/rule evidence.
- Preserve absent, null, empty, zero, false, stale, malformed and not-emitted as different states.
- Never use historical human action choices/winners as optimal-action labels.

## Engineering practice

1. Check the shared status and relevant issues/PRs before branching. One accountable worker and one branch per deliverable.
2. State the product outcome, exact supported scope, observable acceptance test and excluded work before changing behavior.
3. Inspect the current implementation and actual source contract before changing a mechanic. Do not build a second copy of a provider or resolver without a demonstrated need.
4. Quarantine only the unsupported field/action envelope where possible; continue independent supported work.
5. Add positive, negative, boundary, adversarial and regression tests. Run exact-head CI; a previous green head does not validate a newer commit.
6. Keep generated artifacts reproducible and manifests synchronized. Do not hand-edit generated `dist/` outputs.
7. Preserve exact code, data, configuration, source and decision identities in evidence.
8. Do not claim model training, qualification, server acceptance, live verification or production readiness from fixtures or synthetic tests.

## Safety and data handling

- Programmatic live action submission remains hard-locked. Do not bypass the lock for testing. Any future live action test requires explicit owner authorization.
- After ambiguous request outcomes, reconcile with fresh state before retrying; never blind-retry a potentially committed action.
- Preserve role/account/turn checks, idempotency, kill switch, diagnostics and rollback.
- Keep the ~500 MB compressed / ~10 GB expanded historical archive external because it is a large immutable corpus. Store hashes, parser, schemas and reviewed aggregates in Git.
- Do not commit cookies, tokens, authorization headers, CSRF values, session data, browser profiles or unrelated personal identifiers.
- A refreshed post-season capture is a separate immutable corpus, never an overwrite of the historical archive.

## PR checklist

- [ ] Maps to the approved successor scope or an explicitly assigned issue.
- [ ] Names supported mode, actor role and action/mechanic boundary.
- [ ] Separates current source/runtime observations from historical or model-derived claims.
- [ ] Preserves privacy boundaries and unknown/null/zero/false distinctions.
- [ ] Includes exact-head tests and hashes; skips/failures are explicit.
- [ ] Does not enable production submission or activation.
- [ ] Does not create a duplicate plan, provider, engine or integration branch.
