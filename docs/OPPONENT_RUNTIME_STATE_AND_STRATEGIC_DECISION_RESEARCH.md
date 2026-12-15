# Opponent runtime-state worlds and strategic decision research contract

**Status:** active, open-ended product work. This work begins in parallel with the current mechanics slices; it does not wait for the skill catalog or #489 receipt to become exhaustive. It is an implementation directive, not a claim that the current opponent model or WPR already supports every capability below.

## Product intent

VEYRA must reason about the game that will actually respond to its move, not just a frozen public roster or one fixed opponent policy. When opponent build/runtime details are hidden or ambiguous, build multiple plausible, evidence-linked opponent runtime-state completions and simulate their future turns. Use those worlds to improve opponent forecasting, win-probability reasoning, and strategic move selection.

Do not prematurely restrict discovery to the current skill list, currently typed log fields, or mechanics already implemented. New fields, formulas, actor state, interactions, equipment/pet progression, opponent behaviors and useful feature families are valid discoveries. Expand the source map and maintained implementation as evidence is found.

## Opponent runtime-state hypotheses

For each opposing actor, discover and model whichever dimensions have evidence or are useful bounded hypotheses, including but not limited to:

- Current character/class/advanced class, character level, base/effective stats and progression.
- Equipment and gear pieces, levels, upgrades, affixes, set/passive effects, equipment-derived attack/defense/penetration/mitigation and triggered modifiers.
- Pet identity/type, pet level, traits, stats, passives and pet-dependent proc/rate inputs.
- Current skill inventory, skill levels/ranks, passive choices, rotation/action preferences, costs, resource/ultimate thresholds, charges and cooldowns.
- Current and hidden status/effect state: shields/layers/owners, buffs/debuffs, marks, poison/bleed/burn/frostfire, duration/stack/clock ownership, summon/party/protector links and refresh/cleanse history.
- Runtime combat operands and formulas: attacker/target roles, recipient-specific max HP, defense, outgoing/incoming modifiers, critical/proc chances, damage/healing/shield amounts, resource transitions and turn timing.
- Formation, team/party composition, target priorities, current resource/health state, and opponent policy/behavior context.

This list is intentionally illustrative, not an exhaustive schema or whitelist. Discover other state dimensions and effects when the evidence/source warrants them. Model actor-specific values; two opponents in the same match may have different equipment/pet levels and therefore different formulas or rates.

For each value, inspect actual source fields first. A direct same-response runtime/log value takes precedence when correctly typed and bound. A same-exchange formula output remains exchange-scoped. If an operand is not directly exposed, derive it from the matching actor's same-match runtime/profile/loadout and a supported formula, or represent alternative values as explicit latent hypotheses. Never call a latent opponent state an observed fact.

## Opponent response-policy worlds

Use and extend the maintained opponent-policy modules rather than assuming one fixed response:

- Game-managed/timeout AI behavior and rotation hypotheses (including the maintained R376 behavior policy).
- Existing Engine-controlled and Engine-plus-game-managed hybrid policies (including R377).
- Evidence-informed human-behavior models, without treating historical human actions as optimal labels.
- Multiple plausible strategic archetypes (for example aggressive, defensive, resource-saving, support/peel-focused, target-switching, or status-combo behavior) where supported by evidence.
- Learned response policies, uncertainty/mixtures and adversarial or stress-test opponents where useful.

Treat policies as versioned contestants with exact config identities. Preserve mutable policy state using snapshot/restore so branches do not contaminate each other. Use paired/common random numbers for stochastic comparisons where appropriate. No scenario-count frequency may be interpreted as a probability.

## Multi-turn simulation and strategic action evaluation

Build cloned response rollouts that can simulate the controlled actor's candidate action, opponent reaction, relevant teammate/party turns, follow-up effects and subsequent decisions over a declared horizon. Use the maintained Engine and existing counterfactual/strategy infrastructure.

