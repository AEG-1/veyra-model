# VEYRA plan

**Goal:** one accurate combat Engine and decision model that improve match outcomes across supported classes, actions, solo and team modes. The browser product should recommend decisions and, when authorized, execute the owner's own legal actions.

**Priority: mechanics → model → product.**

## Mechanics

- The maintained modular Engine is the only implementation of game rules. Extend its existing state, action, effect, transition and observation paths; do not build a parallel Engine or simulator-only copy.
- Use current evidence for the exact actor, response and turn. Keep observed, inferred and unknown behavior distinct; do not generalize beyond the evidence.
- Preserve missing, null, zero, false, malformed and unknown as different states. Unknown is never permission or a guessed value.
- Represent unresolved mechanics as bounded, unweighted hypotheses. Scenario counts are not probabilities.
- A mechanic is done when it affects supported legal candidates and simulated consequences and reaches the real decision consumer—not when a research note or isolated test exists.

## Model

- Generate candidates from the current actor's supported legal actions. Rank them by expected consequences and match outcomes, not by copying historical human choices.
- Compare against a strong, reproducible baseline on held-out matches/turns under the same actor, state scope, opponent conditions and rollout budget.
- Model opponent responses and multi-turn consequences in relevant solo and team settings.
- Win-probability prediction is a core capability. Evaluate Brier score/skill, log loss/skill, calibration error and slope/intercept, reliability, discrimination, natural prevalence, counts, exclusions, uncertainty and supported subgroups.
- Keep actor, match and shared-root ancestry disjoint across training, model selection, calibration and final confirmation. Set thresholds from pilot evidence and freeze them before confirmation. Legacy R419/LOCKED-05 thresholds are not Plan 07 acceptance criteria.

## Product

- The product is the full browser decision/action system, not a read-only overlay. Recommendations and submission are separate: show a useful recommendation when safe, but abstain when inputs or legality are unknown.
- Enable submission only for the authenticated owner on a fresh own turn, with exact actor binding, a verified legal action, server permission, request identity, safe transport and a response reconciled to the resulting state. Never act for another player.
- Read-only preview is a test mode for observations and decisions; it does not define the product's end state.

## How to work

Prioritize missing or incorrect mechanics that change legal choices or outcomes, then improve outcome-based ranking, opponent response and win-probability prediction against the baseline, then complete the authorized action path. Work in parallel only when dependencies and interfaces are clear.

Prefer implementation and focused regression tests over process. Add a file or folder only for a real code, data or evidence consumer. Keep useful historical evidence; remove stale artifacts only after tracing consumers. Generate hashes as part of the build, with one authority per artifact. Do not create documentation, checklist, status, handoff, hash-only, branch-sync or validation-only work that delays mechanics, model or product delivery.

Test the behavior changed: focused mechanics/consumer regressions, held-out model checks for material model changes, and browser/action-path tests for product changes. Documentation-only edits do not require the Engine suite.
