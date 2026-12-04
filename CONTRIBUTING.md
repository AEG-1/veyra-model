# Contributing to VEYRA

## Authority

The operative product requirements are defined by the user-locked **VEYRA LOCKED-05** plan (plan SHA-256 `b44a41e5c1e627e90f72ca3a168365539c3cf1596d5b26642837f18ca2f34e8c`). This repository must not silently amend, reinterpret, or relax that plan. A change to thresholds, metric definitions, evidence tiers, sample sizes, sequencing, or release authority requires a separately versioned, explicitly user-directed amendment.

The currently pinned cumulative baseline is R500. The exact Engine source and complete reproducibility bundle still need to be imported and hash-verified into this repository before it is considered a runnable source checkout.

## Non-negotiable engineering rules

1. Maintain one integrated cumulative Engine. Do not create a competing production Engine or disconnected runtime implementation.
2. Inspect the exact current Engine, the relevant canonical rule/reducer/provider path, and the tests before changing behavior.
3. Prefer native rules, state, providers, reducers and schedulers. Do not introduce duplicate mechanics resolvers for behavior the Engine already owns.
4. Preserve the distinction between Tier 0 canonical evidence, Tier 1 labelled synthetic assumptions, and Tier 2 alternative-mechanics hypotheses.
5. Unknown is not zero, false, null, or an empty collection. Quarantine only the affected action/field/envelope and continue independent work.
6. Never use historical human choices or winners as optimal-action labels.
7. Keep Strategic Move selection separate from WPR outcome prediction.
8. Keep live action submission and activation hard-locked. A green test suite or production-ready package is not release authorization.
9. Every revision must advance a real implementation, qualification, production-readiness or evidence deliverable. Cosmetic-only changes do not satisfy the plan's forward-progress rule.
10. Do not claim that a fixture, smoke test, or synthetic result proves live-source behavior or final-engine qualification.

## Required change workflow

- State the LOCKED-05 deliverable and its acceptance test before changing code.
- Work on a focused branch and keep the cumulative Engine history traceable.
- Add positive, negative, boundary, adversarial and regression tests for changed behavior.
- Validate syntax; run the retained fast suite in one process; run all required slow shards and record any incomplete or skipped checks.
- Preserve reproducible root/action/roster/seed/policy/simulator/assumption hashes and complete terminal receipts for synthetic work.
- Verify exact Engine, model, evaluator, configuration and package hashes before a handoff.
- Record evidence receipts alongside the corresponding package, not as status-history prose appended to the locked plan.

## Sensitive data and generated artifacts

Never commit raw HAR files, browser profiles, session cookies, authorization headers, personal access tokens, or unredacted response captures. HAR files can contain active credentials. Use the approved local R496/R497 workflow and commit only sanitized manifests, derived evidence permitted by the plan, and integrity receipts. Do not commit generated training datasets, checkpoints, or model artifacts unless their storage and retention have been explicitly approved.

## Pull request checklist

- [ ] The change maps to a named LOCKED-05 deliverable.
- [ ] The exact cumulative Engine baseline and plan identity are pinned.
- [ ] No canonical mechanic was inferred from a synthetic assumption.
- [ ] The appropriate tests and syntax check pass; unrun checks are clearly identified.
- [ ] Production action submission remains hard-locked.
- [ ] Any evidence claims are supported by immutable manifests and hashes.
- [ ] No secrets, raw HAR files, or private captures are included.
