# VEYRA — LOCKED OPERATING PLAN 07 (V7)

**Plan ID:** `VEYRA-OPERATING-PLAN-07`  
**Lock state:** **LOCKED EXECUTION BASELINE**  
**Decision authority:** the repository owner sets product direction; the team independently executes within that direction.

This is the single finish-oriented product, evidence and acceptance contract for VEYRA. It is not the worker onboarding document: start in AGENTS.md and the live dispatch body in issue #492. Read only the sections relevant to the task; do not preload this entire file for routine work. The plan is not a menu of optional work packages. Its deliverables are the route to the approved product. Issues and PRs organize implementation; they do not create new priorities, permission gates or alternative roadmaps.

## 1. The finish line

Deliver and maintain an installable browser userscript that makes strong, evidence-based decisions for the owner's authenticated game account. After the user explicitly starts a match/run, VEYRA must autonomously decide and submit actions **only for that account, only on that account's fresh authorized turn**.

The finished product must:

1. Work on the actual supported game pages as a browser userscript, backed by the maintained modular Engine.
2. Support solo and team/party play and the currently supported classes and relevant action families. Coverage expands from evidence; it is not restricted to an arbitrary starter whitelist.
3. Read current state, identify the controlled actor and turn, construct available legal candidates, evaluate consequences and choose an action autonomously.
4. Submit only the bound account's action on its own turn, reconcile the server response and resulting state, and recover safely from rejection, timeout or stale state.
5. Include win-probability prediction (WPR) as a core capability, separately measured for calibration and usefulness.
6. Improve decision and match outcomes against strong reproducible baselines, with reliability and safety treated as hard requirements rather than trade-offs.
7. Be reproducibly built, versioned, installable, observable, disableable and recoverable.

**Product authorization boundary:** VEYRA never acts for a teammate or opponent. It does not start matchmaking unattended. Team-wide controls require both verified team-leader identity and the server permission. Autonomous own-turn action selection/submission is the target behavior; production activation and any controlled live test remain disabled until the exact release candidate meets the release criteria in §10 and the owner authorizes that release.

## 2. Non-negotiable product and evidence rules

These rules apply to every agent, branch, issue, PR, workflow and report.

- **One actor:** bind the authenticated owner account at explicit run start. Before every action, verify fresh match identity, same account as turn owner, same viewer side, alive/eligible actor and action legality from the same fresh state.
- **No proxy actions:** never submit a character action for another player. Team leadership does not grant permission to act as another player.
- **Team controls:** require both `viewer.is_party_leader === true` and the relevant server permission flag (for example `viewer.can_toggle_auto === true`). A visible button or permission flag alone is insufficient.
- **No unattended matchmaking:** the user starts the match/run. VEYRA may act autonomously after that start.
- **Live action eligibility:** stale/mismatched/malformed/ambiguous state, unknown legality, actor mismatch or missing permission means do not submit that action. This rule governs live writes only; it does not restrict research, inferred-mechanics work, hypothesis scenarios, simulation, forecasting, strategy or unrelated implementation. Do not silently turn missing/null/empty/false into zero or true.
- **Reconcile before retry:** after an ambiguous action response, fetch fresh state and determine whether the action committed before considering another submission. Never blind-retry a potentially committed action.
- **Evidence stays classified:** current controlled-actor state, server outcomes, spectator observations, historical records, Engine reconstructions and synthetic assumptions are different evidence classes. Do not promote one into another.
- **Historical data is evidence, not law:** frequency is not legality or probability. Historical human choices and winners are not optimal-action labels. Spectator records do not reveal private participant inventory.
- **Unknown is a valid result:** preserve unknown timestamp units/timezones, cursor meanings, effect ownership/expiry, target rules and other unproven semantics. Label observed, corroborated, inferred, synthetic and unresolved claims separately.
- **Data handling:** keep credentials and session material out of source, logs and artifacts. Use minimized evidence for shared outputs; internal aggregate analysis may continue within the approved source scope. Public dataset release is a separate review decision from internal research.


**Hypotheses are a first-class live and offline decision capability; they are not an offline-only quarantine.** Preserve missing/unknown in the observed baseline, then derive labelled alternatives from historical data, current-viewer state, same-response live `new_logs`, actor/target/skill/turn context, before/after observations, related fields, Engine mechanics and contradictory examples. Bind each alternative to its exact source and event cursor, record assumptions/confidence and what would confirm/refute it, then simulate each in a cloned world. During a live decision, apply each world to the **same current state and same independently established legal candidate set**, compare every candidate across worlds, and expose conditional/robust rankings plus score/outcome ranges. Hypotheses may influence live forecasting, recommendations and strategic selection among verified candidates. They may not invent, remove or authorize candidates: if a hypothesis changes legality, cost eligibility, actor/target identity, permission or transport semantics, withhold that candidate pending corresponding evidence. An incomplete hypothesis set can still inform a clearly conditional live recommendation; disclose unmodeled alternatives and never infer probabilities from scenario counts. Offline analysis uses the same scenario machinery without live-action authority.

Use separate dispositions: **observed**, **corroborated**, **inferred hypothesis**, **simulator assumption**, and **unresolved**. An unresolved field remains unknown in the evidence record but can inform live forecasts/rankings among verified candidates. A log-derived fact becomes an observation only when response, match, cursor, actor, target, skill and before/after context are bound; formula snapshots remain exchange-scoped until current-state ownership/chronology is established. Actual terminal outcomes may label outcome-value rows when decision-time features and outcome provenance are complete; human actions/winners are never optimal-action labels. Keep inferred mechanics, hypothesis-conditioned rows and actual outcomes separately tagged; hypotheses may inform live decisions and hypothesis-model development but do not count as corroborated mechanic coverage or qualification. Scenario weights require a calibrated likelihood model, not raw frequencies.

The strict fail-closed boundary remains mandatory for live writes: authenticated account identity, own fresh turn, same-response match/actor/target binding, server permission, candidate legality, request identity/idempotency, ambiguous-outcome reconciliation, kill switch, rollback and release gates. Hypothesis-generated **mechanics values may score/forecast an already verified candidate**; hypothesized candidates, costs/readiness, target rules, identity, permissions or server behavior may not authorize or enter transport. If the candidate set cannot be established independently, withhold the affected action and show conditional analysis separately. Production submission stays disabled until §10 and owner activation.

