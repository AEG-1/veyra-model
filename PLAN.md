# VEYRA — OPERATING PLAN 06 (LOCKED)

**Plan ID:** `VEYRA-OPERATING-PLAN-06`  
**State:** **LOCKED — USER-DIRECTED ACTIVE BASELINE**
**Lock date:** 2026-12-04  
**Revision date:** 2026-12-05 (corrected user-directed evidence-tier scheduling annotation only)  
**Derived from:** `VEYRA-HEADLESS-AUTOMATOR-LOCKED-05` (user-supplied source dated 2026-12-02)  
**Source SHA-256:** `b44a41e5c1e627e90f72ca3a168365539c3cf1596d5b26642837f18ca2f34e8c`  
**Qualification standard retained:** `VEYRA-FINAL-ENGINE-END-STATE-v2.0` (Annex A below)  
**Purpose:** preserve VEYRA's durable product fundamentals while removing stale revision pins, completed implementation sequencing, duplicated rules, and low-level historical details from the active plan.

> This is the locked execution baseline adopted at the user's direction. Its objectives, execution sequence, evidence tiers, population definitions, acceptance criteria, Annex A V2 thresholds and release-safety controls are fixed. The original LOCKED-05 file is preserved unchanged as historical source. This lock does not claim that any gate has passed or authorize production action submission.

---

## 1. Product objective

Build **one integrated, deterministic-first VEYRA headless decision Engine** that chooses exceptionally strong legal actions for its controlled actor, models the behavior of game-managed teammates and Defense AI, evaluates its own frozen policies, produces calibrated match-outcome probabilities, and can be deployed safely.

The finished system must:

- Select only legal actions from the complete canonical action set available to the controlled actor at decision time.
- Use canonical rules, complete known state, native reducers and schedulers as the authority for game mechanics.
- Evaluate actions using counterfactual/reference outcomes and independent decision-quality evidence.
- Predict match outcomes with a separate WPR model. WPR predicts outcomes; it does **not** select skills, targets, or moves.
- Support the six canonical population cells formed by **1v1 / 5v5** and the three operating configurations below.
- Reach the absolute internal high-bar standard in Annex A v2 across every applicable population cell.
- Be production-ready before opening the external match dataset for verification.
- Keep live action transport disabled until the final, explicit release authorization.

### Operating configurations

1. **Engine vs Defense AI:** VEYRA controls its actor; the game manages the opposing defender.
2. **Engine + game-managed teammates vs Defense AI:** VEYRA controls one actor; the game manages the other teammates and opposing defenders.
3. **Engine vs Engine:** both sides use separately frozen VEYRA policies.

The primary supported modes are 1v1 and 5v5. Other team sizes require explicit scope approval.

---

## 2. Permanent product fundamentals

These are the durable rules of the project. They remain in force while objectives, implementation details, versions, and work sequencing may change.

1. **One cumulative Engine.** All production behavior belongs to one integrated Engine. Experimental policy/model artifacts may be versioned separately, but there must not be competing production Engines or disconnected runtime implementations.
2. **Rules define mechanics.** Canonical game definitions, complete decision-time state, native reducers, providers and schedulers determine legal actions and transitions. Captures are evidence about behavior, not the ruleset itself.
3. **Complete legal-action domains.** Enumerate every legal sibling at each scored decision root. Do not prune legal actions to make a batch complete or to simplify a policy comparison.
4. **Isolate exact unknowns.** An unresolved field or mechanic quarantines only the affected action, field, event, interval or claim. Continue independent actions, classes, roots, modes and tests.
5. **Unknown is not a value.** Preserve missing, unknown, explicit null, zero, false, malformed and parse failure as distinct states. Never silently replace an unknown with a default or analyst guess.
6. **Evidence tiers stay separate.** Tier 0, Tier 1 and Tier 2 retain the definitions in Section 3. Synthetic assumptions cannot be promoted to canonical facts or source-backed results.
7. **No historical human optimal-action labels.** Historical human/player choices and winners are observations, not proof of optimal actions. Train the Strategic Move selector from Engine-generated legal actions and Engine-generated counterfactual/rollout outcomes. Historical AI outcomes are usable only with exact controller/policy provenance and only for the population they actually represent.
8. **Strategic Move and WPR are separate.** The move selector ranks legal actions. WPR estimates match outcomes for a frozen population/policy. Neither model may leak future outcomes or private/opponent-only state into decision-time features.
9. **No popularity-triggered policy changes.** Do not retrain or alter policy from class pick share, skill-use frequency, matchup prevalence, player popularity or historical human win rates. Changes must be justified by rule/mechanics changes, explicit policy objectives or measured decision performance.
10. **Synthetic work does not wait for captures.** Missing, late or unusable live data must not block canonical rule implementation, synthetic root generation, policy research, tournament harnesses, evaluator development or offline production hardening.
11. **A test proves only what it tests.** Unit tests, synthetic matches, partial replays and smoke tests cannot be represented as live verification, model qualification, training completion or production readiness.
12. **No retroactive qualification.** A receipt is valid only for the artifact hashes, population, thresholds, data splits and protocol it actually tested. Old results do not pass a newer qualification standard.
13. **Production is fail-closed.** Live action transport is disabled by default. Only Gate E can authorize activation, and only after validating the exact delivered artifacts and release controls.
14. **Forward progress is outcome-based.** Each work cycle should deliver an integrated Engine improvement, completed acceptance test, qualification artifact, production-readiness deliverable or reproducible blocker with a precise next test. Refactoring is appropriate when needed to enable or protect one of those outcomes, but is not a substitute for them.
15. **Keep the plan clean.** Do not append revision diaries or run logs. Put implementation details and test receipts in versioned repository docs, issues and evidence packages.

