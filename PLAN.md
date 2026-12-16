# VEYRA — LOCKED OPERATING PLAN 07 (V7)

**Plan ID:** `VEYRA-OPERATING-PLAN-07`  
**Lock state:** **LOCKED EXECUTION BASELINE**  
**Lock rule:** This baseline is frozen after the present owner-directed amendment. No further edits are made for implementation details, status or workflow sequencing; any later change to product direction or acceptance policy requires a separate explicit owner-directed amendment.  
**Decision authority:** the owner sets product direction and makes one final model decision: ACCEPT the exact qualified model or RETURN it for more training. All intermediate work is team-executed and requires no owner approval checkpoint.

This is the single finish-oriented product, evidence and acceptance contract for VEYRA. It is not the worker onboarding document: start in AGENTS.md and the live dispatch body in issue #492. Read only the sections relevant to the task; do not preload this entire file for routine work. The plan is not a menu of optional work packages. Its deliverables are the route to the approved product. Issues and PRs organize implementation; they do not create new priorities, permission gates or alternative roadmaps.

## 1. The finish line

Deliver and maintain an installable browser userscript that makes strong, evidence-based decisions for the owner's authenticated game account. VEYRA may autonomously enter matchmaking and start new matches without per-match user intervention once unattended mode is enabled. After a match is active, it must autonomously decide and submit actions **only for the authenticated owner's account, only on that account's fresh authorized turn**.

The finished product must:

1. Work on the actual supported game pages as a browser userscript, backed by the maintained modular Engine.
2. Support solo and team/party play and the currently supported classes and relevant action families. Coverage expands from evidence; it is not restricted to an arbitrary starter whitelist.
3. Read current state, identify the controlled actor and turn, generate candidate actions—including conditional candidates derived from inferred mechanics—evaluate their per-world availability and consequences, and choose an action autonomously.
4. Submit only the bound account's action on its own turn, reconcile the server response and resulting state, and recover safely from rejection, timeout or stale state.
5. Include win-probability prediction (WPR) as a core capability, separately measured for calibration and usefulness.
6. Improve decision and match outcomes against strong reproducible baselines, with reliability and safety treated as hard requirements rather than trade-offs.
7. Be reproducibly built, versioned, installable, observable, disableable and recoverable.

**Product boundary:** VEYRA never acts for a teammate or opponent. When unattended mode is enabled, it may initiate matchmaking and start new matches without per-match user intervention. Team-wide controls require verified team-leader identity and the actual server permission. Research, implementation, training, model selection, calibration, confirmation and release preparation proceed without owner approval checkpoints. The sole owner decision is final model acceptance: ACCEPT the exact qualified model/package or RETURN it for more training. Acceptance applies to that exact model/package; there is no separate activation approval. Candidate generation and game-rule legality use the maintained Engine's supported mechanics plus explicit inference hypotheses. Authenticated-account, own-turn, actual server-permission, request-identity, privacy and transport checks remain automatic technical/runtime safeguards, not owner gates.

## 2. Non-negotiable product and evidence rules

These rules apply to every agent, branch, issue, PR, workflow and report.

- **One actor:** bind the authenticated owner account to the active match. Before every action, verify fresh match identity, same account as turn owner, same viewer side and the controlled actor's current state from the same fresh response. The Engine may derive candidate actions and infer game-rule eligibility from that state, the actor's returned inventory and supported or hypothesis-based mechanics; keep each candidate's evidence status visible. Account identity and ownership of the current turn are runtime facts, not mechanic hypotheses.
- **No proxy actions:** never submit a character action for another player. Team leadership does not grant permission to act as another player.
- **Team controls:** require both `viewer.is_party_leader === true` and the relevant server permission flag (for example `viewer.can_toggle_auto === true`). A visible button or permission flag alone is insufficient.
- **Unattended match start:** when enabled, VEYRA may enter matchmaking and start the owner's matches without per-match user intervention. Match initiation never authorizes actions for another player; all gameplay writes remain subject to the separate live-action checks below.
- **Live action eligibility:** stale/mismatched/malformed/ambiguous state, actor mismatch, missing required server permission or an unsafe/unknown transport means do not submit. Missing game-mechanic semantics are not a blanket stop: derive bounded candidate and legality hypotheses, label their assumptions, and let the decision policy evaluate and select among them. A hypothesis-derived own-action candidate may enter the live submission path when the authenticated owner, fresh own turn, request identity and other runtime safeguards are independently established. Reconcile server acceptance/rejection with fresh state; do not relabel an inference as corroborated merely because it was selected. If there is no usable candidate model or the policy abstains, do not submit. Preserve missing/null/empty/zero/false/malformed as distinct states.
- **Reconcile before retry:** after an ambiguous action response, fetch fresh state and determine whether the action committed before considering another submission. Never blind-retry a potentially committed action.
- **Evidence stays classified:** current controlled-actor state, server outcomes, spectator observations, historical records, Engine reconstructions and synthetic assumptions are different evidence classes. Do not promote one into another.
- **Historical data is evidence, not law:** frequency is not legality or probability. Historical human choices and winners are not optimal-action labels. Spectator records do not reveal private participant inventory.
- **Unknown is a valid result:** preserve unknown timestamp units/timezones, cursor meanings, effect ownership/expiry, target rules and other unproven semantics. Label observed, corroborated, inferred, synthetic and unresolved claims separately.
- **Data handling:** keep credentials and session material out of source, logs and artifacts. Use minimized evidence for shared outputs; internal aggregate analysis may continue within the approved source scope. Public dataset release is a separate review decision from internal research.


