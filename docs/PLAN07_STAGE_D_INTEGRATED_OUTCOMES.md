# Stage D integrated match-outcome reporting contract

**Disposition: reporting utility and synthetic contract only.** This work does not execute matches, read final-test outcomes, set a protocol threshold, preregister Stage D, qualify a policy, or authorize a pilot.

**Coordination:** dispatch #148  
**Technical workstream:** Stage D issue #392  
**Governing proposal:** PLAN07_STAGE_D_R557_PREREGISTRATION_DRAFT.md

## Gap addressed

The maintained R273 runner returns a pair of complete terminal outcomes after running two policies from the same initial state/seed with their seats swapped. R557 v2 and R419 provide a validated source-root/cell manifest. The action-policy evaluator reports action ranking/regret, and Strategic Move Elo reports relative ratings, but neither is the per-cell integrated W/D/L and root-clustered paired-outcome report required by Plan §7.

This utility consumes those existing tournament outputs and the validated R557 v2 root manifest. It does not alter simulator behavior or generate a match.

## Input and validation

The caller supplies the R557 v2 root-cluster manifest and zero or more per-cell outputs from R273 runSelfPlayTournament(). Each supplied cell identifies its population ID and match mode; the tournament object is the existing runner result, with its metadata, completed pair records and blocked pair entries.

The evaluator:

- Runs R419's maintained validateCrossPopulationRootClusterManifestV2() and requires producer-backed source/population receipts. Structural-only legacy manifests are not accepted.
- Emits all six population×mode cells. A missing run remains an explicit not_run cell; it is never silently omitted.
- Admits a completed pair only if its source-root identity, initial-state digest, source-root receipt digest, population-root receipt digest and root-manifest digest match that exact cell in the validated R557 v2 manifest.
- Admits only roots in the manifest's untouched final_test split. Training, model-selection and calibration roots fail closed.
- Requires the tournament simulator and policy identities to match the R557 population contract. Policy A is the cell's population policy; policy B is its declared opponent/baseline.
- Requires each pair to be complete and terminal, with exactly two terminal rows: A ally/B enemy, then A enemy/B ally. Both rows must bind the same initial-state digest, scenario digest, simulator configuration and seed, with a known winner (A, B or draw) and terminal-state digest.
- Rejects duplicate pair IDs, policy drift, cross-cell receipt reuse, incomplete terminal rows and unverified legacy roots.
- Preserves blocked pairs as exclusions. Their count and available final-root hint count remain visible, but a blocked pair never supplies a completed terminal result or a completed-root count.

## Denominators and summary definitions

For each population/mode cell, the report includes:

- Expected final-test source-root clusters from the validated split manifest.
- Completed source-root clusters represented by at least one accepted pair, and missing final-test roots.
- Scheduled pair count, completed pair count and blocked pair count.
- Scheduled terminal-match slots (two per scheduled pair) separately from completed terminal-match count (two per fully completed pair).
- Match-level policy-A wins, policy-B wins and draws; policyAScoreRate = (A wins + 0.5 × draws) / completed terminal matches.
- Paired score difference and an exploratory source-root-cluster bootstrap interval.

A pair contributes two match outcomes. For each seat-swapped pair, policy A's score is 1 for an A win, 0.5 for a draw and 0 for a B win. Its paired difference against policy B is the sum of the two scores minus 1. Multiple deterministic no-luck branches/pairs are averaged within their immutable source-root cluster. The final point estimate is the equally weighted mean of completed root-cluster differences; branch count never increases the independent-root denominator.

Blocked pair handling is conservative. R273 records a blocked scenario but does not preserve a partial first-seat terminal result when the second seat fails. Consequently the report publishes two scheduled terminal-match slots per pair, the completed terminal rows it actually received, and blocked-pair counts. It does not infer that both scheduled matches were attempted or that a partial first match completed.

## Uncertainty and qualification boundary

The evaluator defaults to 2,000 deterministic source-root-cluster bootstrap replicates and 95% percentile intervals. The bootstrap resamples source-root clusters, keeping every pair/branch under one root together. The method is labelled exploratory and non-gating in both JSON and Markdown output. This is not an approved Stage D integrated-outcome confidence rule; the protocol draft still requires independent approval of the practical-improvement margin, interval procedure and non-inferiority margins before confirmation.

The report always sets qualificationEligible, thresholdsApplied and finalTestAccessAuthorizedByThisReport to false. A complete descriptive report is not a pass. Incomplete coverage, blocked pairs or missing cells remain explicit. No WPR decision-state observation is counted as a match-level outcome, and this tool does not compute WPR metrics or decision-policy ranking/regret.

## Privacy and evidence limits

The JSON receipt contains aggregate counts, population/mode labels, frozen policy descriptors, the source-root manifest digest and aggregate interval summaries. The Markdown rendering contains only population/mode aggregates and interval summaries. Neither output emits per-root identities, per-pair IDs, seeds, terminal-state hashes, initial-state data, raw roster data, player/account identities or match traces.

The evidence class remains engine_simulator_terminal_outcome. It is not observed-game/current-client evidence, complete-ruleset authentication, production readiness or Strategic Move Elo. The tool does not change the draft's DRAFT_NOT_PREREGISTERED disposition, approve final-test access, or choose thresholds.

## Reproduction

From the repository root, run the contract test:

    node tests/plan07-stage-d-integrated-outcomes.cjs

To create a report later from six existing R273 tournament result objects and their exact R557 v2 manifest, assemble an input JSON with rootClusterManifest, cellRuns, and optional bootstrapReplicates/bootstrapSeed, then run:

    node scripts/plan07_stage_d_integrated_outcomes.js --input-json INPUT.json --output-json integrated-outcomes.json --markdown integrated-outcomes.md

The tool only summarizes supplied tournament outputs; it does not launch R273 or execute the Engine. Missing cell runs are rendered as not_run.