---

## 3. Evidence and runtime-field policy

Every root, action envelope, rollout, match, model artifact and qualification receipt must identify its evidence tier.

### Tier 0 — canonical/rule-derived synthetic evidence

**Current scheduling label: [SKIPPED — DEFERRED RESEARCH].** New Tier 0 evidence generation/admission is deferred for this work cycle only. The canonical/rule-derived evidence definition and all qualification requirements remain unchanged.

Inputs come from fixed rules, complete known decision-time state, native reducers/schedulers or deterministic Engine derivations. Legal-action sets and outcomes are generated by the Engine under those rules. Tier 0 may support canonical policy, WPR and synthetic tournament qualification only when each gate's independent acceptance criteria and holdout rules are satisfied.

### Tier 1 — synthetic-assumption sensitivity evidence

**Current scheduling label: [SKIPPED — DEFERRED RESEARCH].** New Tier 1 sensitivity research is deferred for this work cycle only. Its permitted experimental uses and prohibition on qualifying canonical or production gates remain unchanged.

Explicit hypotheses for values or behavior not established by canonical rules or source evidence. Every assumption must be named, typed, scoped, seeded where stochastic, bound to an immutable manifest, and identify whether it is decision-time observable, a scenario parameter or a future event outcome. Tier 1 may support plumbing tests, sensitivity sweeps, synthetic stress matches and experimental research. It cannot by itself qualify canonical policy, WPR, final-engine, source-verification or production gates.

A grid of analyst-selected values is not an observed probability distribution. Do not fit a distribution to a sweep grid or silently choose the most favorable setting as canonical.

### Tier 2 — alternative-mechanics hypotheses

**Current scheduling label: [SKIPPED — DEFERRED RESEARCH].** New Tier 2 alternative-mechanics research is deferred for this work cycle only. Its separate-scenario and research-only boundaries remain unchanged.

Competing hypotheses for unresolved non-scalar mechanics. Keep each hypothesis as a separate scenario; report each and the worst case. Do not average alternatives into a false authoritative rule. Tier 2 is research-only and cannot qualify a gate or change production behavior.

### Runtime-field classification

Every field used by the Engine or a model must be classified as one of:

- **Known/derivable:** compute from canonical definitions and complete state.
- **Decision-time observable:** expose only if genuinely available before the action is selected.
- **Synthetic assumption:** accept only as an explicit, manifest-bound research input.
- **Future stochastic/event outcome:** generate through seeded paired branches or the rule-defined stochastic mechanism; never leak the realized future value into policy features.
- **Unknown:** preserve as unknown and fail closed only for the affected envelope.

---

## 4. Product architecture and decision contracts

These are logical boundaries within the single cumulative Engine, not instructions to create separate production executables.

### Canonical mechanics and state

The native rules, skill definitions, costs, target rules, effects, shields, resource ledger, reducers and scheduler define mechanics. Reuse existing native paths; do not create duplicate resolvers for already implemented behavior.

### Actor-bound decision roots and legal actions

A decision root must bind the actor, side, turn/decision identity, complete known state, target set, native inventory/availability, legal-action set, scheduler context and provenance. Legal-action generation must cover every applicable availability, cost, target, slot and mode constraint. Incomplete roots remain quarantined from qualifying denominators.

### Strategic Move selector

The selector chooses among the complete legal-action set using legitimate decision-time observations, deterministic/no-luck evaluation and paired rule-defined stochastic/counterfactual evaluation. Its feature provider/schema and policy identity are frozen with each result. Challenger promotion requires independent canonical holdouts and the criteria in Annex A; a small tournament win is insufficient.

### WPR outcome model

WPR estimates outcome probability for one frozen population/policy/simulator identity. It is calibrated and evaluated separately for all six population cells. It is not an action selector. Training, model-selection, calibration and final-test root clusters must be disjoint.

### Evidence and reproducibility

Bind roots, legal actions, rosters, seed, policy, simulator, feature schema, runtime configuration, assumption manifests, outcomes, model artifacts and evaluator outputs to exact versions/hashes. Preserve parent/child ancestry and group mirrored or derived runs under their common independent root cluster.

---

## 5. Gate map and dependencies