**Hypotheses are a first-class live and offline decision capability.** Preserve missing/unknown in the observed baseline, then derive labelled alternatives from historical data, current-viewer state, same-response live `new_logs`, actor/target/skill/turn context, before/after observations, related fields, Engine mechanics and contradictory examples. Bind each alternative to its exact source and event cursor, record assumptions/confidence and what would confirm/refute it, then simulate each in a cloned world. Each world starts from the same current state but may derive its **own candidate set**: hypotheses may generate candidate actions and infer game-mechanic availability, target rules, preconditions, costs, readiness, resource transitions and conditional legality. A candidate may therefore exist or be eligible in one world and not another. Compare the union of candidate possibilities across worlds and expose conditional availability, rankings, score/outcome ranges and the assumptions that change the result. Hypothesis-derived candidates are legitimate inputs to live forecasting, recommendations and strategic action selection; the policy may select and submit one as an own-account action when the independent runtime safeguards below pass. Do not require a candidate or mechanic to be source-corroborated before it can be modeled or considered. Keep inferred candidates and mechanics explicitly labelled, and use subsequent server acceptance/rejection and fresh state as evidence to update the model. A hypothesis can infer game rules; it cannot fabricate the authenticated account, ownership of the current turn, actual team/server permission flags, credentials, request identity or safe transport, or grant authority to act for another player. An incomplete hypothesis set can still inform live action; disclose uncertainty and never infer probabilities from scenario counts. Offline analysis uses the same scenario machinery.

Use separate dispositions: **observed**, **corroborated**, **inferred hypothesis**, **simulator assumption**, and **unresolved**. An unresolved field remains unknown in the evidence record but can inform live forecasts, candidate generation and action rankings; candidates may be conditionally available or legal in one hypothesis world and not another. A log-derived fact becomes an observation only when response, match, cursor, actor, target, skill and before/after context are bound; formula snapshots remain exchange-scoped until current-state ownership/chronology is established. Actual terminal outcomes may label outcome-value rows when decision-time features and outcome provenance are complete; human actions/winners are never optimal-action labels. Keep inferred mechanics, hypothesis-conditioned rows and actual outcomes separately tagged; hypotheses may inform live decisions and hypothesis-model development but do not count as corroborated mechanic coverage or qualification. Scenario weights require a calibrated likelihood model, not raw frequencies.

The strict fail-closed boundary remains mandatory for live writes: authenticated account/principal identity, the owner's fresh own turn, same-response match and controlled-actor binding, actual required server permission flags, supported request shape/identity/idempotency, safe transport, ambiguous-outcome reconciliation, kill switch and rollback. These are machine-enforced safeguards, not owner approval steps. They are distinct from game-mechanic inference. The Engine may generate candidates and infer game-rule legality, target eligibility, costs, readiness and other mechanics from supported rules and labelled hypotheses; the action policy may select a hypothesis-derived candidate for the owner's own turn. Do not require source confirmation of every inferred mechanic before it can influence or drive a decision. Do not, however, guess the authenticated principal, whose turn it is, an actual permission flag, credentials/CSRF material or transport protocol, and never use a hypothesis to act for a teammate or opponent. If an operational safeguard cannot be established, withhold the write; if the game-mechanic model is uncertain, carry that uncertainty into the candidate/action rationale and learn from the server response. Production submission stays disabled until the exact model has passed §10 qualification and received the owner's final ACCEPT decision.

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

