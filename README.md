# VEYRA — Headless Automator

Production-first, deterministic-first headless decision Engine. The active working requirements are defined by the unlocked `PLAN.md` (VEYRA Operating Plan 06). The original LOCKED-05 source is preserved unchanged for historical provenance.

## Authority and baseline

- **Active plan:** `VEYRA-OPERATING-PLAN-06`; state: UNLOCKED — ACTIVE WORKING DOCUMENT.
- **Original LOCKED-05 source SHA-256:** `b44a41e5c1e627e90f72ca3a168365539c3cf1596d5b26642837f18ca2f34e8c`.
- **Current cumulative Engine baseline:** R500, integration patch `R500_WPR_V2_TIE_SAFE_ADAPTIVE_ECE`.
- **R500 Engine SHA-256:** `7fb359c817af4e2d1d55a70ea15afd96f71d577f8f0888fdbecf88a896842da0`.
- **R500 package ZIP SHA-256:** `04ee0b199113d0d1dd80e3634f6c6eafc8c71b748ffdd678d8feeebf50aceeb2`.
- **Immediate frozen parent:** R461; SHA-256 `b9f44aece81240d35e2c02379a3d0fd9cf149ab444e10c26390b7e7e2cd7f04a`.

The active `PLAN.md` is the current working authority. The original LOCKED-05 source is retained unchanged for historical provenance. Engine and policy identities are maintained in release manifests, not hard-coded in the plan.

## Product contract

- Maintain **one cumulative Engine**. Do not create parallel production Engines or disconnected runtime branches.
- Primary supported modes are 1v1 and 5v5.
- The three operating configurations are Engine vs Defense AI; Engine + game-managed teammates vs Defense AI; and Engine vs Engine.
- Strategic Move selection and WPR are separate systems. WPR predicts outcomes; it does not select skills, targets, or moves.
- Canonical game rules and complete decision-time state define legal actions and transitions. Unknown inputs remain unknown; they are not silently coerced to zero, false, null, or guessed defaults.
- Tier 0 canonical/rule-derived evidence, Tier 1 labelled synthetic assumptions, and Tier 2 alternative-mechanics hypotheses must remain distinguishable.

## Release sequence

Complete synthetic mechanics, policy, tournament, WPR, and V2 evaluator work first. Build and freeze a production-ready package with live action submission hard-locked (Gate P). Only then open the pinned dataset for read-only source verification (Gate D), complete source-backed Strategic Move Elo Stage 2, and make a separate explicit activation decision (Gate E). Production readiness does not authorize production action submission.

Gate Q / Annex A V2 is the binding absolute final-engine quality standard. Gate X is a separate external-comparison requirement for any near-state-of-the-art claim.

## Current baseline status

- R500 recorded receipts: fast suite 61/61; slow suite 30/30 (`--shard 1/1`).
- Frozen R496/R497 self-test receipts: 18/18 and 16/16.
- R500 Node syntax check: passed.
- Source intake: 0 HAR files, 0 raw response JSON files, 0 validated identity snapshots, 0 linked cursor matches, 0 Tier 0 roots admitted.
- Final WPR holdout scores, six-cell Gate Q qualification, Gate D source verification, Gate P signoff, and Gate E activation are not established by these software tests.
- Production submission and activation remain hard-locked.

## Repository onboarding

The R500 baseline is being imported into this initially empty repository without changing the locked plan or relaxing any evidence/release gate. Until the exact Engine source and reproducibility bundle are committed and hash-verified here, the downloadable R500 package remains the complete baseline handoff; this repository is not yet a complete runnable source checkout.

See `docs/` for architecture, governance, evidence policy, and the repository import checklist. `CONTRIBUTING.md` defines the required change and validation workflow.

## Latest LOCKED-05 execution

- [R508 paired terminal-panel audit](docs/R508_PAIRED_PANEL_AUDIT.md) — six-cell Tier 1 smoke; not a qualified panel.
- [R509 action/resource matrix audit](docs/R509_ACTION_RESOURCE_MATRIX_AUDIT.md) — 48-profile diagnostic inventory; not source-verified.
- [R509 machine-readable summary](tools/action-matrix/R509_GITHUB_SUMMARY.json) and verification script.
- [Continuation audit R478–R507](docs/CONTINUATION_AUDIT_2026-12-04.md).

The exact R500 executable/frozen parent imports remain tracked in [Issue #1](https://github.com/AEG-1/veyra-model/issues/1). The Tier 0 provider and root-generation gates remain open in [Issue #5](https://github.com/AEG-1/veyra-model/issues/5). No model fit or production activation is authorized by the current diagnostic receipts.


## Active plan

- [Unlocked VEYRA Operating Plan 06](PLAN.md)
- [Plan cleanup change log](docs/PLAN_CLEANUP_CHANGELOG.md)
- [LOCKED-05 historical provenance](docs/archive/LOCKED05_PROVENANCE.md)