| Gate | Meaning | Evidence boundary |
|---|---|---|
| **A — Strategic Move policy** | Canonical Engine-generated legal-action roots, action values/counterfactuals, training and independent decision-quality holdouts | Tier 0 evidence is required for qualification; Tier 1/2 are research only |
| **B Stage 1 — synthetic tournament** | Paired, seat-swapped internal tournaments across all three operating configurations | Simulator-relative synthetic evidence; never source-backed Elo |
| **B Stage 2 — source-backed Strategic Move Elo** | Evaluation on source scenarios admitted and replayed under Gate D | Uses only admitted source cohorts and exact controller/action provenance |
| **C — WPR** | Separate outcome-probability model development, calibration and qualification | Final `wpr_qualified` status must meet Annex A v2; legacy weaker Gate C numbers are not a final pass |
| **Q — final-engine quality** | Every applicable Annex A v2 criterion passes for the same frozen hashes | All six populations pass independently; no retroactive use of legacy receipts |
| **P — production readiness** | Deployable, hardened package with offline adapter/operations tests and live submission still disabled | Must pass after Q and before D |
| **D — source verification** | Read-only live-source integrity, attribution, accepted-action provenance, replay and reconciliation | Begins only after P; cannot close until B Stage 2 is complete |
| **E — activation** | Explicit final release decision | Only gate that can lift the live-action hard lock |
| **X — external comparison** | Independent benchmark against at least five external systems | Separate claim gate; required only for a near-state-of-the-art claim |

**Dependency order (unchanged):** A, B Stage 1 and C development/qualification → Q → P → D admission/replay → B Stage 2 → D closeout → E. Gate X is independent and does not replace an internal gate. Work on independent synthetic or offline tasks may proceed in parallel, but no gate is passed without its own evidence.

**Current scheduling labels (user-directed 2026-12-05):** Tier 0, Tier 1 and Tier 2 evidence work are each **[SKIPPED — DEFERRED RESEARCH]** for the present work cycle. These labels are scheduling-only: the tier definitions, permitted-use boundaries, gate acceptance criteria, dependency order, thresholds and release controls are unchanged. Tier 0 evidence generation/admission is not complete; no Tier 0 roots are admitted and no Tier 0-dependent qualification may be claimed while that work is deferred. Existing Tier 1 diagnostic records remain historical only; no new Tier 1 sensitivity work or Tier 2 alternative-mechanics research is in the current work queue. Gates A/B/C/Q/P/D/E/X remain defined and can pass only on their full required evidence after the relevant work resumes. Gate B Stage 1 and Stage 2 are not independently marked skipped. The current design focus is Product Architecture and Gate Map in Sections 4–5. Section 6 Phases 1 and 2 remain defined and unchanged.

---

## 6. Execution sequence

The order below replaces the old R453–R464 revision-number schedule. It describes dependency order, not a promise that a particular numbered Engine revision is current. Work on independent items may proceed in parallel where their inputs and acceptance tests are independent.

### Phase 0 — establish the canonical source baseline

- Keep the original LOCKED-05 document unchanged as historical source; use this locked Plan 06 as the sole active requirements baseline for execution.
- Import the exact active cumulative Engine, its runnable dependencies, tests and required manifests into the canonical repository.
- Verify the Engine, plan, tools and package identities by byte count and cryptographic hash. Distinguish the active cumulative Engine from frozen diagnostic/audit parents; an audit fixture must never be mistaken for the active product.
- Maintain one canonical source branch and a reviewable pull-request workflow. Protect the release branch once the required CI checks are real and stable.
- Do not block independent synthetic work solely because repository import is incomplete.

### Phase 1 — complete the canonical action domain and root provider

- Complete the source/rule-derived class × mode × action × resource/availability matrix for all 12 supported classes in 1v1 and 5v5.
- Classify each row as `complete`, `conditional`, `synthetic-assumption-only` or `unresolved`, with exact scope and evidence provenance.
- Implement and independently validate an Engine-owned offline self-play inventory/availability provider for arbitrary actors. A current-viewer inventory is authoritative only for that viewer/actor; it must not be generalized to teammates or opponents.
- Bind actor identity, exact decision key, inventory, availability gates, native scheduler/initiative/phase and complete decision-time state to each generated root.
- Generate genuinely independent root clusters and seeds with varied actors, targets, roles, resources, positions, HP, shields, statuses/effects and action composition where the rules support those axes.
- Enumerate every legal sibling at each root. Incomplete domains remain quarantined; a replay of an action subset does not make the missing siblings complete.
- Keep unresolved Heal/conditional outcomes, delayed-effect routing, expiry and other true unknowns isolated to their exact envelopes or Tier 1/2 scenarios.

**Acceptance:** an independent audit can reproduce root identity, actor inventory, native scheduler context and every legal action; verify complete coverage; and show that unknown/private/future fields cannot enter decision features.

### Phase 2 — counterfactual and synthetic match evaluation