- Use the approved, sanitized current-client receipt and its evidence crosswalk as the baseline for claims about page/script signals and the bounded state shape. Cite exact artifact identities in the relevant task/evidence record rather than duplicating run chronology here.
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
6. Every mechanic marked supported must map to one maintained implementation path and positive, negative, boundary and relevant interaction/regression tests. Where semantics are incomplete, retain the evidence status as unresolved, but do not stop decision-making: add hypothesis alternatives from observed behavior/context and simulate each interpretation. Each interpretation may generate or exclude candidate actions and infer their game-rule eligibility, target, cost, readiness and consequences. The live pipeline compares those per-world candidate sets and exposes conditional availability/rankings; a candidate whose legality depends on an unresolved mechanic remains a labelled inferred candidate, not automatically discarded. Only missing operational facts such as account identity, own-turn ownership, actual server permission or safe transport remain hard live-write holds.
7. Extend existing tests and build checks to catch concrete missing mappings or newly observed signatures. Add a dedicated checker only when an actual gap in the existing tests is demonstrated; it is not a prerequisite to the first useful analysis or a supported feature.
8. Obtain independent cross-review of the source-to-contract and implementation-to-test mapping. A researcher must not self-certify the completeness of their own audit.

**Completion definition:** 100% accounting of mechanic-bearing paths and distinct signatures in the enumerated available source/data corpus is the final completeness target, delivered incrementally rather than as an upfront gate. Every mechanic claimed as supported must already have evidence-to-contract-to-code-to-test traceability. Uncovered or unobserved behavior remains explicitly unknown; it does not prevent hypothesis-driven offline or live decisions. Hypothesis worlds may generate additional candidate actions and conditional legality/eligibility, and the decision policy may use them while preserving their inferred status. Do not report them as corroborated mechanics or source-backed legal-candidate coverage until evidence supports that claim. A missing model for a game mechanic is handled through explicit alternatives and uncertainty; a missing account identity, own-turn fact, actual server permission or safe transport is a hard live-write hold. The accepted R509 receipt is required for complete source-backed legal-candidate coverage and action-selection qualification in its claimed domain; its absence does not gate mechanics discovery, Engine implementation, WPR development, conditional simulation or known-subset training.

### Stage C — Complete the decision Engine

Use the existing maintained modular Engine as the forward architecture. R508 is a historical/reference baseline, not a reason to rebuild the Engine or keep two competing implementations.

The end-to-end decision pipeline is:

1. Read one current state response and preserve source identity, timestamp, match, viewer and cursor.
2. Normalize the response without losing unknown, missing, null, empty, zero, false, stale or malformed distinctions.
3. Bind the authorized account and verify the current turn/side/alive/permission conditions.
4. Build a baseline candidate set from the controlled actor's returned inventory and current state. Extend it with candidate proposals generated by supported mechanics and bounded hypothesis alternatives; do not invent the actor's actual inventory or account identity.
5. In each mechanics world, infer candidate availability, eligibility, targets, costs, readiness, resource transitions and consequences. Keep operational safeguards—owner identity, own turn, actual server permission, request identity and safe transport—separate from game-rule eligibility.
6. Forecast immediate/downstream consequences using that world's mechanics. For missing fields, generate alternatives from historical evidence and current-response event logs/context. All worlds start from the same current state, but each may produce a different candidate set.
7. Score/rank the union of candidate possibilities across worlds. Preserve per-world availability and legality/eligibility, and report candidate score/rank ranges, assumptions and what changes the ordering separately from observed/corroborated facts.
8. Produce live conditional/robust rankings when useful mechanic worlds can be simulated. Hypotheses may create candidate proposals, infer their game-rule legality and change which action the policy selects; hypothesis-derived candidates are eligible for recommendation and may be submitted as own-turn actions when the independent runtime safeguards pass. If no candidate is supported by a usable model, or the policy has no defensible selection, abstain. Report inferred mechanics as inferred, not corroborated. Reconcile server acceptance/rejection with fresh state and logs. Release requires the single final model ACCEPT decision against the exact qualified package.
9. Submit only through the gated browser transport, with a unique request identity and expected match/turn context.
10. Reconcile explicit acceptance/rejection/ambiguous outcome with fresh state and logs; never blind-retry.

