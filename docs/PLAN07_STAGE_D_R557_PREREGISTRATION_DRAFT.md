# R557 model development, selection, calibration and confirmation

**Purpose:** define the machine-enforced data-split protocol and evaluation contract for Stage D. This is a technical preregistration, not an owner-approval workflow. It does not claim that any model has trained, qualified or been accepted.

## 1. Study identity

R557 v3 defines 48 deterministic source-root seeds, divided into four disjoint partitions of 12:

| Partition | Use | Access point |
|---|---|---|
| `training` | R273 paired simulation/self-play and R369 initial development fits | Training run |
| `model_selection` | One finite shortlist comparison and candidate freeze | After training |
| `calibration` | Development fitting and cross-fitted calibration | After candidate freeze |
| `final_test` | One untouched confirmation run | After all evaluation identities and thresholds are frozen |

A source-root cluster is the independent unit. Six population×mode projections, seat swaps and deterministic branches derived from one source root remain one cluster. Never count projections or branches as independent roots or mix descendants across partitions.

The current R557.3 study uses three controller populations × two modes (1v1 and 5v5), producing six cells. That layout is specific to this study, not a universal product constraint. Every preregistered cell receives its own disposition and results before any aggregate.

The 40-token match-start value/cap is a bounded, owner-reported input used by the synthetic R557.3 baseline. It is not proof of the full live token lifecycle. Debit, refunds/gains, procs, cap behavior and turn/death transitions remain separate mechanics work.

## 2. Automatic preregistration and training

The runner generates a versioned training lock from the current source and data identities. It binds the Plan/protocol digest, R557 seed manifest and generator, population/policy identities, feature and legal-action providers, budgets, source identities and the training-only access scope. Exact mismatch or digest failure stops the run before roots are generated.

No owner comment, manual lock freeze, approval label or separate reviewer authorization is required. The same deterministic lock is regenerated in CI and at execution; it is not a hand-maintained repository file.

The training run may access only the 12 `training` roots. Its receipt records exact roots, source/provider identities, run configuration, cell dispositions and whether later partitions were accessed. The run is development evidence, not qualification.

### Candidate-coverage treatment

R509 candidate coverage is separate evidence from mechanics research, Engine implementation, conditional simulation and WPR development.

- When an accepted, current, source-bound R509 receipt is present, the runner binds each cell to its accepted supported class/skill domain.
- When that receipt is absent, training still proceeds using the maintained known-subset diagnostic provider. WPR and other supported development outputs may be fitted and evaluated; action-value outputs remain `known_subset_diagnostic`, incomplete and **NOT_QUALIFIED** for complete action-selection claims.
- A present but malformed, stale or identity-mismatched receipt is an error. It is never silently treated as an absent receipt.
- A diagnostic or synthetic row never becomes accepted R509 coverage. Complete-domain action-selection qualification still requires independently supported candidate/target/cost/readiness evidence and a valid receipt.

Keep observed source facts, deterministic derivations, inferred mechanics, simulator assumptions and unresolved behavior separately labelled. Synthetic simulation output does not prove server behavior or live legality.

## 3. Model selection

After development training, preregister the finite candidate shortlist, exact model/feature/provider/baseline identities, scoring rule, tie-break, compute budget, exclusions and failure handling before reading any `model_selection` root.

Use the 12 selection roots once. Freeze the chosen candidate/configuration and its identity in an immutable result. Do not run adaptive sweeps, repeatedly tune against the same roots, or inspect calibration/final-test roots during selection. If a materially different search is needed, version a new protocol and data allocation before accessing the new partition.

## 4. Calibration development

After candidate selection is frozen, combine the 12 training roots and 12 calibration roots for development fitting and cross-fitting. Calibration roots are development data, not an untouched holdout after fitting.

Under the current 24-cluster allocation, R369 deterministically assigns four folds (six held-out clusters and 18 fit-complement clusters per fold). Each complement must independently retain at least five decisive roots, at least 20 decisive non-draw rows and both policy-side classes. The combined out-of-fold set must retain at least 20 decisive observations and both classes before a calibrator is fitted. A failed floor produces `NOT_QUALIFIED` or `NOT_RUN`; do not rebalance outcomes, change folds post hoc or inspect final-test data to rescue it.

Bind the fitted model/calibrator to exact root lists, fold assignments, feature/provider/schema identities, simulator/runtime and evaluator identities. Report raw and calibrated results separately.