## 3. How the work gets done

The stages below describe the capabilities VEYRA must deliver, not a serial approval chain. Work proceeds in parallel wherever evidence, code and people are ready. A real dependency blocks only the exact behavior that needs it.

### Current work and coordination

Live ownership and the next actionable deliverables are maintained only in issue #492. Open the canonical issue or PR named for the task; do not use historical starting threads in this plan as a current assignment list. Every contributor may research, implement, test, review or take over work across areas. Keep one accountable owner and one canonical issue/PR per coherent deliverable.

### Integration and shared engineering

The Tech Lead coordinates interfaces, priorities and integration, and may also implement directly. The lead is not a task-start or approval gate. Any contributor may take on independent work or remove a concrete bottleneck.

Use current verified evidence to improve existing contracts, modules, tests and integration immediately. Do not wait for every data report or source family before fixing behavior that is already understood. Do not promote an unknown mechanic or pretend a modeled interface is live-client evidence.

### Parallelism and capacity

Parallel work means **no artificial waiting**, not a fixed number of simultaneous assignments. Use #492 to find the next useful work and to make ownership visible. Nobody needs the Tech Lead's permission to make routine progress within this Plan.

**Product priority and contribution size are different things.** The A–F sections and §10 define major product outcomes; they do not prescribe the size of an individual worker's task. Any contributor may take an unowned major capability, cross subsystem boundaries and drive it to an integrated result. A contributor may also take a small bug fix, test, cleanup, documentation correction or unblocker when that is the best available contribution. There is no minimum task size and no requirement to label every PR high impact. Do not confine workers to narrow tickets, but do not turn every small fix into a large project either. Keep major product gaps visible while choosing concrete slices that fit evidence, dependencies and capacity.

### Stage A — Establish the real client and data evidence

**A1. Current-client source evidence**

- Use the owner-approved, sanitized current-client receipt and its evidence crosswalk as the baseline for claims about page/script signals and the bounded state shape. Cite exact artifact identities in the relevant task/evidence record rather than duplicating run chronology here.
- Treat the evidence according to its actual scope. A page/state GET receipt does not establish action-write payloads, CSRF handling, server acceptance/rejection, post-action transitions, team-leader permission semantics or unobserved skill metadata. Keep those facts distinct and unknown; use contextual hypothesis scenarios for useful modeling while holding only the live behavior that depends on an unverified requirement.
- Any future source collection stays within the approved scope. Do not use credentialed live capture, proxies, guessed routes/headers or expanded requests without an explicit owner-directed Plan amendment.
- Persist only minimized evidence. Do not store credentials, cookies, authorization/CSRF/session values, raw response bodies, HAR files, screenshots or account/match identifiers in shared artifacts.
- Current-client source evidence informs the product; it is not a prerequisite for independent mechanics, simulation, WPR, tests or integration work already supported by existing evidence.

**A2. Historical corpus research**

- Reuse the existing pinned source archive, converted corpus, manifests and successful analysis receipts. Record exact input identities in analysis outputs; do not reconvert or rescan unchanged inputs solely to create a new run.
- Internal aggregate-only analysis may proceed within the approved source scope. Public release of raw datasets is a separate decision and requires its own review; do not place raw rows, identifiers, private values or credentials in source-controlled or published artifacts.
- Produce reproducible field/type/presence profiles, chronology and actor/turn observations, cross-family joins, viewer perspective, mechanic-bearing paths/signatures and result/outcome coverage. Preserve absent, null, empty, zero, false and malformed as different states; report denominators and distinguish direct observation from inference.
- A data-analysis deliverable must include an actual pinned-artifact result on its exact code head (full analysis or a deterministic bounded real-data partition). Synthetic fixtures and compile tests validate code, not the real corpus.
- Partition only where it improves restartability or throughput without breaking joins and denominators. Preserve successful partitions, combine only matching source/schema identities, and retry only affected work.

**A3. Evidence integration**
- Reconcile current-client evidence, historical observations and the existing Engine where those sources overlap; do not wait for capture to fix behavior already supported by current code, fixtures or historical evidence.
- Record each important mechanic/field as **observed**, **cross-source corroborated**, **inferred**, **synthetic-only** or **unresolved**.
- For each unresolved item, record the exact product impact and the next permitted experiment or source needed. Do not make the entire project wait on an unrelated unknown.

**Stage A outputs (not a gate):** reproducible, aggregate-only analysis of the pinned corpus and bounded, source-linked current-client page/state evidence. Stage A does not block independent work in Stages B–F. An unresolved source fact holds only the exact claim or live behavior that depends on it; it does not suspend hypothesis modeling, simulation, forecasting or unrelated implementation.

### Stage B — Make the game model implementable

Use and extend the existing canonical contract in `docs/ENGINE_AND_SOURCE_CONTRACT.md`, the existing mechanic data and maintained Engine modules. The adapter, Engine, tests and evidence reports must share one authoritative contract. Add a separate registry or parallel contract only when an inspected, concrete traceability gap cannot be represented by the existing structures; record that gap first. Do not duplicate rule definitions.

It must describe, where evidence supports it:

- Actor, viewer, side, team, turn, alive/dead and leadership semantics.
- State freshness, match identity, event cursor and sequence completeness.
- Supported class/skill/action catalogue, resources, costs and availability.
- Target identity and target restrictions.
- Damage, healing, shields, mitigation, status/effect application, stacking, ownership, duration, tick/expiry and cleanse semantics.
- Action request fields, acceptance/rejection/ambiguous responses and post-action state reconciliation.
- Mode/class/action-family support coverage and explicit unsupported/unknown cases.

Do not create a second catalogue or parallel rules provider without a demonstrated missing capability. Reconcile the existing skill book, browser-client evidence, historical corpus and modular Engine. A skill's presence in a reference catalogue is not proof that it is currently equipped, legal or available to the controlled actor.

**Exit for Stage B:** every implemented action family has explicit input fields, preconditions, cost, target rules, effect/result semantics and evidence classification, plus positive/negative/boundary tests. Unknown families remain visible as unresolved; they are not silently guessed or falsely marked complete.

### Cross-cutting deliverable — mechanics coverage and verification