Keep adapters, state, rules/mechanics, candidate generation, simulation/forecasting, strategy/scoring, WPR, transport/safety and diagnostics separated by responsibility. Extend an existing module when it owns the behavior; do not build duplicate providers/resolvers.

**Exit for Stage C:** the browser kernel processes real-source-shaped states, binds the actual owner and current own turn, builds candidates from the actor's state/inventory plus supported and hypothesis-derived mechanics, and passes operational actor/turn/request/transport safeguards. On the same live frame it ingests ordered log evidence, creates labelled alternatives for unresolved mechanics, allows those alternatives to change candidate availability and eligibility, evaluates the resulting per-world candidate sets, and surfaces conditional ranks/ranges with the assumption trace. Inferred results remain labelled as inferred; observed server acceptance/rejection updates the evidence record. No hypothesis may substitute for account identity, actual server permission or authority to act for another player.

### Stage D — Validate decision quality and WPR

**Machine-enforced execution order (not owner checkpoints):** freeze the protocol, provider/policy identities, thresholds and split digests before data access; run training-only development; compare the finite model-selection shortlist once and freeze the chosen candidate; fit calibration using development data with root-cluster cross-fitting; evaluate the untouched final-test partition once; then assemble the exact-identity qualification dossier. Each stage verifies the prior receipt and partition isolation automatically. No manual Gate 0, intermediate owner approval or post-acceptance activation approval is part of this sequence.

WPR is essential. Evaluate three separate outcomes: action-selection quality (the decision policy, historically called Strategic Move), WPR predictive quality, and improvement from the integrated decision path. Passing one does not imply the others.

**Action selection**
- Qualification results are limited to supported modes, classes and action families. For a source-backed legal-candidate coverage claim, each qualifying root must contain the complete candidate set established by the controlled actor's verified inventory and the supported mechanics in the declared domain. Unknown or incomplete domains do not count as source-backed legal-candidate coverage.
- This qualification rule does not restrict live hypothesis-driven candidate generation or action selection. The live runtime may expose and rank candidate proposals whose availability, target or legality is inferred in one or more mechanics worlds; the decision policy may use those candidates for recommendations and own-turn actions, subject to the independent runtime safeguards in §2. Keep their source/hypothesis status explicit and keep hypothesis-only rows separate from corroborated legal-candidate coverage and formal qualification denominators. Evaluate hypothesis-driven decision outcomes separately with their own preregistered scope and denominators; do not mislabel them as source-backed candidate completeness. Actual same-response logs and real terminal outcomes may separately enter a provenance-qualified learning stream; they are not automatically proof that every assumption in the selected hypothesis was true or that a human action was optimal.
- On untouched decision roots, measure top-choice agreement, pairwise ranking, NDCG@k and normalized regret (mean, p95, p99 and worst case) against independently converged references. Where utility-based reference scoring is used, require two independently implemented evaluators. Report legal-candidate coverage and illegal selections separately.
- Compare the policy with named, reproducible baselines on equivalent roots. Before evaluation, enumerate the controller populations, match modes and exact policy identities in the study protocol (for example Engine vs game-managed AI, Engine plus game-AI teammates vs game-managed AI, and Engine vs Engine, with 1v1 and 5v5 where applicable). Report every preregistered population×mode cell separately before any combined result; an aggregate must not hide a failing, unsupported or under-sampled cell. The matrix is study-specific, not inherited from Plan 06. Historical human actions and winners are not optimal-action labels.

**WPR**
- Define the predicted outcome, prediction time, target population, supported scope and treatment of draws/non-binary outcomes.
- Keep development, model selection, calibration and untouched confirmation data separate by actor, match and shared-root ancestry. Preserve natural prevalence.
- Report raw and calibrated Brier score/skill, log loss/skill, fixed and adaptive ECE (declared bins), calibration slope/intercept, reliability diagrams and appropriate discrimination metrics (ROC-AUC and precision-recall where meaningful). Include denominators, sample counts, exclusions, uncertainty and supported mode/class slices.
- Track confidence and abstention. Do not present WPR as reliable outside its validated scope.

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
- Wire unattended mode to initiate matchmaking/start matches when enabled and run autonomous own-turn decisions without a per-match click. Keep all gameplay writes bound to the authenticated owner and that account's fresh own turn.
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

