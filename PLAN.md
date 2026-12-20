# VEYRA — The Model

**Product order: mechanics → model → product.**

## Objective

Build a decision system that understands the game well enough to choose strong actions for the authenticated owner, then deliver that capability through a reliable browser product. The repository exists to improve that decision system—not to operate a process around it.

## 1. Mechanics

The maintained Engine is the executable game model.

- Use current state, historical evidence, formulas, event sequences and before/after changes to infer how mechanics work.
- Preserve the difference between observed, derived, inferred and unknown information. Missing evidence is not zero.
- When a mechanic is uncertain, represent bounded alternatives. Let each world derive its own candidates and consequences. Do not turn the number of worlds into a probability.
- Integrate useful mechanics into the maintained Engine and a real consumer. A document or isolated experiment is not a finished mechanic.
- Fix correctness at the shared contract and Engine boundary; do not create another provider, registry or subsystem to avoid extending the existing one.

## 2. Model

The model is the central product capability.

- Start from the Engine's candidate actions and simulated outcomes. Learn to rank actions by their consequences, not by copying historical human choices.
- Build a simple measurable baseline first. Improve it with outcome-based action values, opponent-response modeling and win-probability prediction where the data supports them.
- Compare alternatives from the same starting state with the same candidate set, rollout conditions and utility definition. Report actual outcome changes as well as score changes.
- Keep simulator assumptions, inferred mechanics and observed outcomes distinct. Scenario counts are not calibrated likelihoods.
- Train and evaluate when there is a real model candidate or a meaningful model-pipeline change. Do not run a preregistration-only job on ordinary mechanics, documentation or runtime changes.

## 3. Product

The browser product should expose the Engine and model in a useful, observable and recoverable way.

- Read the current match and controlled actor from supported pages.
- Show the selected action, alternatives and the assumptions that influence the decision.
- Keep the owner, match, turn and actor bound to the same fresh response.
- Mechanics hypotheses may generate candidates, infer game-rule eligibility and affect the policy's own-turn selection while their uncertainty is visible. A hypothesis-derived own-action candidate may enter the live submission path only when independent owner identity, fresh own-turn and actor binding, actual server permission, request identity and safe transport safeguards pass.
- Never submit for another player. A live write requires independently verified owner identity, own turn, actual server permission, supported request identity and safe transport. Unknown operational authority means no write; unknown game mechanics remain modelable hypotheses.
- Keep build, install, disable and rollback paths simple and reproducible.

## Delivery loop

Work in coherent vertical slices:

1. Identify a concrete mechanics or decision-quality gap.
2. Trace the relevant evidence and state what remains unknown.
3. Implement the behavior in the maintained Engine/model.
4. Exercise it through the real consumer with focused regression tests.
5. Compare model outcomes against a named baseline where the change affects decisions.
6. Expose the result through the product when it materially improves use.

A task is complete when it changes or verifies real behavior at the appropriate layer. Do not create a ticket, workflow, document, manifest or status update for every small step.

## Validation policy

Validation scales with the change:

| Change | Required validation |
|---|---|
| Documentation or comments | Review the changed text and links. No Engine build, model evaluation or preregistration. |
| Test-only change | Run the changed test and its direct test group. |
| Mechanics or Engine change | Build plus the affected mechanics and consumer regressions. |
| Model or training-pipeline change | Relevant model contracts; full candidate evaluation at a deliberate model milestone. |
| Browser/product integration | Relevant browser, state-binding and transport integration checks. |

The normal pull-request lane must not wait for a full training/evaluation suite. Expensive model work is run for an actual candidate or a material training-pipeline change, not as a universal commit tax. Reuse valid results when the code and inputs have not changed. A skipped evaluation is not a pass and must not be described as one.

## Current priorities

- Close the meaningful mechanics gaps in the maintained Engine.
- Build and measure the first useful decision model against strong, reproducible baselines.
- Integrate the model into the browser path after its decisions are useful and the runtime safeguards are real.

## Not on the critical path

The retired Stage-D R557 one-shot preregistration, selection and calibration workflow chain; comment-retention and priority-label automation; exhaustive evidence inventories before a useful model exists; status-only PRs; repeated branch-refresh or hash-sync work. Preserve useful research artifacts as references, but do not let them dictate daily engineering.

**The standard is product progress: better mechanics, better decisions, then a better product.**