This is an ongoing completeness objective, not a separate phase or a prerequisite for improving already-supported Engine behavior. Start with real, bounded slices from the available source/data and expand continuously. A partial report must not be called exhaustive, but an unfinished census must not block the first useful result or an independently supported Engine, WPR or browser increment.

**Census boundary:** account for every mechanic-bearing field family and every distinct observed mechanic/action signature in all available evidence:
- Every row/field path in the pinned historical families: matches, logs, turns, raw snapshots and misc/header records.
- Every available current-client script/API/schema capture, page-derived skill descriptor, action request/response descriptor and client-side rule reference.
- Every existing repository source-of-truth input and implementation surface, including data/skill_book.json, data/skill_riders.json, data/skill_cost_reference_2026-11-06.json, all data/nonultimate_*readiness_rules*.json files, action catalogs/resolvers, resource rules, effects, combat math, scheduler/turn rules, transition logic and existing independent-sibling/feature-boundary tests.
- Every distinct class, mode, skill/action family, effect/status, resource/cost, target kind/restriction, trigger, damage/healing/shield/mitigation outcome, stacking/ownership/timing/expiry/cleanse behavior, summon/roster/turn rule and event/result category actually represented by those sources. Expand this list from observed data rather than assuming it is exhaustive in advance.

**Required method and outputs**
1. Perform a complete path/type/presence census, preserving absent, null, empty, zero, false and malformed as different states. For each family report denominators, counts, joins, version/mode/class slices and unknown/unclassified values. Do not silently discard fields or event kinds because they are unfamiliar.
2. Enumerate all distinct mechanic-bearing values/signatures, not just common or already implemented examples. Use independent partitions by data family and/or mechanic domain. Each partition must be reproducible and publish a deterministic sanitized aggregate plus its input identity and coverage counts; one slow/failed partition must not hold back the others.
3. Reconcile historical evidence with current-client source and the existing Engine. Historical frequency, a skill-book row, a spectator event or a simulated result alone does not establish current legality, full semantics or an optimal choice. Preserve viewer perspective and privacy boundaries.
4. Keep the coverage mapping in the existing canonical contract and/or reproducible analysis output. Create a separate `data/mechanics/coverage_registry.json` only if the existing structures cannot express a demonstrated source-to-code-to-test gap; it must map to existing definitions, not duplicate them.
5. Assign each item an honest status: **supported and corroborated**, **observed but semantics incomplete**, **inferred**, **unresolved/not observable**, or **explicitly unsupported**. Record contradictory evidence and version drift. A skill reference row does not prove current actor inventory, equip status, readiness, legality or server acceptance.
6. Every mechanic marked supported must map to one maintained implementation path and positive, negative, boundary and relevant interaction/regression tests. Where semantics are incomplete, retain the evidence status as unresolved, but do not stop decision-making: add hypothesis alternatives from observed behavior/context and simulate each interpretation. The live pipeline must score the same independently established candidates across those alternatives and expose the conditional ranking; only a candidate whose legality/authorization itself depends on the unresolved mechanic is withheld.
7. Extend existing tests and build checks to catch concrete missing mappings or newly observed signatures. Add a dedicated checker only when an actual gap in the existing tests is demonstrated; it is not a prerequisite to the first useful analysis or a supported feature.
8. Obtain independent cross-review of the source-to-contract and implementation-to-test mapping. A researcher must not self-certify the completeness of their own audit.

**Completion definition:** 100% accounting of mechanic-bearing paths and distinct signatures in the enumerated available source/data corpus is the final completeness target, delivered incrementally rather than as an upfront gate. Every mechanic claimed as supported must already have evidence-to-contract-to-code-to-test traceability. Uncovered or unobserved behavior remains explicitly unknown; it does not prevent hypothesis-driven offline or live scoring. Live hypothesis-conditioned forecasts/recommendations are expected product behavior. Only a candidate/action whose legality, identity or authorization depends on that missing behavior is withheld from selection/submission.

### Stage C — Complete the decision Engine

Use the existing maintained modular Engine as the forward architecture. R508 is a historical/reference baseline, not a reason to rebuild the Engine or keep two competing implementations.

The end-to-end decision pipeline is:

1. Read one current state response and preserve source identity, timestamp, match, viewer and cursor.
2. Normalize the response without losing unknown, missing, null, empty, zero, false, stale or malformed distinctions.
3. Bind the authorized account and verify the current turn/side/alive/permission conditions.
4. Build candidates only from the controlled actor's returned inventory and currently supported rules.
5. Apply legality, cost, target, resource and safety filters before scoring.
6. Forecast immediate/downstream consequences using supported mechanics. For missing mechanic fields, generate alternatives from historical evidence and current-response event logs/context; run each world on the same current state and legal candidate set rather than stopping the decision.
7. Score/rank the same live candidates across supported and hypothesis-completed worlds; report candidate score/rank ranges, assumptions and what changes the ordering separately from observed/corroborated facts.
8. Produce a live conditional/robust ranking when at least two useful mechanic worlds can be simulated; an incomplete hypothesis inventory does not suppress the result. Hypotheses may choose among the same verified candidates but cannot create/certify candidates. If no stable best candidate exists, expose the range and abstain. Submission remains subject to independent authorization and release gates.

### Opponent runtime-state and response-policy worlds

The hypothesis/forecast path must go beyond filling a few missing named skill effects. Build multiple evidence-linked, cloned opponent runtime-state completions where opponent equipment, gear/item levels and affixes, character level/stats, pet levels/traits, skill/passive builds, cooldown/resource state, shields/effect ownership, proc modifiers or other response-relevant values are not directly visible. Discover further dimensions from actual runtime/log/history/Engine evidence; this list is not a whitelist. A directly exposed same-response value takes precedence, an event formula remains exchange-scoped, and otherwise actor-specific values must be reconstructed from the matching same-match profile/loadout or retained as explicitly latent alternatives.

Simulate plausible opponent turns and multi-turn responses using the maintained game-AI, Engine/hybrid, evidence-informed behavior and other versioned response-policy families. Snapshot/restore stateful policies and compare them on paired/common starting states and controlled randomness. A hidden opponent inventory is not a fact and must not be accessed through an unauthorized source; it is legitimate to simulate multiple possible latent builds with visible provenance and uncertainty. The controlled actor's verified legal-candidate set remains identical in every world. Opponent actions and their candidate sets exist only inside the cloned simulation; they never authorize or submit a real action for another account.