"Nothing can go wrong" is not an honest engineering guarantee. The required outcome is that mistakes, missing evidence, new data shapes, failed jobs and runtime/network faults are **detected, isolated, visible and recoverable**. Research uncertainty must be carried forward as explicit hypotheses and sensitivity results, not converted into project-wide stops. Fail closed at operational authorization, account/turn binding, actual server-permission, request/transport, security and release boundaries. Game-mechanic legality remains a modelled decision outcome: supported and hypothesis-derived candidates may be evaluated and selected with their evidence status visible.

- Map the existing repository into canonical responsibilities: product/plan authority, current source and adapters, mechanic data/rules, decision Engine, browser/runtime safety, historical evidence tooling, tests, build/release outputs and historical archives. Keep one authoritative source for each behavior or dataset.
- Audit the current tree for duplicate/competing providers, superseded versioned files, dead code, stale instructions, repeated datasets, orphan tests and generated outputs committed unnecessarily. For each candidate, prove references/consumers and behavior before merging, deprecating, archiving or deleting it. Preserve provenance and historical receipts; never mass-delete by filename pattern or age.
- Maintain a clear dependency direction: adapters normalize inputs; the canonical contract defines semantics; rules/mechanics implement those semantics; candidate generation and forecasting consume them; strategy scores; transport/safety alone submits. Avoid circular dependencies and duplicate rule resolvers.
- Keep machine-readable registries for modules, data sources, mechanics coverage and built artifacts where each registry has a distinct purpose. Registries must describe real content; do not add a registry solely to hash a plan, a status note or comments.
- Make data transforms loss-detecting: record input identity, source schema/version, input/output row and partition counts, rejected/malformed counts and deterministic aggregate identity. Unknown fields and new enum/signature values must be surfaced, not silently dropped or coerced.
- Choose the simplest reliable run shape from measured runtime, memory and recovery needs. Partition only when a clean boundary preserves joins and denominators and materially improves throughput or restartability; do not shard merely to meet an arbitrary timeout target or create more orchestration than the split saves. A single long-running job is acceptable when it is the most efficient correct path. Persist outputs so completed work is reused and only failed work is retried.
- Keep network and action paths bounded and idempotent. Distinguish timeout-before-send, timeout-after-send and confirmed rejection; reconcile fresh state before any retry. Test stale state, duplicate requests, disconnect/reconnect, partial response, malformed payload and unavailable dependencies.
- Make builds reproducible from pinned dependencies/lockfiles and source inputs. Generated outputs must be rebuildable and checked against their manifest; do not hand-edit generated bundles.
- Require module contract tests and end-to-end regression tests across relevant boundaries. Tests must prove that unknown/malformed research inputs remain visible, generate labelled hypothesis variants where possible, and cannot contaminate observed evidence; live operational authorization/write boundaries must reject unknown or malformed account, own-turn, actual-permission, request-identity and transport state. Game-mechanic uncertainty must remain available to the hypothesis-driven candidate model rather than being silently promoted or universally rejected. One broken module/partition must not corrupt unrelated results.
- Keep cleanup incremental and behavior-preserving. Archive superseded research as history only when useful, delete only proven-unused duplicates, and preserve a clear migration note when an interface or canonical file moves.
- Release safety remains layered: exact-package verification, owner-account/own-turn/permission tests, kill switch and known-good rollback artifact. The owner makes one final model ACCEPT/RETURN decision after the complete qualification dossier; no separate activation approval follows.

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
5. Escalate only for a genuine new product-direction decision, unavailable external permission/access, or a concrete safety/privacy issue. Do not escalate routine training, selection, calibration, confirmation or release preparation for owner approval.

No old Plan 06/Plan 07 phase language, stale comment, archived PR, worker preference or ticket assignment may be used to invent a new stop condition.

## 9. Decision rights and plan control