- Evaluate every legal root candidate with deterministic/no-luck reference outcomes and paired rule-defined luck/crit outcomes.
- Bind every result to the root, action, simulator, policy, feature schema, assumption tier and seed.
- Run labelled Tier 1 sweeps and separate Tier 2 alternatives; report per-assumption and worst-case outcomes.
- Generate terminal matches for all three operating configurations and both modes using mixed-class active rosters and reproducible seeds.
- Use bounded, resumable batches with immutable per-batch receipts. A timeout is incomplete; resume from the last verified output without overwriting it.
- Validate the controlled actor actually received and used decisions before counting a match as policy evidence. For paired tournaments, verify matched roots, both seat orientations where symmetric, complete action sets and terminal outcomes.

**Acceptance:** independent replay reproduces every counted result; incomplete or blocked pairs are excluded, never treated as losses or successes; synthetic Elo remains diagnostic.

### Phase 3 — Strategic Move policy development and qualification

- Generate training examples only from Engine-generated legal actions and Engine-generated counterfactual/rollout outcomes.
- Keep the inherited frozen Strategic Move benchmark (identified as R455 in LOCKED-05) until a challenger satisfies the promotion requirements. Pin the exact policy artifact and hash in each evaluation manifest; the plan does not hard-code an Engine revision or policy hash.
- Split by independent root clusters and policy seeds. Withhold assumption combinations from challenger evaluation and retain a separate untouched Tier 0 holdout.
- Train experimental challengers using canonical data and explicitly labelled synthetic-assumption research data, while preserving tier labels and preventing assumptions from leaking into canonical qualification.
- Evaluate complete action ranking, top-choice agreement, pairwise ordering, NDCG@5, mean/tail/worst-root regret and confidence bounds using at least two independently implemented, converged reference evaluators.
- Promote no challenger until it passes the original canonical policy requirements and Annex A decision-quality criteria, while improving or preserving matched-match performance across all three configurations.

### Phase 4 — WPR development and qualification

- Keep WPR distinct from the Strategic Move selector.
- Fit and calibrate separate models for all six canonical population cells; do not transfer calibration across mode, controller composition, policy or simulator identity.
- Preserve root-cluster-disjoint training, model-selection, calibration and final-test partitions.
- Implement all Annex A v2 metrics, subgroup checks, cluster-bootstrap confidence bounds, multiplicity control and leakage/adversarial tests before running confirmatory qualification.
- Keep Tier 1 and Tier 2 WPR sensitivity reports separate from canonical qualification.
- Do not call WPR qualified from smoke tests, small fixtures, legacy thresholds or evaluator self-tests.

### Phase 5 — internal paired panel and final-engine qualification (Gate Q)

- Freeze R455 and at least eight distinct internal reference policies spanning materially different policy families, including game-managed/Defense AI behavior. Cosmetic or seed-only variants are not independent opponents.
- Run paired root-cluster comparisons across all six population cells, both seat orientations, all required opponents and complete terminal receipts.
- Build and execute the per-cell adversarial correctness, deterministic replay, feature-isolation, fault-injection, runtime reliability, pinned-hardware latency and offline lifecycle harnesses.
- Run the confirmatory V2 evaluation only after training, model selection, policy selection, WPR calibration and thresholds are frozen.
- Every population and every mandatory Annex A criterion must pass for the same final Engine/policy/WPR/simulator/schema/configuration hashes. A passing population cannot compensate for a failing one.
- Keep the external five-system comparison separate as Gate X. Internal qualification does not imply near-state-of-the-art status.

### Phase 6 — production readiness (Gate P)

Gate P means deployable and operationally ready; it does not authorize live action submission.

- Integrate the selected qualified Engine, policy and WPR into one cumulative executable with exact hashes.
- Complete the production adapter and configuration schema, authenticated account/actor/turn/side/living-state checks, and a distinct team-leader ownership check where applicable.
- Bind the controlled actor's server-returned inventory to canonical action construction, target derivation, costs/effects and response acceptance semantics.
- Implement idempotency and safe retry: record explicit rejection; after timeout, malformed or ambiguous response, reread state before retrying.
- Provide structured diagnostics, safe error handling, logging, health/readiness checks, config validation, kill switch, rollback and recovery procedures.
- Verify live action transport is disabled in the code, configuration, tests and packaged artifact. All Gate P tests must be offline mocks/fixtures or local simulator; no test may contact a live action endpoint.
- Freeze and independently inspect Engine, policy, WPR, schema, runtime configuration, deployment and rollback hashes. Complete the Annex A lifecycle/fault requirements.

**Gate P signoff occurs after Gate Q and before dataset opening.**

### Phase 7 — read-only live-source verification (Gate D)

- Open the pinned external dataset only after Gate P signoff. Keep all source processing read-only.
- Verify source integrity, match/mode/side/controller attribution, opening and actor-turn roots, actor inventory where available, source-linked accepted actions, opening-to-terminal replay, deterministic state/resource/effect reconciliation and independent admitted holdouts.
- Treat source fields as field-aware evidence. Admit consistent valid fields/ranges and quarantine only the affected claim or interval where evidence is missing or contradictory.
- Do not use captured human choices as optimal-action labels or fit the synthetic Strategic Move policy from the dataset.
- A successful server response or server-committed event is the acceptance authority for an action; presentation flags and spectator UI state are not action-legality or controller-attribution oracles.
- Do not require a separate exhaustive server-side legal-action dump or action-set hash parity for source verification. Derive the candidate request from the controlled actor's authoritative inventory plus canonical Engine rules; verify the accepted action from the server response/committed event. Never infer private teammate or opponent inventories from the controlled actor's inventory.
- Complete source-backed Strategic Move Elo (Gate B Stage 2) using only admitted source scenarios after source admission/replay succeeds. Gate D cannot close until this dependent evaluation is complete. Report only the populations supported by the admitted source.