- The controlled actor's candidate set must be independently established from its actual current-viewer inventory and supported legality/target/cost rules. Keep this exact candidate set identical across every hidden-state and opponent-policy world.
- Within a simulation only, derive the opponent's available actions from that scenario's hypothesized opponent profile/state and supported rules, and let the simulated opponent policy choose among them. This never creates a live candidate for VEYRA, never changes whose account may act, and never submits an action for an opponent or teammate.
- Compare every controlled-actor candidate across the same opponent-state/policy ensemble, not just against one fixed continuation policy. Include the effect of plausible opponent replies and multi-turn interactions.
- Report per-world outcomes, candidate rankings, best-action changes, tactical threats/counters, score ranges, worst-case and regret diagnostics. A useful conditional range is still valuable when scenario weights are unknown.
- Do not truncate a Cartesian-product prefix and present it as representative or robust. Use resumable partitions, coverage-aware/fair sampling or adaptive budgets; report generated, omitted, rejected and unmodeled dimensions. Compute limits are legitimate execution budgets, not limits on which game facts may be discovered.

## Keep Strategic Move and WPR separate, then integrate them

WPR is the forecast of match outcome from a declared decision point and information set. Strategic Move is the policy that selects an action by considering its consequences and continuation. They are different model targets and must be evaluated independently; the integrated path is then measured separately.

**WPR work should investigate:**
- Decision-time state features from observed public state and authorized current-viewer state.
- Calibrated opponent-runtime-state beliefs/ensembles and opponent-response-policy uncertainty as separately identified model inputs where supported.
- Multi-turn state/action sequences, not only a static roster aggregate.
- Outcome definition, draws, horizon, information set, natural prevalence, calibration and abstention.
- Whether scenario-conditioned WPRs can be marginalized using a separately calibrated likelihood model. Without calibrated weights, report conditional probabilities only for a calibrated model scope or report outcome ranges/uncertainty rather than inventing mixture weights.

**Strategic Move work should investigate:**
- Action utility across state/policy worlds, multi-turn search, opponent best replies and counterfactual continuations.
- Expected utility only when scenario probabilities are calibrated; otherwise robust/minimax or explicitly conditional scoring with ranges and abstention.
- Normalized regret, tactical failure risk, survival/resource preservation, objective/tempo effects and long-horizon consequences alongside damage/healing totals.
- Ablations showing whether richer opponent state/policy reasoning adds value over current baselines.

Use the current strategic decision benchmark, policy baselines, move-Elo and WPR contracts where appropriate. Extend their scenario dimensions to include state and opponent-policy variation. Keep official Strategic Move Elo admission limited to its existing verified-source requirements; create a clearly separate exploratory/hypothesis benchmark for unverified latent worlds rather than mixing them into a rated/qualified cohort. Historical opponent actions can describe behavior, not optimality.

## Target end-state: one integrated, uncertainty-aware decision model

The finished capability is not two disconnected deliverables where WPR emits a probability and Strategic Move separately applies an unrelated hand-written score. It is one integrated decision system with distinct, independently validated predictive and action-selection components sharing a consistent decision-time state, evidence lineage, world model and uncertainty representation.

The target architecture is a **hybrid model-based decision system**. The architecture below defines required responsibilities and information flow, not a mandate to use one neural network, search algorithm, framework or model family.

### 1. Decision-time state and belief representation

Build one canonical, actor-aware decision snapshot from the exact current observation and permitted history. It contains:
- The controlled actor's verified current state, available resources, current inventory/loadout and legally available actions, all bound to the current match, side, turn, response cursor and loadout/profile revision.
- Publicly observable teammate/opponent state and relevant team/match context.
- Ordered decision-time event/state history sufficient to represent changes, sequences, cooldowns, effects, resources, targets and interaction context—not just a static roster summary.
- For legitimately hidden opponent state, a structured **belief over alternative actor-specific states**, including equipment/level/affix, pet, skill/passive, resource/effect and other response-relevant dimensions as evidence permits. Preserve per-field knownness, ranges/distributions, source/assumption provenance and uncertainty. A latent opponent build is never written back as observed inventory.
- Distinct observed, reconstructed, inferred, latent-hypothesis and simulator-assumption channels, plus a strict decision-time cutoff. No post-decision or future information enters the input for that same decision.

The representation must be rich enough for actor-specific and cross-actor interaction effects while preserving the existing public/private boundaries. Where a new private or opponent-belief input is justified, add an independently versioned provider/schema; do not mutate the frozen public R557 contracts.

### 2. Hybrid game/world model

Use the maintained Engine as the authoritative executable mechanics path wherever mechanics are supported and corroborated. Extend it with same-actor runtime reconstruction, coherent hypothesis alternatives for genuinely unresolved inputs, and learned transition or residual models where the evidence demonstrates that deterministic rules alone are insufficient.

