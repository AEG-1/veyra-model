# LOCKED-05 execution roadmap

**Active workstream:** Step 6 — R458/R460 synthetic optimization and V2 evaluator implementation. Missing captures are not a dependency for this work.

## Step 6 deliverables

### A. Complete canonical action domain

- Complete source/rule-derived action and resource-availability matrices for all 12 classes in 1v1 and 5v5.
- Classify each action/field as complete, conditional, synthetic-assumption-only or unresolved.
- Preserve every independently supported native Heal/Revive/Support/action path; quarantine only genuinely unknown action envelopes.
- Exhaustively enumerate legal root siblings; no root-action pruning.

### B. Synthetic robustness and policy optimization

- Build reproducible mixed-class 1v1/5v5 roots with varied rosters, resources, inventory, targets, states and turns.
- Run deterministic/no-luck and paired rule-defined stochastic counterfactuals.
- Run labelled Tier 1 scalar sweeps and separate Tier 2 mechanics hypotheses; withhold assumption combinations from challenger evaluation.
- Compare challengers with frozen R455 on independent canonical roots and matched terminal matches across all three operating configurations.
- Promote no challenger until original Gate A and V2 decision-quality/strength criteria pass.

### C. V2 WPR and Strategic Move evaluation

- Retain the R500 adaptive-ECE tie-safety correction and its regression tests.
- Complete the full V2 WPR evidence/provenance contract and independent metric validation.
- Complete Strategic Move dual-reference convergence, complete-action-set audit, top-choice agreement, pairwise concordance, NDCG@5, regret tails/worst-root and 99% bounds.
- Do not treat evaluator unit tests as final-holdout or model qualification evidence.

### D. Large-scale synthetic evaluation and runtime hardening

- Build reproducible bounded batches with root-cluster-disjoint splits and immutable batch receipts.
- Implement the eight-opponent paired tournament panel.
- Implement the ten-million-envelope-per-cell correctness harness and replay/feature-isolation/fault-injection suites.
- Implement runtime million-request reliability and pinned-hardware latency harnesses.
- A timeout is incomplete; resume from the last verified batch.

## Later sequence (do not jump ahead)

1. Gate Q / Annex A V2 final-engine qualification.
2. Gate P / R462 production-ready freeze with live submission hard-locked.
3. Gate D / R463 read-only pinned-dataset verification.
4. Gate B Stage 2 source-backed Strategic Move Elo, then Gate D closeout.
5. Gate E / R464 explicit activation decision.

## Near-state-of-the-art is separate

Gate X requires at least five independently developed external reference systems selected before confirmatory testing, with the same legal information, action interface, resource/compute budget and starting-state distribution. No near-state-of-the-art claim is permitted if that independent comparison is unavailable or incomplete.
