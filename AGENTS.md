# Contributor instructions

Read [PLAN.md](PLAN.md) and the relevant source contract before changing behavior. The product order is mechanics, then model, then the complete browser decision/action path. A read-only preview is a validation mode, not the final product.

Choose the highest-value work package that is not already being actively delivered. Leave new work unassigned by default so contributors can self-select. Respect dependencies; do not build on behavior that has not landed or been verified.

Implement mechanics once in the maintained modular Engine. Extend its existing state, action, transition and observation paths; do not add a parallel Engine, simulator-only substitute, duplicate registry or versioned copy. A mechanic is not done until it affects legal candidates/simulated consequences and reaches its real consumer.

Keep observed, inferred and unknown evidence distinct. Preserve missing, null, zero, malformed and unknown values. Never turn a hypothesis count into a probability or copy historical human actions as optimal labels. Preserve the live-action safeguards in [PLAN.md](PLAN.md); never act for another player.

Prefer code and regression tests over process. Do not create PRs or commits solely for hashes, manifests, branch sync, restacking, validation reruns, progress reports, status, handoffs or checklists. Rebase and revalidate an existing branch in place when needed; fold generated metadata into the substantive change that requires it.

CI should validate changed behavior, not assert the presence or exact wording of every document or inventory every repository file. Documentation-only changes do not need broad Engine validation. Update docs only when a real contract or product instruction changes.

Run tests in proportion to the change: focused tests for local behavior; Engine and consumer regressions for mechanics; relevant inference and held-out baseline checks for model changes; browser/action-path checks for product changes. Full model evaluation is not a per-commit ritual.

Do not remove historical data or research merely because a filename is old or versioned. Trace consumers and preserve reproducibility before deleting or moving evidence. PRs should state the behavior changed, the evidence used, validation actually run and any remaining limitations.
