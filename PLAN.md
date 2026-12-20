# VEYRA operating plan

**Objective:** Build one trustworthy combat Engine and decision model that measurably improve match outcomes across supported classes, solo and team formats, and the action families the game actually permits. Then deliver those decisions through a browser product that can recommend actions and, when properly authorized, execute the owner's own legal actions.

**Order of work: mechanics → model → product.** A read-only/shadow preview is a development and validation mode, not the final product objective.

## 1. Mechanics and Engine

- The maintained modular Engine is the one source of executable game rules. Extend its existing state, action, transition, status-effect and observation paths; do not create a parallel Engine, simulator-only substitute or versioned copy.
- Derive mechanics from current same-actor, same-turn evidence and supported formulas. Record what was observed, its source and its scope. Do not silently generalize across actors, turns, classes or modes.
- Preserve missing, null, zero, malformed and unknown as distinct states. Unknown is not false, zero, unavailable or permission.
- Model unresolved mechanics as bounded, unweighted hypotheses. Each world may alter legal candidates or simulated consequences; world counts are never probabilities.
- Implement each supported mechanic once, then connect it to legal candidate generation, state transitions, simulation and the real decision consumer. Research notes or isolated tests without Engine integration are not completion.

## 2. Decision model

- Generate candidates from the current actor's supported legal actions and evaluate them from one coherent, current state.
- Rank actions by expected consequences and outcome value. Do not treat historical human choices as optimal labels or optimize only for matching past choices.
- Establish a strong, reproducible baseline before claiming improvement. Compare model and baseline on held-out matches or turns under the same actor/state scope, utility, opponent conditions and rollout budget.
- Model opponent responses and multi-turn consequences. Evaluate action value across relevant solo and team settings rather than assuming the opponent remains passive.
- Win-probability prediction is a core model capability. Assess predictive quality and calibration with held-out outcomes, including appropriate Brier/log-loss and calibration diagnostics. Set numerical acceptance thresholds from pilot evidence and freeze them before final confirmation.
- Keep training, model selection, calibration and final confirmation data disjoint by actor, match and shared-root ancestry. Scenario/world counts and uncorrected action frequencies do not establish probabilities.

## 3. Product and action execution

- The product goal is not a permanent read-only overlay. It is an effective browser decision system whose recommendations are grounded in the maintained mechanics and model and whose action path can, when authorized, carry out the owner's own legal action.
- Keep recommendation, action selection and action submission as separate stages. A recommendation can be shown when submission is not safe; uncertain or unsupported states must lead to a clear abstention, not a guessed action.
- Enable a live submission only when all of these are independently established for that request: authenticated owner, fresh own turn, exact actor binding, current legal action, actual server permission, request identity, safe transport, and a verified response/acknowledgement that can be reconciled with the resulting state. Never act for another player.
- Read-only/shadow operation remains useful for validating observation and decision quality before execution is enabled. It is a staging mode and must not define the end-state scope.

## Delivery and completion

A mechanics change is complete when the rule is implemented once in the maintained Engine, supported by current evidence, covered by focused regression tests and exercised through its real consumer. A model change is complete when it improves a reproducible baseline on held-out outcomes without leakage and includes the relevant predictive/calibration checks. An action/product change is complete when it consumes the same validated Engine/model decision and independently enforces the owner, turn, legality, permission, transport and acknowledgement gates.

Prioritize missing or incorrect mechanics that affect legal candidates and simulated outcomes. Next improve outcome-based ranking, opponent response and win-probability prediction against baselines. Then complete the authorized action path and product experience. Work in parallel only where the interface and evidence are stable and dependencies do not overlap.

## Engineering policy

- Prefer implementation and regression tests over process. Add a file or folder only for a real code, data, evidence or product boundary with a maintained consumer. Extend canonical modules instead of creating per-iteration copies.
- Keep historical evidence only when it supports reproducibility, an active consumer or a clearly defined evaluation. Do not delete it by filename alone; trace dependencies first.
- Generate source and build hashes through the build pipeline. Keep one authoritative identity per artifact; do not duplicate checksum exports or create hash-only, manifest-only, audit-only or branch-maintenance PRs.
- Documentation records real contracts and product instructions. Do not create routine status, handoff, checklist or progress material. Documentation-only changes do not need the Engine test suite.
- Validate the behavior changed: focused tests for local changes; Engine and consumer regressions for mechanics; baseline/held-out model evaluation for material model changes; browser/action-path checks for product changes. Do not run expensive model evaluation for unrelated documentation or routine changes.