Use these response worlds to assess candidate consequences, likely counters, target switches, resource use, tactical sequences and future-turn outcomes. If scenario likelihoods are not calibrated, present conditional score/outcome ranges, robust rankings and abstention rather than inventing probabilities. Do not truncate a deterministic Cartesian-product prefix and call it representative; expose coverage/omissions and use resumable partitions or coverage-aware sampling. This simulation is a first-class strategic/WPR capability and proceeds in parallel with mechanics implementation.

This capability must be engineered for the intended multi-world workload, not only demonstrated on a tiny fixture. Benchmark candidate-count × opponent-state × policy × rollout-horizon workloads, report completed and omitted coverage plus p50/p95/p99 latency/throughput/resource use, and optimize the actual path while preserving reproducibility and semantic equivalence. Scaling and optimization are required acceptance work, not a future follow-up.
9. Submit only through the gated browser transport, with a unique request identity and expected match/turn context.
10. Reconcile explicit acceptance/rejection/ambiguous outcome with fresh state and logs; never blind-retry.

Keep adapters, state, rules/mechanics, candidate generation, simulation/forecasting, strategy/scoring, WPR, transport/safety and diagnostics separated by responsibility. Extend an existing module when it owns the behavior; do not build duplicate providers/resolvers.

**Exit for Stage C:** the browser kernel processes real-source-shaped states, builds verified candidates and passes actor/turn/target/cost/unknownness tests. On the same live frame it also ingests ordered log evidence, creates labelled alternatives for unresolved mechanics, evaluates the same candidates across worlds and surfaces conditional ranks/ranges with the assumption trace. Inferred results are never described as corroborated mechanics or server authorization.

### Stage D — Validate decision quality and WPR

WPR is essential. Evaluate three separate outcomes: action-selection quality (the decision policy, historically called Strategic Move), WPR predictive quality, and improvement from the integrated decision path. Passing one does not imply the others.

**Action selection**
- Qualification results are limited to supported modes, classes and action families. Each qualifying root must contain the complete legal candidate set available from the controlled actor's verified inventory and supported rules. Unknown or incomplete domains do not qualify as legal-candidate coverage.
- This qualification rule does not prohibit live hypothesis analysis. The live runtime should expose alternative-world rankings/ranges for its current verified candidate set and use them to inform recommendations. Keep scenario rows/metrics tagged `hypothesis_only`; never mix them into corroborated legal-candidate denominators or qualification scores. Actual same-response logs and real terminal outcomes may separately enter a provenance-qualified live-observation learning stream; they are not automatically hypothesis truth or optimal-action labels.
- On untouched decision roots, measure top-choice agreement, pairwise ranking, NDCG@k and normalized regret (mean, p95, p99 and worst case) against independently converged references. Where utility-based reference scoring is used, require two independently implemented evaluators. Report legal-candidate coverage and illegal selections separately.
- Compare the policy with named, reproducible baselines on equivalent roots. Before evaluation, enumerate the controller populations, match modes and exact policy identities in the study protocol (for example Engine vs game-managed AI, Engine plus game-AI teammates vs game-managed AI, and Engine vs Engine, with 1v1 and 5v5 where applicable). Report every preregistered population×mode cell separately before any combined result; an aggregate must not hide a failing, unsupported or under-sampled cell. The matrix is study-specific, not inherited from Plan 06. Historical human actions and winners are not optimal-action labels.
- Compare candidate policies across both opponent runtime-state alternatives and multiple fixed/versioned opponent response policies, using the same initial state, verified controlled-actor action set, simulator and paired randomization. Report the opponent-state/policy matrix and policy interactions rather than assuming one continuation policy is representative. Keep exploratory latent-world results separate from verified-source Strategic Move Elo admission and official qualification.

**WPR**
- Define the predicted outcome, prediction time, target population, supported scope and treatment of draws/non-binary outcomes.
- Keep development, model selection, calibration and untouched confirmation data separate by actor, match and shared-root ancestry. Preserve natural prevalence.
- Report raw and calibrated Brier score/skill, log loss/skill, fixed and adaptive ECE (declared bins), calibration slope/intercept, reliability diagrams and appropriate discrimination metrics (ROC-AUC and precision-recall where meaningful). Include denominators, sample counts, exclusions, uncertainty and supported mode/class slices.
- Track confidence and abstention. Do not present WPR as reliable outside its validated scope.
- Extend research beyond static public roster aggregates: evaluate separately versioned, decision-time opponent-belief/response-ensemble and sequence features where legitimate source evidence and calibrated inference support them. Keep latent-state beliefs distinct from observed opponent inventory, retain uncertainty/knownness/provenance, and integrate each feature schema identically through training and inference. Do not silently widen the frozen public-only R557 schema or leak post-action event formula outputs into decision-time inputs.

**Non-optional model depth and scale**

- WPR and Strategic Move are core modeled product capabilities. A constant/majority or frequency-only predictor, static-roster-only model, fixed single-opponent continuation, one-step heuristic, toy search or benchmark wrapper may be retained as a baseline, but none satisfies delivery.
- Compare meaningful candidate model/search families with strong reproducible baselines. Model the decision-time state, actor-specific values where authorized, temporal/event sequences, opponent-state beliefs, response-policy uncertainty and relevant interactions. Include nonlinear and temporal/sequence-capable approaches where evidence and sample size support them; select empirically and justify the chosen complexity rather than choosing a trivial model by default or adding complexity without measured value.
- Strategic Move must evaluate the same verified own candidate set over multiple relevant opponent-state/policy worlds and multi-turn continuations, then deliver the actual consumer path. WPR prediction, Strategic Move ranking/regret/tactical quality and integrated match quality remain separately measured outcomes.
- Define a representative operating envelope covering candidate counts, opponent-state worlds, policies, rollout horizon/repetitions, match modes and decision cadence. Benchmark typical and stress workloads; report coverage and omissions, p50/p95/p99 latency, throughput, compute/resource use, and quality-versus-compute trade-offs with exact model/provider/simulator/policy identities.
- Optimize the actual model inference and multi-world decision path for that envelope. Test batching/vectorization, parallelism, safe caching/memoization, incremental updates, pruning/dominance and budget allocation where useful. Prove semantic/output equivalence or quantify any deliberate approximation; cache identity and invalidation must prevent cross-actor, stale-state, loadout, schema, model or policy contamination.
- Freeze operational budgets and qualification thresholds before untouched confirmation. Small synthetic runs, smoke tests, aggregate results hiding skipped cells, unprofiled code, arbitrary world-prefix truncation or a promise to optimize later do not demonstrate scalability. A missed envelope remains an open acceptance gap.

