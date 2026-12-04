# Contributing to VEYRA

## Authority

The active requirements are defined only by [`PLAN.md`](PLAN.md) (VEYRA Operating Plan 06, LOCKED). Do not change its thresholds, evidence tiers, population definitions, acceptance criteria or release controls unless the user explicitly authorizes an unlock or controlled successor plan. Any authorized change must precede confirmatory evaluation; never change thresholds after observing results.

The current cumulative Engine handoff is R501, built directly on the verified R500 parent. The exact R501 source/package and minimum reproducibility fixtures still need to be imported and hash-verified in GitHub before the repository is considered a runnable source checkout.

## Non-negotiable engineering rules

1. Maintain one integrated cumulative Engine. Do not create a competing production Engine or disconnected runtime implementation.
2. Inspect the exact current Engine, canonical rule/reducer/provider path, source contract and tests before changing behavior.
3. Prefer native rules, state, providers, reducers and schedulers. Do not introduce duplicate mechanics resolvers for behavior the Engine already owns.
4. Preserve Tier 0 canonical evidence, Tier 1 labelled synthetic assumptions and Tier 2 alternative-mechanics hypotheses as separate evidence classes.
5. Unknown is not zero, false, null or an empty collection. Quarantine only the affected action/field/envelope and continue independent work.
6. Never use historical human choices or winners as optimal-action labels.
7. Keep Strategic Move selection separate from WPR outcome prediction.
8. Keep live action submission and activation hard-locked. A green test suite or production-ready package is not release authorization.
9. Every change must advance an implementation, qualification, production-readiness or evidence deliverable. Cosmetic-only changes do not satisfy the plan's forward-progress rule.
10. Do not claim that a fixture, smoke test or synthetic result proves live-source behavior or final-engine qualification.

## Required change workflow

- Map the change to a Plan 06 requirement and state its acceptance test before implementation.
- Work on a focused branch. Keep the one cumulative Engine identity traceable; do not retain obsolete working branches or duplicate version snapshots as project artifacts.
- Add positive, negative, boundary, adversarial and regression tests for changed behavior.
- Validate syntax; run the retained fast suite in one process; run all required slow shards and record incomplete or skipped checks.
- Preserve reproducible root/action/roster/seed/policy/simulator/assumption hashes and complete terminal receipts for synthetic work.
- Verify exact Engine, model, evaluator, configuration and package hashes before a handoff.
- Store only evidence receipts needed to reproduce or support a stated acceptance result; do not add a run diary to the permanent documentation.

## Sensitive data and generated artifacts

Never commit raw HAR files, browser profiles, session cookies, authorization headers, personal access tokens or unredacted response captures. HAR files can contain active credentials. Use the approved local source-admission workflow and commit only sanitized manifests, derived evidence permitted by Plan 06, and integrity receipts. Do not commit generated training datasets, checkpoints or model artifacts unless their storage and retention have been explicitly approved.

## Pull request checklist

- [ ] The change maps to a named Plan 06 requirement.
- [ ] The exact cumulative Engine baseline and relevant source identities are pinned.
- [ ] No canonical mechanic was inferred from a synthetic assumption or UI-only signal.
- [ ] The appropriate tests and syntax check pass; unrun checks are clearly identified.
- [ ] Production action submission remains hard-locked.
- [ ] Evidence claims are supported by immutable manifests and hashes.
- [ ] No secrets, raw HAR files or private captures are included.
- [ ] No duplicate Engine, obsolete plan copy or non-essential historical run report is added.
