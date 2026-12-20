# VEYRA contributor guide

**Priority order: mechanics → model → product.** Read this file, then open only the source, tests and reference documents relevant to the change. The product direction is in [PLAN.md](PLAN.md). The canonical technical references are indexed in [docs/README.md](docs/README.md).

## How to work

- Work on a real behavior or model-quality gap. Prefer an end-to-end slice over another tracker, process document or isolated metadata change.
- Extend the maintained Engine and model. Do not create parallel mechanics providers, candidate pipelines, registries or frameworks without a demonstrated need.
- Use evidence aggressively: current state, event sequences, formulas, before/after observations and historical records. Keep observed, derived, inferred and unknown facts distinct.
- Represent uncertain game rules with bounded hypotheses when useful. Keep unknowns explicit; do not infer probabilities from scenario counts.
- A mechanics change should reach an Engine consumer. A model change should be compared against a baseline. A product change should work through the real browser path.
- Choose the next useful task without waiting for an assignment, label, status update or optional acknowledgement. Issues are for coherent deliverables, not every small fix.

## Validation

Run only what the change needs:

- Documentation: review content and links only.
- Tests: execute the changed test and the relevant suite.
- Mechanics/Engine: build and affected mechanics/consumer regressions.
- Model/training: model contracts for code changes; full candidate evaluation at a meaningful candidate milestone or material training-pipeline change.
- Browser/product: state-binding, browser and transport regressions for the affected path.

Do not make documentation edits trigger Engine builds or training. Do not make ordinary mechanics or strategy changes wait for preregistration-only checks. Never rerun unchanged successful work to get a new run identifier. Long model runs should answer a real model question, produce a reusable result and be launched deliberately.

## Safety boundaries

Game-mechanic uncertainty can be represented and evaluated as a hypothesis. Operational authority cannot be guessed. A live write requires independently verified authenticated-owner identity, fresh own-turn and actor binding, actual server permission, supported request identity and safe transport. Never act for a teammate or opponent. Reconcile ambiguous outcomes against fresh state before considering a retry. Keep credentials and session material out of source, logs and artifacts.

## Pull requests

Keep PRs small enough to review but large enough to deliver a coherent behavior. State the product/model outcome, material implementation choice and relevant validation. Do not create validation-only, restack-only, hash-only or status-only PRs. Avoid per-push, per-commit and per-green-run comments; use the existing PR checks and record only material decisions or blockers.