**Required integrated model end-state**

The target is one uncertainty-aware, model-based decision system—not a WPR probability report disconnected from an unrelated action heuristic. It has the following connected responsibilities, implemented through maintained and versioned providers/consumers:

1. **Decision-time state/belief:** a canonical actor-aware snapshot of the controlled actor, public match state, ordered decision-time history and legitimate current-viewer information. Opponent-private unknowns are structured beliefs/latent alternatives with uncertainty and provenance, not fabricated observed inventory. Enforce exact actor, side, match, cursor, loadout revision and no-future-information cutoffs.
2. **Hybrid world model:** the maintained Engine executes corroborated mechanics; same-actor reconstruction fills supported operands; unresolved mechanics/state use explicit coherent alternatives; learned transition/residual models may augment the Engine where evidence justifies them. Simulate meaningful temporal interactions, not only static roster features.
3. **Opponent response ensemble:** multiple versioned/stateful policies and plausible actor-specific state worlds, with cloned multi-turn replies, snapshot/restore, branch isolation and fixed verified own candidates.
4. **WPR:** a calibrated outcome-distribution model from a declared decision point, information set and horizon. Keep state-WPR distinct from any explicitly action-/continuation-conditioned prediction. Use calibrated world likelihoods before producing a marginalized probability; otherwise preserve conditional ranges/robust uncertainty.
5. **Strategic Move:** evaluate every verified own candidate through the same world/policy ensemble and multi-turn continuations. The actual planner must consume the world model and calibrated WPR/value estimate as outcome-aware continuation/terminal evaluation, with justified tactical/tempo/resource terms. It must produce per-world outcomes, robust/aggregate ranking as justified, regret, risk and uncertainty—not simply show WPR beside a fixed heuristic.
6. **Integrated runtime:** route fresh state through the shared representation, candidate set, worlds, rollouts, WPR/value and planner, then through the separate owner/own-turn/permission/legality authorization and reconciliation path. Opponent actions remain simulation-only. Training and inference must share exact versioned feature/provider/model/simulator/policy identities and decision-time provenance.

The implementation choice is deliberately open. Compare credible state/sequence/belief representations, predictive/value model families and search/planning methods (for example learned value models with bounded lookahead, beam/tree search, rollout planning or suitable combinations). Select the best practical quality/reliability/coverage/compute trade-off demonstrated on leak-safe validation and untouched supported scenarios; explain ablations and why the selected architecture is adequate. Do not mandate a fashionable network or search method without evidence, and do not use "no universally best algorithm" as an excuse to stop at a trivial baseline. The canonical design/acceptance detail is [the integrated opponent-state, WPR and Strategic Move research contract](docs/OPPONENT_RUNTIME_STATE_AND_STRATEGIC_DECISION_RESEARCH.md).

**Integrated decision and match quality**
- Compare the actual integrated decision path with named, reproducible baselines on matched supported roots or starting states, using comparable information, rules and compute.
- Report win/draw/loss and relevant tactical outcomes with denominators, uncertainty and subgroup results. Require a practically meaningful improvement fixed before confirmation, with no material supported-scope regression or safety/reliability trade-off.
- Keep simulator results separate from observed-game results; synthetic performance is not live-match verification.

**Qualification**
- Set sample floors and every acceptance threshold across decision-policy, WPR, integrated outcomes and subgroup checks at the most demanding level pilot evidence can defensibly support. Do not relax a criterion merely to secure a pass, or let strength on one metric compensate for failure on another. Freeze scope, baselines, metrics, splits, thresholds and analysis method before untouched confirmation; do not import Plan 06's fixed thresholds or six-cell matrix by default.
- Bind results to exact Engine, policy, WPR, schema, evaluator, simulator/runtime, data and baseline identities. Report training completion, decision-policy qualification, WPR qualification and integrated-quality qualification separately. None implies another or production readiness.

**Exit for Stage D:** reproducible, leak-safe evaluations show whether action selection, WPR and integrated match/decision quality meet preregistered thresholds on untouched data, with explicit scope and limitations. Every preregistered population×mode cell has its own disposition; aggregate results cannot conceal an under-sampled, unsupported or failing cell. Missing thresholds, insufficient samples or failed metrics mean NOT_QUALIFIED—not an assumed pass. They do not stop independent work elsewhere.

### Stage E — Integrate the browser product

- Build the installable userscript for the actual target pages using the modular browser Engine.
- Complete the real client adapter and map state/request/response contracts to the canonical model.
- Wire the autonomous loop after explicit user start; do not add unattended match/queue initiation.
- Keep the owner-account pin, own-turn checks, server permission checks, fresh-state checks, request idempotency, ambiguous-outcome reconciliation and kill switch in the live path—not only in tests.
- Provide compact diagnostics that reveal state age, actor/turn decision, candidate availability, selected action, request outcome and reconciliation result without leaking credentials/private values.
- Keep browser UI responsive and isolate network/decision work so failures do not freeze the page.
- Test solo and team/party flows, all currently supported classes/action families, reconnects, timeouts, turn changes, dead actors, missing inventory, rejected actions and duplicate/ambiguous requests.

**Exit for Stage E:** one reproducible browser userscript build completes the full state-to-decision path and the safe action lifecycle on controlled fixtures and non-production validation. Unsupported conditions stop safely and are observable.

### Stage F — Release and operate

Before release, produce one exact versioned package and its source/build provenance once. Verify installation, supported pages, actor binding, turn/permission guards, action reconciliation, kill switch, error reporting, rollback and supported browser behavior. Publish concise install/update/troubleshooting instructions. Preserve the prior known-good package for rollback.

After launch, maintain a rolling evidence and defect backlog. Game updates trigger targeted recapture/revalidation of affected contracts, not automatic full-corpus reconversion or every workflow in the repository.