### Phase 8 — final activation decision (Gate E)

- Revalidate the exact delivered Engine/policy/WPR/configuration hashes and all required gate receipts.
- Recheck identity/leadership, action acceptance/retry semantics, kill switch and rollback package.
- Require an explicit release decision. Gate E is the only step that may lift the live-action hard lock.
- Without that decision, the production-ready package remains staged but inactive.

### Gate X — optional external near-state-of-the-art claim

Gate X is separate from product readiness and internal final-engine qualification. Do not make a near-state-of-the-art claim unless at least five independently developed external systems are evaluated under the common sealed benchmark and every Annex A external-comparison requirement passes. If those systems are unavailable, record `external_near_sota_comparison: unavailable`; internal Gate Q may still be reported without an external claim.

---

## 7. Engineering and evidence workflow

For each work cycle:

1. Identify the active deliverable, the exact code/rule path and its acceptance test before changing behavior.
2. Inspect the exact cumulative Engine, relevant canonical rule path and tests before modifying code.
3. Make production behavior changes in the cumulative Engine. Keep research artifacts tied to its exact identity.
4. Add positive, negative, boundary, adversarial and regression tests for changed mechanics/provider/runtime contracts.
5. Run syntax validation; run the complete retained fast suite in one process; run every required slow shard. Report exact commands, shards, skips and failures.
6. Preserve root/action/roster/seed/policy/simulator/assumption hashes, parent-child ancestry and complete terminal receipts.
7. Use immutable bounded batches. Never overwrite verified outputs; never report timeouts or partial runs as complete.
8. Keep every status distinct: `PASS`, `INCOMPLETE`, `BLOCKED_BY_EXACT_INPUT`, `SYNTHETIC_ONLY`, `NOT_IMPLEMENTED`, `NOT_QUALIFIED` or `NOT_RUN`.
9. Do not rerun settled audits without a code change or a specific falsifiable question that could change the result.
10. Verify exact artifact hashes and package integrity before every handoff.

### Capture/source handling

Captures are useful but imperfect observations. Preserve provenance, timestamps, stream identity, source rows and hashes. Do not treat missing events as proof that an action did not occur. Keep valid partial evidence where possible and quarantine only the affected interval or claim. Do not open the pinned dataset before Gate D. Do not include raw authenticated captures, cookies, tokens or private browser data in a public repository or handoff.

---

## 8. Final quality standard — Annex A v2 (binding)

This annex retains the quantitative high-bar standard from LOCKED-05. It is not relaxed by this cleanup. Every mandatory criterion is conjunctive, applies to exact final artifact hashes and must pass independently in all six canonical population cells. Smoke tests, legacy Gate A/Gate C receipts, small fixtures and partial runs do not retroactively pass it.

### 7.1 Canonical population matrix and artifact identity

| Mode | Operating configuration |
|---|---|
| 1v1 | Engine vs Defense AI |
| 1v1 | Engine + game-managed teammates vs Defense AI |
| 1v1 | Engine vs Engine |
| 5v5 | Engine vs Defense AI |
| 5v5 | Engine + game-managed teammates vs Defense AI |
| 5v5 | Engine vs Engine |

Every receipt binds Engine, policy, WPR, feature schema, simulator, opponent policy, controller population, class/roster contract, configuration and data-manifest hashes. Do not pool populations or evidence tiers to conceal a failing cell.

### 7.2 WPR holdout and independence

For **each** population cell:

- At least **200,000 decisive binary terminal outcomes** on the final holdout.
- At least **20,000 independent initial-state root clusters**.
- At least **10,000 positive and 10,000 negative outcomes**. If natural prevalence does not meet this at 200,000, continue sampling; never rebalance/reweight the holdout.
- At least **5,000 held-out outcomes and 500 independent root clusters per each of the 12 supported classes**, where applicable. If a class is not applicable, record the exact rule/source reason.
- Separate root clusters for training, model selection, calibration fitting and final testing.
- Natural target-population prevalence. Report draws/non-binary outcomes separately; do not silently discard or relabel them.
- At least 20 fixed-width and 20 equal-frequency bins, plus 50-bin diagnostics and full reliability tables.

Root ancestry, shared initial-state construction, seeds and mirrored/derived scenarios belong to the same independent root cluster. Different row IDs do not create independence.

### 7.3 WPR absolute point-estimate thresholds

All thresholds apply to final calibrated probabilities on the natural-prevalence, unweighted holdout in **every** population.