The world model must describe consequences over time: action costs, damage/healing/shields, resources, status ownership/timing/expiry, targets, passive/proc interactions, turn scheduling, and later actions/replies. It must carry the provenance/evidence class of every material input and transition. Do not replace known mechanics with a black-box guess; do not pretend an unverified transition is deterministic truth.

### 3. Opponent response and state uncertainty

Maintain multiple versioned, stateful opponent-response policies and plausible opponent-state worlds. Simulate policy responses and multi-turn continuations from the same starting snapshot. Keep the controlled actor's independently verified own-action set fixed across all worlds. Snapshot/restore stateful policies, isolate branches, and record simulator/policy/randomization identities.

Represent uncertainty at the right levels: hidden-state belief, response-policy variation, stochastic game behavior, unresolved mechanics and learned-model uncertainty. Calibrated scenario probabilities may be used for probabilistic aggregation; uncalibrated worlds must remain conditional scenarios and feed robust/range/regret analysis instead of fabricated mixture weights.

### 4. WPR predictive model

The WPR component estimates the declared outcome distribution—win/loss and draw or other supported outcomes—from a precise decision point and information set, at a declared prediction horizon. It uses the shared decision-time representation and relevant sequence/context features. Where supported, it must be capable of producing scenario-conditioned predictions across opponent-state and policy worlds, with uncertainty and provenance.

Define and keep separate:
- **State WPR:** the outcome forecast at the current decision point before choosing among the available actions.
- **Action-/continuation-conditioned WPR, if used:** the outcome forecast after a specified candidate action and a declared continuation/world. Its conditioning and target must be explicit; it must not be confused with the state-WPR estimand.

Train, calibrate and validate these targets according to their own data requirements. Calibrated likelihoods are required before marginalizing latent worlds into one unconditional probability. Otherwise expose conditional forecasts/ranges. WPR remains a predictive model, not an action labeler: historical choices and wins do not by themselves identify the optimal action.

### 5. Strategic Move planner and integrated value

Strategic Move must evaluate every verified own candidate over the common opponent-state/policy ensemble and relevant multi-turn continuations. Use the hybrid world model to generate consequences and the calibrated WPR/value estimate as an outcome-aware terminal or continuation signal. The final decision path must therefore actually consume modelled state, opponent responses, rollouts and WPR—not merely display them beside a separate fixed heuristic.

Estimate candidate value from the declared product objective (normally probability/likelihood of winning, with explicit treatment of draws), plus any justified tactical/tempo/resource/survival terms. Those terms must be defined and shown to improve outcome quality rather than allowed to become arbitrary reward proxies that optimize damage while harming match results. Report per-world value/outcome, calibrated aggregate where justified, robust ranking, regret, tactical failure risk, uncertainty and the reasons a candidate wins or loses.

Select among appropriate planning methods—such as bounded lookahead, beam search, Monte Carlo/tree search, dynamic programming, learned action-value models or combinations—through empirical comparisons. Do not lock the product to any one of these by documentation. The final method should allocate compute adaptively to close decisions, high-impact uncertainties and branches likely to change the selected move, while respecting the measured decision-time budget. Abstain or present a conditional/ranged recommendation when no action is robustly preferred.

### 6. Integrated runtime, feedback and exact identity

The live path is: fresh authorized observation → decision-time state/belief snapshot → fixed verified own candidate set → shared world/policy ensemble → candidate rollouts and WPR/value evaluation → uncertainty-aware Strategic Move ranking → independent own-account/own-turn/permission checks → action submission and reconciliation. Opponent actions remain simulation-only.

Training and inference must use matching versioned state, sequence, belief, simulator, WPR, planner and configuration identities as applicable. Store enough sanitized provenance to reproduce why a decision was made. Update beliefs/features from newly received observations only for subsequent decisions. Actual outcomes can support learning under their correct provenance; simulated latent-world outcomes remain separately tagged and cannot silently become observed labels or qualification evidence.

The integrated model is accepted only when the **combined deployed path** improves decision/match outcomes against strong reproducible baselines on leak-safe, untouched supported scenarios, while the state-WPR and Strategic Move components also meet their own independent quality requirements and the complete path meets its declared latency/resource envelope.

### What "best" means—and what remains open to the workers