**Project completion means:** an installable userscript, verified current client contract, evidence-backed mechanics coverage, autonomous safe own-turn decision/submission flow, validated WPR, demonstrated decision quality against baselines, exact release package, kill switch/rollback and usable operating instructions.

## 4. Team and continuity

The operating model supports a coordinating Tech Lead and a variable number of cross-functional contributors. The Tech Lead is a useful coordination function, not a required project dependency: any available contributor may temporarily coordinate when the lead is absent, and the rest of the team continues without waiting. Contributor count, identity, availability and current ownership are live GitHub state recorded in [Issue #492](https://github.com/AEG-1/veyra-model/issues/492) and the relevant issue/PR; they are not permanent username-to-job assignments.

**The Tech Lead is a force multiplier, not a gate.** The lead keeps the objective and interfaces coherent, helps choose useful next work, challenges incomplete results, resolves overlap and integrates work. The lead can also take implementation work directly. Routine task starts, ordinary technical decisions and independent work do not wait for the Tech Lead.

**No person is a project dependency.** If the Tech Lead is unavailable, any available contributor may temporarily coordinate #492 and keep dispatch/handoffs moving; workers continue without waiting for a replacement. If a worker is unavailable, others continue independent work and may take over the needed deliverable from its last published branch, commit or artifact. When the absence is known, do not wait for acknowledgement. When availability is uncertain and a task is genuinely waiting on that person, make one clear handoff request and proceed from published state rather than waiting indefinitely. Announce the takeover, update live ownership where useful, preserve the original branch and do not rely on private or uncommitted context. Returning contributors resume from current GitHub state.

For each deliverable, keep one primary owner and one canonical branch/PR. Other contributors may review, investigate or take a distinct implementation/test slice. Before touching the same paths, agree on the division of work. A blocked deliverable does not block its independent siblings.

## 5. Work execution rules — no task avoidance

### Starting assignments are not permanent roles or the full backlog

The capability areas in §3 and the live index in #492 describe product priorities and current ownership; they are not exclusive silos, permanent job descriptions, or a complete list of possible contributions. A worker does not stop, wait for reassignment, or declare their role finished when a starting ticket closes. Any contributor may take an unowned major capability end-to-end, move across subsystem boundaries, or choose a smaller engineering task when that is the best useful slice. The Tech Lead may also take or hand off any engineering work.

### Definition of done

A deliverable is done only against its own acceptance criteria and the applicable requirements in §§1–2 and §10:

- **Code/product work:** intended behavior is implemented in the maintained path; focused positive, negative, boundary and relevant regression tests cover it; relevant exact-head checks pass; limitations are stated; and the PR is merged before the change is called shipped. A report, open PR, green preflight or issue closure alone is not completion.
- **Historical/data work:** exact existing input/artifact identity and code head are recorded; a reproducible query/script produces a real-data result with denominators/row counts; outputs are aggregate-only and privacy-safe; unknowns and limitations are stated. Synthetic tests do not complete a real-data claim.
- **Evidence claims:** cite the exact approved receipt and preserve its scope. A failed attempt is not positive evidence; do not infer unobserved fields, semantics or permission, and do not expand collection scope by assumption.
- **WPR/decision quality:** reproducible leak-safe evaluation, appropriate holdouts, named baselines, sample sizes, uncertainty and calibration/decision metrics are required for qualification; a model fit or synthetic score alone is not enough.
- **Blocked work:** block only the exact dependent claim. Record the missing fact, one sanitized reproduction, next permitted alternative and independent work continuing. Do not mark the whole lane blocked or finished.

Independent review is required only where the Plan, risk or protected integration explicitly requires it. Record the reviewed head/artifact. Do not turn routine edits into another approval ceremony. The project itself is complete only when every applicable §10 item is satisfied.

### What happens after a deliverable is done

After each accepted deliverable—or when one subtask is blocked—repeat this short loop:

1. Review unmet criteria in §10 and the relevant Stage A–F requirements. Preserve the full product finish line; do not invent goals or shrink it.
2. Check current #492 and only the relevant active issue/PR, branch head, checks and artifacts. Avoid broad branch archaeology, rereading old comment chains or re-verifying unrelated work.
3. Pick the best available contribution based on urgency, product leverage, dependency, evidence, risk and capacity. It may be a major unowned capability or a small fix, test, cleanup, documentation change or unblocker that advances one. Keep large product gaps visible and take ownership when they are unowned; do not make every contributor wait for a separate ticket or confine them to tiny tasks. A blocked live-action behavior does not block independent Engine, WPR, adapter, test, analysis or integration work.
4. Continue in the existing canonical thread when it fits. Add a concise #492 entry only if the slice has no visible owner/thread; create a new issue only for genuinely distinct work needing its own history.
5. Implement a coherent slice, run its relevant checks once after the batch settles, publish the concrete result/handoff, and repeat.

If the next task is not obvious, do a targeted gap check against §10 and the relevant existing implementation/tests. Do not build another board, status system, registry, prompt set or workflow just to create activity.

Every substantial piece of work must end in a concrete result: merged code, reproducible analysis, tested fix, usable source/evidence artifact or a precisely documented external blocker with the next permitted action.

Research must connect to implementation when implementation is the requested outcome: land the change, test, contract/mechanics update or evidence artifact, or state the exact unresolved dependency. Keep routine contributor execution in `AGENTS.md`; this Plan remains focused on product outcomes, required evidence, boundaries and acceptance.

## 6. Repository and automation discipline — protect engineering time

The repository exists to build VEYRA. Repository maintenance is supporting work, not the product.

### Work that is prohibited as a substitute for delivery

- Status-only, hash-only, manifest-only or wording-only commits/PRs with no implementation, evidence or required correction.
- Repeating a successful workflow, privacy scan, conversion, lineage run or build against unchanged inputs merely to produce a newer run ID.
- Hashing `PLAN.md`, README, status text, issue bodies, comments or ordinary documentation on every commit.
- Re-copying the same status into multiple files, issues and PRs. Issue #492 owns live priorities and ownership; each canonical task thread owns its technical detail and evidence.
- New branches, tickets, snapshots or checklists that do not represent a distinct deliverable.
- Running the full Engine build/test suite for a docs-only, status-only or comment-only change.
- Running full-corpus conversion/privacy/lineage/publication workflows just because a PR was opened.
- Treating Actions activity, commit count, checks count or hash count as progress toward product completion.

### Repository structure and failure containment — make faults visible, bounded and recoverable

"Nothing can go wrong" is not an honest engineering guarantee. The required outcome is that mistakes, missing evidence, new data shapes, failed jobs and runtime/network faults are **detected, isolated, visible and recoverable**. Research uncertainty must be carried forward as explicit hypotheses and sensitivity results, not converted into project-wide stops. Fail closed only at the live authorization, legal-action, network-write, security and release boundaries.

- Map the existing repository into canonical responsibilities: product/plan authority, current source and adapters, mechanic data/rules, decision Engine, browser/runtime safety, historical evidence tooling, tests, build/release outputs and historical archives. Keep one authoritative source for each behavior or dataset.
- Audit the current tree for duplicate/competing providers, superseded versioned files, dead code, stale instructions, repeated datasets, orphan tests and generated outputs committed unnecessarily. For each candidate, prove references/consumers and behavior before merging, deprecating, archiving or deleting it. Preserve provenance and historical receipts; never mass-delete by filename pattern or age.
- Maintain a clear dependency direction: adapters normalize inputs; the canonical contract defines semantics; rules/mechanics implement those semantics; candidate generation and forecasting consume them; strategy scores; transport/safety alone submits. Avoid circular dependencies and duplicate rule resolvers.
- Keep machine-readable registries for modules, data sources, mechanics coverage and built artifacts where each registry has a distinct purpose. Registries must describe real content; do not add a registry solely to hash a plan, a status note or comments.
- Make data transforms loss-detecting: record input identity, source schema/version, input/output row and partition counts, rejected/malformed counts and deterministic aggregate identity. Unknown fields and new enum/signature values must be surfaced, not silently dropped or coerced.
- Choose the simplest reliable run shape from measured runtime, memory and recovery needs. Partition only when a clean boundary preserves joins and denominators and materially improves throughput or restartability; do not shard merely to meet an arbitrary timeout target or create more orchestration than the split saves. A single long-running job is acceptable when it is the most efficient correct path. Persist outputs so completed work is reused and only failed work is retried.
- Keep network and action paths bounded and idempotent. Distinguish timeout-before-send, timeout-after-send and confirmed rejection; reconcile fresh state before any retry. Test stale state, duplicate requests, disconnect/reconnect, partial response, malformed payload and unavailable dependencies.
- Make builds reproducible from pinned dependencies/lockfiles and source inputs. Generated outputs must be rebuildable and checked against their manifest; do not hand-edit generated bundles.
- Require module contract tests and end-to-end regression tests across relevant boundaries. Tests must prove that unknown/malformed research inputs remain visible, generate labelled hypothesis variants where possible, and cannot contaminate observed evidence; live authorization/write boundaries must still reject unknown or malformed state. One broken module/partition must not corrupt unrelated results.
- Keep cleanup incremental and behavior-preserving. Archive superseded research as history only when useful, delete only proven-unused duplicates, and preserve a clear migration note when an interface or canonical file moves.
- Release safety remains layered: exact-package verification, owner-account/own-turn/permission tests, kill switch, known-good rollback artifact and explicit owner activation decision.

### Required CI policy

1. **Keep preflight lightweight.** Check repository structure and essential manifest/schema validity on every relevant change; do not make ordinary documentation edits trigger expensive data or build work.
2. **Make validation change-aware.** Run the maintained integrity, build, syntax and regression suites affected by source, data, package, workflow or test changes. Skip unrelated legacy or domain-specific suites when their inputs are unchanged.
3. **Reuse real-data evidence.** Run full-data jobs only when the analysis implementation or input artifact changes, or when a new evidence deliverable requires them. Reuse exact successful receipts for unchanged inputs.
4. **Retry selectively.** Retry only a failed job/partition after correcting or understanding its cause; do not rerun successful siblings without a concrete reason.
5. **Avoid duplicate dispatch.** Check for a successful canonical run on the exact same code/input identities before starting another run.
6. **Validate the settled head once.** Run the relevant checks after a coherent change is complete; do not rerun unchanged green checks merely to refresh timestamps.
7. **Preserve branch protection.** Keep the configured `main` protections and required checks intact. Do not add a universal Tech Lead approval or blanket review gate; request independent review where a specific acceptance criterion or material risk requires it.
8. **Report skips honestly.** A skipped job is not a pass. State whether the check was not applicable, not run or blocked, and do not present a skipped data/training job as completed evidence.

### Push, PR and review flow

- Integrate through a pull request; do not push directly to protected `main`.
- Use the repository's current branch-protection configuration rather than copying volatile check names or review counts into this Plan.
- Do not wait for a Tech Lead to approve routine feature-branch commits. Request substantive peer review at a coherent deliverable boundary when risk or the Plan requires it; any explicitly required independent review still applies.
- Batch related work before final review. Avoid changing an already-reviewed diff unless correcting a real issue.
- If a feature-branch push is rejected, inspect the exact error and distinguish account permission, branch protection and workflow approval. Do not retry blindly or convert one unexplained rejection into a project-wide blocker.

### Hash and identity policy

Hashes are required only where they establish meaningful identity: imported source/data, module registry integrity, reproducible build outputs, sanitized evidence artifacts and final release packages. Compute a digest when that content is first pinned or changes; reuse the existing digest for the same bytes. Never create a hash-only commit or make the Plan's text digest a prerequisite for every build. The Plan is controlled by review and owner change authority, not a rolling checksum.

### Dispatch, task threads and PR descriptions

- Issue #492 owns live priorities and ownership. The canonical task issue/PR owns scope, acceptance, technical progress and evidence; do not maintain a parallel status board or duplicate the same changing status across files.
- Keep one coherent PR per integrated deliverable where practical. Avoid duplicate plan/status PRs and serial hash-sync PRs.
- A PR description states the product outcome, changed behavior, exact validation, remaining limitation and next integration step. It is a handoff summary, not an activity log or file-by-file diary.

## 7. Machine execution rules — never apply them to people

GitHub Actions timeouts, matrix partitions, concurrency settings and retry policies govern machine jobs only. They do **not** limit an agent's time, research duration, scope, autonomy, collaboration or continuous participation.

- Use independent jobs and `max-parallel: 5`, `fail-fast: false`, deterministic artifacts and selective retry where the work naturally benefits from parallel execution; do not build a matrix or framework when one job is simpler.
- Prefer jobs of 15 minutes or less when a correct, natural partition makes that efficient. This is a tuning target, not a hard limit: keep a longer job—including a multi-hour job—when splitting adds overhead, duplicates scans or risks breaking semantic joins. Agent work continues while it runs.
- Treat a running job as pending evidence, never as a team-wide hold. Start it once for a real code/input change, continue independent work, and inspect its result at completion or a concrete failure; reuse successful artifacts and retry only affected work.
- Keep independent analysis and test jobs separable when their inputs and semantic boundaries permit. Do not combine unrelated conversion, lineage, analysis and publication into one monolithic workflow.

## 8. Blocker and escalation policy

A blocker is real only when a specific necessary input, permission, source or safety condition is unavailable—not because a task is unfamiliar, a previous phase label says "deferred", a reviewer has not commented on an unrelated thread, or another agent has not completed their work.

When blocked:
1. Record one concise sanitized reproduction and the exact missing fact.
2. Identify whether the issue affects only one subtask or the whole product.
3. Continue independent implementation, analysis, tests and cross-agent assistance immediately.
4. Try a materially different permitted source/approach when reasonable. Do not repeat an unchanged blocked request.
5. Escalate only for a genuine new product decision, missing owner-controlled access, or safety/release authorization.

No old Plan 06/Plan 07 phase language, stale comment, archived PR, worker preference or ticket assignment may be used to invent a new stop condition.

## 9. Decision rights and plan control

- The product decisions fixed by this Plan are the installable browser userscript, owner-account/own-turn operation, broad solo/team scope, autonomous own-turn decisions, WPR as an essential capability, and the maintained modular Engine as the forward architecture. This Plan is the sole active product authority.
- The team is delegated routine technical execution: architecture within the approved direction, implementation sequencing, tests, review requests, cross-contributor work, bug fixes, research methods and integration. Do not ask the owner to choose ordinary engineering details.
- Only the owner changes the product objective, controlled-actor/permission boundary, scope of live authorization, release activation or the required product outcomes in this locked Plan.
- Contributors may improve implementation details and recommend changes, but may not silently change the finish line, remove required product capabilities or create new owner-only task gates.
- An amendment to this Plan requires an explicit owner-directed, reviewed PR. It must identify the exact requirement being changed, the reason, affected acceptance criteria, and the implications for product quality, evidence, safety and release.
- Comments, issue edits, status files, worker branches and historical plans do not amend this Plan. Plan 06 and predecessor Plan 07 documents are archive material only; do not revive their sequencing, thresholds or approval rules unless a future owner-directed amendment explicitly does so.
- The product remains in progress until every applicable §10 acceptance item is met. A milestone, issue closure, PR merge, passing workflow or completed work package does not reduce the finish line or establish product completion.

## 10. Final acceptance requirements

The project is complete only when all of these are true:

- Current-client page/script signals and sanitized current API/state shapes are documented through the explicit owner-approved alternative source in [the versioned DevTools receipt](docs/evidence/current-client/manual-devtools-2026-12-08.json), with source comment, original timestamp and SHA-256 provenance. The accepted scope and unresolved action POST/CSRF/server semantics are recorded in A1 and the evidence crosswalk.
- Historical logs/matches/turns/raw/misc analysis is complete enough to support mechanics implementation, reproducible and privacy-safe.
- Canonical state/action/mechanics contract distinguishes observed facts from inference and unknowns, and the exhaustive mechanics census accounts for every mechanic-bearing path and distinct signature in all enumerated available source/data families with no silent omissions.
- Every mechanic marked supported is traceable to corroborated contract semantics, a maintained Engine implementation path, and positive/negative/boundary/interaction tests; unresolved mechanics remain explicit and are exercised in hypothesis-only simulations where feasible, while live candidate promotion stays restricted to verified legality.
- The modular Engine consumes current supported state and generates only supported legal candidates.
- The browser userscript is installable on the actual game pages.
- Solo/team and all currently supported classes/action families have explicit coverage status; offline research continues through labelled alternative hypotheses for unsupported mechanics, while unsupported live actions remain unavailable until verified.
- Autonomous decisions are limited to the pinned owner account on its fresh turn; team controls verify leader and server permission.
- Submission, idempotency, response classification, reconciliation, retry behavior, kill switch and rollback are tested.
- **Decision-policy quality:** on untouched roots, the complete supported legal-action set is ranked against converged references; top-choice agreement, pairwise ranking, NDCG@k, normalized regret and legality meet preregistered thresholds against named baselines.
- **WPR quality:** raw and calibrated predictions meet preregistered Brier/skill, log-loss/skill, fixed/adaptive ECE, calibration, reliability and discrimination thresholds on leak-safe untouched data, with adequate samples, natural prevalence, uncertainty and supported subgroup results.
- **Model depth and scale:** the delivered WPR and Strategic Move are substantive models/decision consumers, not trivial baselines; meaningful alternatives and ablations are evaluated, and the actual model/inference/multi-world path meets its predeclared representative workload and latency/throughput/resource budgets with exact identities and coverage reported.
- **Integrated improvement:** the actual decision path improves match/tactical outcomes over reproducible baselines on matched supported scenarios, with statistical support and no material subgroup regression or safety/reliability trade-off.
- **Qualification evidence:** scope, sample floors, baselines, metrics and thresholds were frozen before confirmation; results are reproducible and tied to exact artifacts. Training, decision-policy, WPR and integrated-quality claims are separate and do not imply production readiness.
- Exact release package, version, provenance, install/update instructions and rollback artifact are ready.
- Repository structure and cleanup audit is complete: every active source/data/test/workflow/build file has a documented purpose and consumer; duplicate authoritative implementations are resolved; proven-unused files are removed or archived with provenance; stale contradictory instructions are retired; generated outputs are reproducible; intentional history is clearly separated.
- All relevant code checks pass at the exact release candidate; no irrelevant full workflows were run.
- Owner explicitly authorizes production activation; no synthetic/CI success is misrepresented as live acceptance.

Until these conditions are met, the project remains in progress. Do not relabel an incomplete product as complete because a work package, report, PR or phase has closed.