- The product decisions fixed by this Plan are the installable browser userscript, owner-account/own-turn operation, broad solo/team scope, autonomous own-turn decisions, WPR as an essential capability, and the maintained modular Engine as the forward architecture. This Plan is the sole active product authority.
- The team is delegated routine technical execution: architecture within the approved direction, implementation sequencing, tests, review requests, cross-contributor work, bug fixes, research methods and integration. Do not ask the owner to choose ordinary engineering details.
- The owner alone may change the product objective or the fixed account/permission boundary through a Plan amendment. That direction-setting authority does not create per-task approval rights. There is no owner approval step for development, training, selection, calibration, confirmation, packaging or routine release preparation.
- Contributors may improve implementation details and recommend changes, but may not silently change the finish line or remove required product capabilities. Do not create owner-only task gates or approval comments for intermediate work.
- A change to the product objective or fixed authorization boundary requires an owner-directed, reviewed Plan amendment. This is product-direction control, not an operational approval gate; all work within the current Plan proceeds independently.
- Comments, issue edits, status files, worker branches and historical plans do not amend this Plan. Plan 06 and predecessor Plan 07 documents are archive material only; do not revive their sequencing, thresholds or approval rules unless a future owner-directed amendment explicitly does so.
- The product remains in progress until every applicable §10 acceptance item is met. A milestone, issue closure, PR merge, passing workflow or completed work package does not reduce the finish line or establish product completion.

## 10. Final acceptance requirements

The project is complete only when all of these are true:

- Current-client page/script signals and sanitized current API/state shapes are documented through the previously accepted alternative source in [the versioned DevTools receipt](docs/evidence/current-client/manual-devtools-2026-12-08.json), with source comment, original timestamp and SHA-256 provenance. The accepted scope and unresolved action POST/CSRF/server semantics are recorded in A1 and the evidence crosswalk.
- Historical logs/matches/turns/raw/misc analysis is complete enough to support mechanics implementation, reproducible and privacy-safe.
- Canonical state/action/mechanics contract distinguishes observed facts from inference and unknowns, and the exhaustive mechanics census accounts for every mechanic-bearing path and distinct signature in all enumerated available source/data families with no silent omissions.
- Every mechanic claimed as supported is traceable to corroborated contract semantics, a maintained Engine implementation path, and positive/negative/boundary/interaction tests. Unresolved mechanics remain explicitly labelled and are implemented as bounded alternatives where useful; they may affect live candidate generation and selection without being misreported as corroborated.
- The modular Engine consumes current supported state and actor inventory, and generates candidate proposals from supported rules plus labelled inferred mechanics. It preserves per-candidate provenance and per-world eligibility instead of silently dropping hypothesis-derived possibilities.
- The browser userscript is installable on the actual game pages.
- Solo/team and all currently supported classes/action families have explicit coverage status. Unsupported or partially evidenced mechanics continue through labelled alternatives in live forecasting and action selection; formal source-backed coverage claims still require their evidence and accepted R509 scope. Actual account identity, own turn, required server permissions and transport safeguards remain mandatory for every live write.
- Autonomous decisions are limited to the pinned owner account on its fresh turn; team controls verify leader and server permission.
- Submission, idempotency, response classification, reconciliation, retry behavior, kill switch and rollback are tested.
- **Decision-policy quality:** on untouched roots, the complete supported legal-action set is ranked against converged references; top-choice agreement, pairwise ranking, NDCG@k, normalized regret and legality meet preregistered thresholds against named baselines.
- **WPR quality:** raw and calibrated predictions meet preregistered Brier/skill, log-loss/skill, fixed/adaptive ECE, calibration, reliability and discrimination thresholds on leak-safe untouched data, with adequate samples, natural prevalence, uncertainty and supported subgroup results.
- **Integrated improvement:** the actual decision path improves match/tactical outcomes over reproducible baselines on matched supported scenarios, with statistical support and no material subgroup regression or safety/reliability trade-off.
- **Qualification evidence:** scope, sample floors, baselines, metrics and thresholds were frozen before confirmation; results are reproducible and tied to exact artifacts. Training, decision-policy, WPR and integrated-quality claims are separate and do not imply production readiness.
- Exact release package, version, provenance, install/update instructions and rollback artifact are ready.
- Repository structure and cleanup audit is complete: every active source/data/test/workflow/build file has a documented purpose and consumer; duplicate authoritative implementations are resolved; proven-unused files are removed or archived with provenance; stale contradictory instructions are retired; generated outputs are reproducible; intentional history is clearly separated.
- All relevant code checks pass at the exact release candidate; no irrelevant full workflows were run.
- The owner records one final decision against the exact qualification dossier and model/package identity: **ACCEPT** for release, or **RETURN FOR MORE TRAINING**. ACCEPT is the only owner gate in the product lifecycle; there is no separate activation approval. Runtime account/turn/permission and transport safeguards remain mandatory regardless of model acceptance.

Until these conditions are met, the project remains in progress. Do not relabel an incomplete product as complete because a work package, report, PR or phase has closed.
