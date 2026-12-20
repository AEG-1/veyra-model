# VEYRA operating plan

**Objective:** Build one trustworthy combat decision Engine and model that materially improve match outcomes across supported classes and action families. Maintain one coherent Engine, one model pipeline and one product path—not parallel implementations, one-off experiments or process overhead.

**Delivery sequence: mechanics → model → product.**

## 1. Mechanics and Engine

- The maintained modular Engine is the only executable rules implementation. Extend its existing state, transition, action and observation paths; do not fork mechanics into a second Engine or simulator-only implementation.
- Use current, same-actor and same-turn evidence with supported formulas. Preserve the source and scope of each observation.
- Keep observed, inferred and unknown separate. Missing, null, zero, malformed and unknown are different states; unknown must not silently become false or zero.
- Represent unresolved rules as bounded, unweighted worlds. A world may change a candidate or its simulated consequence; the number of worlds is never a probability.
- Integrate each supported mechanic into the maintained Engine, the real candidate/transition path and its actual consumers. Research code alone is not a delivered mechanic.

## 2. Decision model

- Generate candidates from the actor's actual legal actions and evaluate them from the same observed state.
- Rank actions by simulated and observed consequences, not by treating historical human choices as optimal labels.
- Establish a strong, reproducible baseline. Compare the model and baseline on held-out data under the same state, utility, opponent conditions and rollout budget.
- Improve action value and opponent-response modeling from outcomes. Win-probability prediction is a core capability; validate its predictive quality and calibration before presenting it as reliable.
- Do not infer probabilities from scenario counts, world counts or uncorrected action frequencies.

## 3. Product

- Expose useful rankings, alternatives, assumptions and evidence through the browser product. Prefer the real read-only/shadow decision path while the model and evidence mature.
- Live writes stay disabled unless all safeguards are independently established: authenticated owner, fresh own turn, correct actor binding, actual server permission, exact request identity and safe transport. Never act for another player.

## Delivery and completion

A work package is complete when the behavior is implemented once in the maintained Engine, covered by focused regression tests, connected to its real consumer and validated against the evidence appropriate to the change. A model improvement also needs a reproducible comparison with the baseline on held-out outcomes. A document, inventory, benchmark run or generated manifest by itself is not product progress.

Prioritize gaps that affect legal candidates and simulated outcomes; then complete the end-to-end Engine-to-model path and improve outcome-based ranking, opponent response and win-probability prediction; then surface the validated decisions in the browser. Work on independent packages in parallel only when their interfaces and evidence do not conflict.

## Engineering policy

- Prefer implementation and regression tests over process. Add a file or folder only for a real code, data or product boundary with a maintained consumer. Extend canonical modules instead of creating per-iteration copies.
- Keep historical evidence only when it supports reproducibility, a live consumer or a clearly defined evaluation. Do not delete it by filename alone; trace dependencies first.
- Source and build hashes are generated integrity outputs. Refresh them as part of the substantive build/CI path; do not create hash-only, manifest-only, audit-only or branch-maintenance PRs.
- Keep docs limited to real contracts and product instructions. Do not create routine status, handoff, checklist or progress material.
- Validate in proportion to the change: focused tests for local behavior; Engine and consumer regressions for mechanics; model checks and held-out baseline evaluation for model changes; browser checks for browser changes. Full model evaluation is not a per-commit ritual.