## 5. Untouched confirmation and three qualification axes

Freeze the selected candidate, baselines, target/prediction point, draw policy, metrics, sample floors, exclusions, subgroups, uncertainty/multiplicity rules, analysis code and exact artifact identities before any final-test root, hash or outcome is read. Then execute the 12 `final_test` roots once. Record all attempted, completed, blocked and excluded results. No owner or reviewer approval is an execution prerequisite; the immutable preregistration and automated split-integrity checks enforce the boundary.

Report these axes separately for every population×mode cell:

**Action-selection quality**
- Complete supported legal candidate set, where source evidence establishes it.
- Top-choice agreement, pairwise ranking, NDCG@k and normalized regret (mean, p95, p99 and worst case) against converged references.
- Legal-candidate coverage and illegal selections reported separately.
- A known-subset action model remains diagnostic and cannot qualify complete action selection.

**WPR predictive quality**
- Define outcome, prediction time, target population and draw handling.
- Report raw/calibrated Brier score and skill, log loss and skill, fixed/adaptive ECE, slope/intercept, reliability and discrimination metrics where meaningful, with denominators, natural prevalence, exclusions and uncertainty.
- The current R419 v1 per-cell primary candidate requires exact population binding, validated cross-fitted calibration and split isolation; both terminal classes; at least 10 decisive evaluation root clusters and 100 decisive non-draw decision-state rows; completed calibrated-path bootstrap; calibrated fixed-bin ECE ≤ 0.10 by point estimate and 95% upper interval; calibrated AUC > 0.5 by point estimate and 95% lower interval; average precision above prevalence; and positive calibrated Brier skill by point estimate and 95% lower bound. A cell failing any prerequisite is not qualified. Any change to this candidate rule must be versioned before final-test access.

**Integrated decision/match quality**
- Compare the actual integrated path with named reproducible baselines on matched supported roots, using comparable information, rules and compute.
- Report win/draw/loss and tactical outcomes with denominators, uncertainty and subgroup results. Require a practically meaningful improvement set before confirmation, without material supported-scope regression or safety/reliability trade-off.

No aggregate can hide a failing, unsupported or under-sampled cell. Scenario counts are not calibrated probabilities; synthetic results remain separate from observed-game results.

## 6. Data and runtime boundaries

Training, selection, calibration and final-test are separate, one-way data-access stages. No future partition's row, root hash or outcome may be consumed early. All artifacts bind to exact source, provider, policy, model, evaluator, simulator and data identities.

Opponent private inventory is not accessed or inferred from unauthorized sources. Use decision-time features and preserve actor, match, turn, cursor, source path and knownness. Hypothesis worlds may generate additional candidate actions from the controlled actor's observed inventory/current state and infer game-mechanic availability, target eligibility, costs, readiness and legality; each world may produce a different candidate set. Such candidates may inform live recommendations and own-turn action selection while remaining explicitly labelled as inferred. Keep this separate from formal source-backed R509 coverage and qualification: inferred candidates do not become corroborated coverage solely because a model selected them. A hypothesis cannot fabricate the authenticated account, ownership of the current turn, actual server permission flags, credentials, request identity, safe transport or authority to act for another player. Live writes require those operational facts independently, and server acceptance/rejection must be reconciled with fresh state.

No training or diagnostic run enables action submission, production activation, unattended matchmaking or actions for teammates/opponents. In live operation, the decision Engine derives candidate availability and game-rule legality from supported and labelled hypothesis mechanics. The runtime separately verifies the authenticated account, fresh own turn, actual server permission, request identity and outcome reconciliation; server acceptance/rejection updates the inferred mechanics evidence.

## 7. Final model decision

The team completes research, implementation, training, selection, calibration, untouched confirmation, qualification analysis and exact-package verification without owner approval checkpoints.

The sole owner decision is made against the final qualification dossier and exact model/package identity:

- **ACCEPT** the qualified model/package for release; or
- **RETURN FOR MORE TRAINING** when any required axis, sample floor, supported scope, safety or reliability criterion is not met.

Acceptance is the only owner decision in the product lifecycle. There is no separate Gate 0 approval, model-selection approval, calibration approval, confirmation approval or post-acceptance activation approval. Machine-enforced data integrity, privacy, account/turn/permission and transport safeguards remain mandatory and are not owner gates.