| Metric | Required value |
|---|---:|
| Fixed ECE, 20 bins | **≤ 0.0030** |
| Fixed ECE, 50 bins | **≤ 0.0040** |
| Adaptive ECE, 20 bins | **≤ 0.0035** |
| Adaptive ECE, 50 bins | **≤ 0.0050** |
| Maximum absolute calibration gap in any preregistered bin with ≥1,000 outcomes | **≤ 0.010** |
| Brier Score | **≤ 0.015** |
| Brier Skill Score vs prevalence baseline | **≥ 0.94** |
| Log Loss | **≤ 0.075** |
| Log-Loss Skill Score vs prevalence baseline | **≥ 0.90** |
| ROC-AUC | **≥ 0.990** |
| Average-Precision Skill | **≥ 0.97** |
| Calibration slope | **0.99–1.01**, inclusive |
| Absolute calibration intercept | **≤ 0.010** |

Definitions:

- Let `p` be positive-class prevalence on the untouched holdout.
- `Brier baseline = p × (1-p)`; `Brier Skill Score = 1 - Brier(model) / Brier(baseline)`.
- `Log-Loss baseline = -[p ln(p) + (1-p) ln(1-p)]`; `Log-Loss Skill Score = 1 - LogLoss(model) / LogLoss(baseline)`.
- `Average-Precision Skill = (Average Precision - p) / (1-p)`. Report raw AP and prevalence.
- Freeze bin edges, binning algorithms, tie rules, empty-bin behavior, clipping and rounding before holdout evaluation. Use one preregistered clipping epsilon **≤ 1e-6**; report unclipped predictions and how many were clipped.
- Report raw pre-calibration and final calibrated metrics. Final calibrated values determine pass/fail; raw values remain required diagnostics.

### 7.4 WPR confidence bounds and subgroup robustness

Use at least **20,000 cluster-bootstrap replicates**, whole-root-cluster resampling, a preregistered deterministic seed and published implementation/version. Use multiplicity-adjusted **99% one-sided confidence bounds** across all six populations and primary WPR metric families. Undefined, unstable, non-finite or non-convergent bounds fail.

| Metric | Required adjusted bound |
|---|---:|
| Fixed ECE, 20 bins | 99% upper **≤ 0.0040** |
| Fixed ECE, 50 bins | 99% upper **≤ 0.0050** |
| Adaptive ECE, 20 bins | 99% upper **≤ 0.0045** |
| Adaptive ECE, 50 bins | 99% upper **≤ 0.0060** |
| Brier Score | 99% upper **≤ 0.0170** |
| Brier Skill Score | 99% lower **≥ 0.92** |
| Log Loss | 99% upper **≤ 0.085** |
| Log-Loss Skill Score | 99% lower **≥ 0.88** |
| ROC-AUC | 99% lower **≥ 0.985** |
| Average-Precision Skill | 99% lower **≥ 0.95** |
| Calibration slope | 99% interval wholly within **[0.985, 1.015]** |
| Absolute calibration intercept | 99% upper **≤ 0.012** |

Do not substitute unadjusted 95% intervals. Preserve cluster ancestry and mirrored-pair structure. Use a preregistered valid method for bootstrap replicates that lack a class; unstable intervals fail rather than being silently discarded.

For each predeclared class, roster, alive-count, controller and supported-state stratum with at least **5,000 outcomes and 500 root clusters**, require:

- Fixed 20-bin ECE **≤ 0.010**.
- Brier Skill Score **≥ 0.85**.
- Log-Loss Skill Score **≥ 0.80**.
- ROC-AUC **≥ 0.970** where both classes are sufficiently present.
- Calibration slope within **[0.90, 1.10]**.

Publish subgroup counts, point metrics, intervals, prevalence and missingness. Smaller strata are descriptive only. No post-hoc subgroup merging, favorable selection, hidden denominator changes, outcome filtering, class reweighting, duplicate-root inflation or calibration-on-test. ECE alone cannot pass WPR; proper scores, discrimination, calibration parameters, subgroups and confidence bounds are all mandatory.

### 7.5 Strategic Move decision-quality thresholds

For each population cell:

- At least **100,000 independent Tier 0 decision roots** and **25,000 independent root clusters**.
- At least **5,000 scored roots per supported class**, where applicable.
- Complete canonical legal-action enumeration at every scored root; no partial/unknown action domain in the qualifying denominator.
- A separate untouched decision-quality holdout; Tier 1/Tier 2 remain separate robustness reports.
- At least **two independently implemented reference evaluators** with frozen utility, continuation, opponent, search, compute and randomness definitions.
- Doubling reference budget must change best-action utility by no more than **0.05% of legal-action utility range on at least 99.5% of roots**. Independent evaluators must reach at least **0.995 rank correlation** for actions separated beyond the tie tolerance.

For root `r`:

`regret(r) = (U_best(r) - U_selected(r)) / (U_max(r) - U_min(r))`

Utilities cover the complete legal-action set. For zero/negligible utility range, use a preregistered absolute tolerance and report the affected roots; do not divide by zero or silently exclude hard roots. Actions are tie-equivalent only within **0.10%** of legal-action utility range.