There is no universally best model class independent of VEYRA's evidence, action space, data volume, game dynamics, latency budget and uncertainty. The team must discover and benchmark the best-performing practical architecture for this problem rather than choose a fashionable model or stop at the easiest one.

Workers must compare credible alternatives for (a) state/sequence/belief representation, (b) predictive WPR/value estimation, (c) opponent and transition modelling, and (d) search/planning. Use leak-safe temporal/grouped splits, strong simple and current-system baselines, ablations, calibration and subgroup/stress tests. Measure prediction, ranking/regret, actual integrated outcomes, robustness to plausible hidden worlds, latency, throughput and resource use. Prefer the architecture on the resulting quality/reliability/coverage/compute Pareto frontier, and document why it is the best supported choice. Where evidence is insufficient to distinguish alternatives, say so and keep the result provisional instead of asserting "optimal" or "state of the art".

## Model fidelity, scale and optimization are required product work

WPR, Strategic Move and the integrated decision path must be substantive, sufficiently expressive models of the game and the opponent-response process. This is a product requirement, not an optional research idea, polish task or future optimization. The work is not complete merely because a basic predictor, a small search wrapper, a benchmark, or a document exists.

**Modelling depth**
- WPR must learn from a meaningful decision-time representation of the supported game state and its evolution. Investigate and validate the useful feature families established above: actor-specific runtime values where authorized, opponent-state beliefs/uncertainty, response-policy identity, event/turn sequences, interactions, resources, effects, equipment/pet/build-derived values and match context. A static roster aggregate or frequency-only/constant predictor may be a baseline, but cannot be the delivered WPR model.
- Strategic Move must model action consequences across the same controlled-actor candidate set, multiple plausible opponent-state and response-policy worlds, and meaningful multi-turn continuations. A fixed single-policy, one-step heuristic or small hard-coded action ranking may be a baseline, but cannot stand in for the delivered decision capability.
- Compare meaningful model/search families with strong named baselines. Use suitable nonlinear, interaction-aware and temporal/sequence-capable approaches where the available evidence and sample size support them. Do not mandate complexity for its own sake: select the approach empirically, explain why it is adequate for the target, and show ablations that establish which state, sequence, belief and policy inputs contribute. A basic baseline is a comparator, not a completion criterion.
- Preserve separate measured outcomes for WPR prediction, Strategic Move action quality and integrated match/decision quality. WPR needs calibrated predictive quality and uncertainty; Strategic Move needs ranking/regret/tactical and continuation quality; integrated claims must come from the actual combined path.

**Scale and optimization**
- Define and test a representative operating envelope for the intended product, including controlled-actor candidate count, opponent-state worlds, response-policy families, rollout horizon/turn depth, stochastic repetitions/seeds, supported match modes and expected request/decision cadence. Include both typical and stress workloads; do not select a tiny fixture and call it scale.
- Report workload size and completed/queued/omitted coverage, decision/rollout latency (p50/p95/p99), throughput, CPU/memory or other relevant resource use, and the exact model/provider/simulator/policy/config identities and execution environment. Record the trade-off between quality, coverage, latency and compute.
- Optimize the real inference and multi-world search path for that envelope. Evaluate appropriate batching/vectorization, parallel work, memoization/caching, incremental updates, pruning/dominance and budget allocation where useful. Cache keys and invalidation must include the full actor, match/state/loadout revision, feature/schema, model, policy and simulator identities required for correctness.
- Prove optimizations preserve semantics and output quality with equivalence/regression tests and benchmark comparisons. No silent truncation, arbitrary prefix selection, stale actor-state cache reuse or skipped world/policy cell may be hidden by an aggregate score.
- Freeze operational budgets and qualification thresholds before untouched confirmation. A smoke test, a small synthetic run, an unprofiled implementation or a statement that optimization can happen later does not demonstrate scalable capability. Report an honest limitation when a target envelope is not yet met, and keep the corresponding workstream open.

A non-trivial model is not automatically a good model, and a fast model is not automatically accurate. Acceptance requires demonstrated predictive/decision value and measured execution at the declared scale, with complexity and optimization justified by evidence. Keep all existing data, privacy, source-provenance and Stage D partition gates intact while developing the model path.

## Feature and evidence classes

Preserve the distinctions across every adapter, simulator, feature provider, training row, model, inference path and report:

