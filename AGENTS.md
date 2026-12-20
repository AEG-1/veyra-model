# Contributor instructions

Read [PLAN.md](PLAN.md) first, then the relevant Engine contract and tests. Treat the maintained modular Engine and its real consumers as the product—not a documentation, audit or manifest project.

Choose the highest-value work package that is not already being actively delivered. Leave new work unassigned by default so contributors can self-select. Respect dependencies: do not build on a behavior that has not landed or been verified.

Implement mechanics once in the existing Engine. Extend its current state, transition, action and observation paths; do not add a parallel Engine, simulator-only substitute, duplicate registry or versioned copy. A mechanic is not done until it reaches the real decision path and relevant consumers.

Keep observed, inferred and unknown evidence distinct. Preserve missing, null, zero, malformed and unknown values. Never turn uncertainty or a count of simulated worlds into a probability. Preserve the live-action safeguards in [PLAN.md](PLAN.md); never act for another player.

Do not create PRs or commits solely for hashes, manifests, branch sync, restacking, validation reruns, progress reports, status, handoffs or checklists. Rebase and revalidate an existing branch in place when needed; fold generated metadata into the substantive change that requires it. Keep documentation only for real contracts and product instructions.

Run the tests that exercise the changed behavior. Mechanics changes need Engine and consumer regressions; model changes need relevant inference/evaluation checks against the baseline; browser changes need the browser path. Run full model evaluation only for a real model candidate or material training-pipeline change.

Do not remove historical data or research merely because its filename is old or versioned. First trace consumers and preserve evidence needed for reproducibility. PRs should state the user-visible or Engine behavior changed, evidence, validation actually run and remaining limitations.