| Metric | Required value in every population |
|---|---:|
| Top-choice agreement | **≥ 99.5%** |
| Pairwise action-order concordance for pairs separated by ≥0.5% of utility range | **≥ 99.5%** |
| NDCG@5 over complete action ranking | **≥ 0.998** |
| Mean normalized regret | **≤ 0.0005** |
| 95th-percentile normalized regret | **≤ 0.0025** |
| 99th-percentile normalized regret | **≤ 0.0050** |
| Maximum normalized regret | **≤ 0.020** |
| Complete legal-action coverage | **100%** |
| Illegal/unavailable/duplicate/malformed/non-canonical selected actions | **0 observed** |

Use multiplicity-adjusted 99% cluster-bootstrap bounds across populations:

- Top-choice agreement lower bound **≥ 99.0%**.
- Pairwise concordance lower bound **≥ 99.0%**.
- NDCG@5 lower bound **≥ 0.997**.
- Mean regret upper bound **≤ 0.00075**.
- 95th-percentile regret upper bound **≤ 0.0030**.
- 99th-percentile regret upper bound **≤ 0.0060**.

Publish per-population, per-class, roster/configuration, tail-regret and root-level results. No mean may conceal a subgroup or worst-root failure.

### 7.6 Internal paired tournament strength

The internal panel contains R455 plus at least **eight distinct frozen reference policies** spanning materially different policy families and including game-managed/Defense AI behavior. Freeze each opponent's identity, code/configuration hash, feature access, compute budget and policy version. Do not count cosmetic or seed-only variants as independent policy families.

For every population and every opponent, require at least **100,000 independent paired starting-root clusters**, both seat orientations from each root (at least 200,000 games per opponent/population). Use root-level pairing, seat-swap parity, cluster-aware 99% intervals and complete terminal receipts.

Match score is `win = 1`, `draw = 0.5`, `loss = 0`.

| Comparison | Required result in every population |
|---|---:|
| Final Engine vs R455 | score **≥ 0.70**, adjusted 99% lower bound **≥ 0.68** |
| Macro-average vs eight-policy panel | score **≥ 0.67**, adjusted 99% lower bound **≥ 0.65** |
| Each individual opponent | point score **≥ 0.58**, adjusted 99% lower bound **≥ 0.55** |
| Elo advantage vs R455 | **≥ +150 Elo**, adjusted 99% lower bound **≥ +125 Elo** |

All six cells must pass independently. Report W/D/L, match score, Elo, uncertainty, class results, seat effects and terminal receipts. This remains synthetic Gate B Stage 1 evidence; it is not source-backed Strategic Move Elo.

### 7.7 Correctness, replay and runtime

| Requirement | Final standard |
|---|---:|
| Supported rule-derived class/mode/action/resource matrix | **100% implemented and tested** |
| Legal-action enumeration on qualifying roots | **100% complete** |
| Illegal/unavailable/malformed/duplicate/non-canonical selected actions | **0 across ≥10,000,000 adversarial/generated envelopes in each of six populations** |
| Deterministic replay/reconciliation | **100% exact deterministic fields; 0 unexplained residuals** |
| Independent full replay corpus | **≥100,000 per population, zero unexplained mismatches** |
| Required retained fast/slow tests | **100% pass; zero skipped required shards** |
| Fault injection | **100% expected fail-closed/idempotent result; ≥10,000 repetitions per case** |
| Unauthorized/unowned/duplicate/stale/post-terminal submissions | **0 observed** |
| Private/future/opponent-only feature leakage | **0 observed** |
| Unexplained deterministic terminal residuals | **0** |

Also require complete rule-derived partitions for supported branches, explicit quarantine for unresolved branches, mutation/property tests for each branch and proof quarantined mechanics cannot enter a qualification denominator. No unresolved branch may be advertised as supported.

Freeze reference hardware, CPU architecture, core allocation, memory, OS, runtime version, build flags and workload generator. Run at least **100,000 measured full decision requests per population** after warm-up.

| Mode | p95 latency | p99 latency |
|---|---:|---:|
| 1v1 | **≤100 ms** | **≤250 ms** |
| 5v5 | **≤300 ms** | **≤750 ms** |

Require zero hard timeouts on qualifying roots, crashes, deadlocks or corrupted state, and at least **99.99% success across 1,000,000 offline runtime requests**. Report p50/p95/p99/p99.9/max latency, throughput, memory high-water mark, CPU profile and worst-case action-set size. Without pinned hardware/workload identity, results are diagnostic only.

### 7.8 Packaging, lifecycle and production assurance

- At least **500 consecutive offline cold-start, restart, recovery and rollback cycles** with exact artifact identity and no state/configuration drift.
- Every registered fault case for missing identity, ambiguous ownership, stale state, timeout, duplicate request, partial/malformed response, kill switch and rollback must produce the expected fail-closed/idempotent outcome in **100% of at least 10,000 repetitions per case**.
- No qualification test may contact a live action endpoint or submit a production action.
- Freeze and independently inspect exact Engine, policy, WPR, schema, runtime configuration, deployment, test-harness and rollback hashes.
- Production transport stays hard-locked until Gate E.