1. **Observed runtime state:** direct, typed, same-response source field with exact actor/side/match/cursor/event binding.
2. **Observed event formula/output:** exact event/exchange scope; never silently promoted to persistent actor state.
3. **Reconstructed actor state/value:** derived from that actor's current same-match profile/loadout and a named formula, with all operand provenance.
4. **Latent opponent-state hypothesis:** one possible hidden state completion with source refs, assumptions, range/options and explicit hypothesis-only status.
5. **Opponent policy hypothesis:** one versioned response policy and state snapshot.
6. **Simulator assumption:** a declared Engine/policy simplification or unobserved transition, separately tagged from evidence.

A latent hypothesis may be used as a simulation input and as a model belief only when the feature schema explicitly represents it as an inferred/belief feature with appropriate uncertainty and provenance. Do not store it as actual opponent inventory or label it observed. Keep the existing public-only R557 WPR and public strategic-value schemas stable; add a separately versioned opponent-belief/sequence feature provider where useful and wire it consistently through training and inference. An opponent-belief feature may summarize a distribution or interval over plausible states without asserting that any one hidden loadout is true.

Respect the current source/privacy boundary: do not try to read another player's private inventory through unauthorized endpoints or credentials. When actual opponent equipment/pet/level is not visible, model a set/distribution of possibilities from legitimate observations and supported evidence. Simulation is unrestricted by the fact that the real hidden state is not directly readable; the live claim about that state remains uncertain.

## Discovery and implementation expectations

The work is not complete at a new document, static state schema, one opponent archetype or one skill list. Search across every useful available source family: current runtime/page observations, same-response logs, formulas, skill/equipment/pet metadata, historical corpus and crosswalks, Engine helpers/transitions, existing opponent policies, policy evaluation, WPR features, strategic policy/feature modules, UI diagnostics and test fixtures. Discover further sources and useful fields instead of assuming the current path inventory is exhaustive.

Generalize the existing hypothesis machinery with a typed, extensible model of game-state domains. Allow new source-supported and hypothesis-only runtime dimensions to be added without duplicating the candidate provider or accepting arbitrary unsafe mutations. Preserve actor/side/roster identity, permission/authorization fields, request/transport controls and credentials as non-hypothesis authority boundaries. Do not overwrite a source-present value; alternatives fill only genuinely missing/ambiguous state or live in a separately identified scenario variant. Support multi-field atomic changes when a mechanic requires them (for example a coherent gear bundle, shield ledger or paired stack/duration state).

Continue research and implementation now, while the four mechanics briefs consolidated under #815 proceed in parallel. After a coherent mechanics increment is merged, its owner continues into the next most valuable model, opponent-state, WPR, strategic-move or browser integration gap rather than waiting for a new assignment or closing the broader lane. Contributors may claim distinct non-overlapping areas and deliver capability-level PRs; avoid artificial one-file tickets and duplicate status-only dispatches.

## Evaluation and acceptance

- Two opponents with different plausible equipment/pet/level/build states produce distinct, correctly scoped simulations.
- The same simulated opponent changes behavior/outcomes when its modeled equipment, pet, skill, resource, status or profile revision changes.
- Multiple opponent policy families are evaluated with state snapshot/restore and identical controlled-actor candidates.
- The same own action ranking is compared across all declared opponent worlds; no world changes the actual legal own candidate set.
- Multi-turn interactions and policy responses are tested with common starting states and controlled randomization.
- Scenario expansion reports coverage; truncation, omitted dimensions and failed worlds remain visible and cannot be described as exhaustive robustness.
- Unweighted worlds do not imply probabilities. Weighted WPR/expected-utility claims require calibrated likelihood/response models and uncertainty.
- Decision-time features do not use post-action formula outputs. Training/inference use the same explicit versioned provider/schema identity and model hashes.
- Synthetic/hypothesis results remain separate from corroborated mechanic coverage, official Strategic Move Elo admissions and untouched qualification scores.
- Deliver maintained Engine, opponent policy, feature provider, WPR/strategic consumers, registered interaction tests, generated provenance and exact-head validation. A documentation-only or offline-only finish is not sufficient.

This work does not waive #489's accepted legal-candidate receipt, #488's owner-frozen Gate 0, Stage D partition boundaries, or the live authorization/own-turn/request/kill-switch/release requirements. It does make opponent-state simulation and broader WPR/Strategic Move research first-class work that can continue without waiting for any unrelated gate.