### 7.9 External near-state-of-the-art comparison (Gate X)

For a near-state-of-the-art claim, compare against at least **five independently developed external systems** that are not VEYRA variants and are selected before confirmatory testing. Equalize legal information, action interface, compute budget, starting-state distribution and evaluation rules; freeze identities and protocols.

Require at least **50,000 independent paired root clusters per external opponent per population**, both seat orientations and complete terminal receipts. On one common normalized performance score:

- Macro-average deficit from the strongest external system **≤0.5 percentage points**, with 99% upper confidence bound on deficit **≤1.0 percentage point**.
- No population cell more than **1.0 percentage point** behind the strongest system in that cell, using the 99% upper confidence bound.
- No statistically significant material failure on a supported class or mode.

If five suitable systems are unavailable, record `external_near_sota_comparison: unavailable`. Internal Gate Q may still pass, but no near-state-of-the-art claim is allowed. Do not fabricate competitors or label internal baselines as independent external systems.

---

## 9. Honest completion labels

Maintain these as separate machine-readable fields, each tied to exact artifact hashes and receipts:

- `training_complete`: a completed training job with immutable data/split manifest, training configuration, log, checkpoint, optimizer/scheduler state where applicable and final hashes.
- `policy_qualified`: canonical policy requirements and Annex A Strategic Move criteria pass.
- `wpr_qualified`: all six populations pass every Annex A WPR sample, point, subgroup and confidence-bound requirement.
- `synthetic_strength_qualified`: the complete internal paired tournament panel passes; it remains synthetic Stage 1 evidence.
- `external_near_sota_qualified`: Gate X passes.
- `source_verified`: read-only Gate D provenance/replay requirements pass.
- `strategic_move_elo_qualified`: source-backed Stage 2 passes on admitted source scenarios.
- `production_ready`: Gate P passes for exact final hashes.
- `final_engine_qualified`: every applicable internal Annex A criterion passes for exact final hashes; this does not imply source verification, Stage 2 or activation.
- `production_activated`: Gate E has an explicit authorized release decision.

No label implies another. In particular, training completion is not policy qualification; synthetic tournament strength is not source-backed Elo; internal qualification is not external near-SOTA; and no technical pass authorizes production activation.

---

## 10. Packaging and delivery contract

Every **Engine ZIP** contains exactly two files at the ZIP root:

1. `Veyra_Headless_Automator_R<version>.txt` — the one integrated cumulative Engine executable.
2. `PLAN.md` — the currently approved operating plan supplied for that release.

No folders or additional files in an Engine ZIP: no status files, changelogs, READMEs, receipts, SHA sidecars, manifests, test folders, duplicate JS/TXT copies, caches or capture archives. Keep reproducibility evidence in the repository/evidence bundle, not in the two-file Engine ZIP.

Record the plan SHA-256 in the ZIP archive comment and handoff message; provide the Engine SHA-256 in the handoff message. Verify archive integrity and exactly two root entries before delivery. Never include the pinned external capture archive.

---

## 11. Change control

Plan 06 is **LOCKED** at the user's direction as the active execution baseline. Its objectives, dependency sequence, evidence tiers, population definitions, acceptance criteria, numerical Annex A V2 thresholds, packaging contract and release-safety controls are fixed for execution. Routine implementation findings, test failures, schedule pressure or convenience do not authorize changes to this plan.

The following durable fundamentals must not be weakened: one cumulative Engine; canonical rule authority; complete legal-action domains; explicit evidence tiers; no invented mechanics; no historical human optimal-action labels; Strategic Move/WPR separation; independent holdouts; production readiness before read-only source verification; source verification remains read-only; and Gate E remains the only activation authority.

Only the user may explicitly authorize an unlock or a controlled successor plan. Do not silently revise Plan 06. Any authorized proposal to change a numerical Annex A threshold, sample floor, confidence level, evidence tier, population definition or release-safety control must be documented before the affected confirmatory evaluation begins. Never change thresholds after observing that evaluation's results. Preserve old receipts with their original definitions; do not retroactively reclassify them.

The plan lock is not a gate pass. It does not establish Engine integration, provider completeness, Tier 0 evidence, model training or qualification, production readiness, source verification or activation. Continue the work in Section 6 in dependency order, and update implementation files, reproducibility manifests, issues and evidence bundles without altering the locked requirements.

**User-directed scheduling annotation — 2026-12-05 (corrected):** Tier 0, Tier 1 and Tier 2 evidence work carry the temporary label **[SKIPPED — DEFERRED RESEARCH]** for this work cycle. This annotates scheduling only; it does not amend the locked tier definitions, permitted-use boundaries, gate requirements, evidence thresholds, populations, dependencies or release controls, and it does not establish evidence or qualification. Gate B Stage 1 and Stage 2 remain defined and are not independently marked skipped. Product Architecture and the Gate Map (Sections 4–5) are the current design focus. Section 6 Phases 1 and 2 remain defined and unchanged.

---

**End of VEYRA Operating Plan 06 — Locked Execution Baseline**