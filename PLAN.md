# VEYRA — LOCKED OPERATING PLAN 07 (V7)

**Plan ID:** `VEYRA-OPERATING-PLAN-07`  
**Lock state:** **LOCKED EXECUTION BASELINE**  
**Effective:** on merge to protected `main`  
**Supersedes:** phase-oriented and transitional execution instructions that conflict with this plan  
**Decision authority:** the repository owner sets product direction; the team independently executes within that direction.

This is the single finish-oriented plan for VEYRA. Read this before starting work. The plan is not a menu of optional work packages. Its deliverables are the route to the approved product. Issues and PRs organize implementation; they do not create new priorities, permission gates or alternative roadmaps.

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
- **Fail closed:** stale/mismatched/malformed/ambiguous state, unknown legality, actor mismatch or missing permission means do not submit. Do not silently turn missing/null/empty/false into zero or true.
- **Reconcile before retry:** after an ambiguous action response, fetch fresh state and determine whether the action committed before considering another submission. Never blind-retry a potentially committed action.
- **Evidence stays classified:** current controlled-actor state, server outcomes, spectator observations, historical records, Engine reconstructions and synthetic assumptions are different evidence classes. Do not promote one into another.
- **Historical data is evidence, not law:** frequency is not legality or probability. Historical human choices and winners are not optimal-action labels. Spectator records do not reveal private participant inventory.
- **Unknown is a valid result:** preserve unknown timestamp units/timezones, cursor meanings, effect ownership/expiry, target rules and other unproven semantics. Label observed, corroborated, inferred, synthetic and unresolved claims separately.
- **Privacy:** aggregate-only internal historical analysis is allowed. Do not publish raw player/account IDs, names, private inventory values, raw Parquet rows, session material, cookies, authorization/CSRF data or credentials. The existing privacy receipt blocks raw Parquet publication; it does not block internal aggregate research.
- **No imaginary prerequisites:** there is no separate external game build to request. The repository's capture source is how current game-client evidence is obtained.

## 3. How the work gets done

The stages below describe the capabilities VEYRA must deliver, not a serial approval chain. Work proceeds in parallel wherever evidence, code and people are ready. A real dependency blocks only the exact behavior that needs it.

### Current primary work

The initial work is organized around a few current focus threads. These are orientation points, not a count of contributors or exclusive assignments:

| Initial focus | Starting thread | First useful result |
|---|---|---|
| Current-client source and capture | [#152](https://github.com/AEG-1/veyra-model/issues/152) | Actual permitted capture-source evidence and sanitized state/API shapes |
| Historical match/log evidence | [PR #248](https://github.com/AEG-1/veyra-model/pull/248) | Reproducible match/log aggregates, joins and mechanics observations |
| Turn/state/raw/misc and mechanics discovery | [#252](https://github.com/AEG-1/veyra-model/issues/252) | Reproducible family coverage, actor/turn observations and mechanics inventory |

These are starting ownership points, not silos. Any worker may help another lane, review its evidence, write tests or take a distinct implementation slice. Keep one primary owner for each deliverable so collaboration does not become competing branches.

### Integration and shared engineering

The Tech Lead, AEG-1, helps keep interfaces and priorities aligned and may directly implement high-value Engine, browser, evaluation or automation work. Shared automation reliability is tracked in [#254](https://github.com/AEG-1/veyra-model/issues/254). These are not extra mandatory worker lanes: take them up when there is capacity or when they remove a concrete bottleneck. Any worker may contribute.

Use current verified evidence to improve existing contracts, modules, tests and integration immediately. Do not wait for every data report or source family before fixing behavior that is already understood. Do not promote an unknown mechanic or pretend a modeled interface is live-client evidence.

### Parallelism and capacity

Parallel work means **no artificial waiting**, not seven simultaneous assignments. Keep the three primary worker focuses clear; pull the next independent item from #148 when someone finishes or is blocked. The Tech Lead may take a task or hand it to an available worker, but nobody needs the lead's permission to make routine progress within this Plan.

The A–F capability sections and final acceptance checklist remain required outcomes. They are not seven separately staffed projects, a waterfall, or a reason to spread contributors too thin. Start independent research, tests, implementation and integration as soon as there is enough evidence to do useful work safely.

### Stage A — Establish the real client and data evidence

**A1. Current-client evidence (bounded to the approved workflow)**
- Use only the behavior and permission controls already present in `.github/workflows/phase1-readonly-client-capture.yml` on protected `main`. Reuse its existing secret references; never expose secret values.
- The standard authenticated scope is both the lobby and battle page. Any team contributor with repository write access may dispatch the credentialed workflow from reviewed `main`; do not add a user allowlist, actor/triggering-actor equality gate, first-attempt-only restriction, separate battle-page opt-in or per-run owner approval. Keep the workflow pinned to `main`; GitHub's normal repository write access and protected-main review/checks remain the dispatch boundary.
- Permit one validated same-origin sign-in POST; after authentication, allow only same-origin GET/HEAD. Keep gameplay actions, unknown/mutation endpoints, cross-origin requests/redirects and account/team-setting changes blocked.
- Do not probe or replay a gameplay mutation (including the observed `pvp_battle_action.php` endpoint) to discover request fields, headers, acceptance semantics or response behavior. Until an approved source establishes those details, keep them unresolved and use static/source material already lawfully available, current GET-only evidence, and synthetic transport fixtures without inventing a live request contract.
- **Transient processing is permitted; persistent capture is minimized.** The reviewed browser workflow may process same-origin page/response data in memory as needed to inspect the sign-in document, validate the visible POST form and its controls, classify HTTP/redirect metadata, and let the browser perform the one validated same-origin submission. This includes ordinary browser-managed same-origin session use and hidden form controls (including a CSRF field) required by that validated form. Their values must not be separately extracted for reporting, logged, serialized, written to source, or uploaded. Do not invent or substitute CSRF values, request headers, form fields, payload encodings or destinations.
- Keep persisted output within the minimized receipt: bounded external-script fingerprints (asset count/size caps, SHA-256, byte size, content type and safe static signals) plus sanitized read-only state/API response shapes and aggregate document/form diagnostics. Do not persist or emit raw JavaScript bodies, authenticated HTML, raw server response bodies/text, raw state values, request/response header values, cookie/session values, CSRF tokens, HAR, screenshots or credential values. Return fixed status/category/boolean/count diagnostics rather than exact private server/page text.
- The recorded no-form/403 attempts are pre-auth diagnostics, not current-client source or state-shape evidence. Do not repeat the unchanged sign-in request or edit one selector/line at a time to force another live run. Re-run capture only after a materially changed, still-authorized input/source condition makes new evidence plausible; local self-tests must pass first and capture changes must be batched.
- A capture blocker delays only claims that require current external-client evidence. It does not block existing-Parquet analysis, work on the maintained Engine, offline adapter/contract tests or WPR/data-baseline work.

**A2. Historical corpus research**
- Reuse the existing Parquet bundle `16062205690` from run `47816824681` (7,581,330 rows); do not reconvert unchanged data.
- The current privacy receipt blocks public raw-Parquet publication, not minimized aggregate-only internal analysis. Do not wait for human privacy disposition or public release before using the existing corpus internally. Keep raw identifiers, names, private values and raw rows out of logs, source-controlled files and published artifacts.
- PR #248 owns match/log analysis; Issue #252 owns turns/raw/misc and mechanics discovery. Both use the existing pinned artifact and proceed independently of capture, raw-data publication and each other.
- Produce field/type/presence profiles, chronology and actor/turn observations, cross-family joins, viewer perspective, mechanic-bearing paths/signatures and result/outcome coverage. Preserve absent, null, empty, zero, false and malformed as separate states; state denominators and distinguish direct observations from inference.
- Compile and synthetic tests validate code, not the real corpus. A data-analysis deliverable must include an actual pinned-artifact result on its exact code head (full analysis or a deterministic bounded real-data partition). Do not leave all real-data work behind a workflow redesign or count a synthetic-only run as analysis completion.
- Partition large analysis only where it improves restartability; record exact input identity, row/partition counts and sanitized output identity. Preserve successful partitions and combine only matching source/schema identities. Reuse successful results for unchanged code and data; do not reconvert or rerun unchanged scans just to create a new run ID.

**A3. Evidence integration**
- Reconcile current-client evidence, historical observations and the existing Engine where those sources overlap; do not wait for capture to fix behavior already supported by current code, fixtures or historical evidence.
- Record each important mechanic/field as **observed**, **cross-source corroborated**, **inferred**, **synthetic-only** or **unresolved**.
- For each unresolved item, record the exact product impact and the next permitted experiment or source needed. Do not make the entire project wait on an unrelated unknown.

**Stage A outputs (not a gate):** #248 and #252 produce reproducible, aggregate-only results from the pinned artifact. Current-client capture is accepted only when it produces positive source/state evidence; a 403/no-form receipt is a blocker record, not a successful capture. No Stage A output is a prerequisite for independent work in Stages B–F; only the exact claim or behavior that depends on missing evidence is held.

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

**Prioritization and vertical-slice rule**
- A path/type census is enabling evidence, not automatically a standalone product deliverable. Before splitting off a new mechanics subtask, name the exact unresolved product behavior or source-to-contract-to-code/test gap it will close, the existing artifact/source that will be reused, and the maintained consumer that will use the result.
- Rank candidate slices by safety/correctness impact first, then relevance to a currently supported mode/class/action path, evidence confidence and coverage (with denominators and viewer perspective), recurrence/frequency in the appropriate population, implementation leverage and ability to verify. A rare authorization or fail-closed defect outranks a common low-impact field; frequency alone never proves legality or semantics.
- Prefer a vertical slice for one mechanic/action family: evidence and provenance → canonical contract/status → one maintained implementation path or an explicit fail-closed boundary → positive, negative, boundary and interaction tests → independent traceability review where required → exact-head validation. Split parallel work only when its outputs feed that slice or remove a genuinely independent blocker.
- Fold adjacent path-only inventories into the existing canonical report, contract, analysis artifact or vertical-slice PR. Do not create a new issue/PR for each field family merely to add another descriptive table. A standalone evidence increment is justified only when it resolves a demonstrated traceability gap, supplies a reusable artifact, or changes a specific implementation/safety decision.
- Keep the 100% corpus-accounting target, but stop treating path enumeration as an endless serial queue: once a family is fully accounted for, move to its highest-impact unresolved semantics or implementation consequence. Reopen it only for new source/version evidence or a concrete regression.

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
6. Every mechanic marked supported must map to one maintained implementation path and positive, negative, boundary and relevant interaction/regression tests. Where semantics are not established, retain the item as unresolved and make the Engine abstain or exclude it safely.
7. Extend existing tests and build checks to catch concrete missing mappings or newly observed signatures. Add a dedicated checker only when an actual gap in the existing tests is demonstrated; it is not a prerequisite to the first useful analysis or a supported feature.
8. Obtain independent cross-review of the source-to-contract and implementation-to-test mapping. A researcher must not self-certify the completeness of their own audit.

**Completion definition:** 100% accounting of mechanic-bearing paths and distinct signatures in the enumerated available source/data corpus is the final completeness target, delivered incrementally rather than as an upfront gate. Every mechanic claimed as supported must already have evidence-to-contract-to-code-to-test traceability. Uncovered or unobserved behavior remains explicitly unknown and fail-closed; it does not prevent work on independent supported behavior.

### Stage C — Complete the decision Engine

Use the existing maintained modular Engine as the forward architecture. R508 is a historical/reference baseline, not a reason to rebuild the Engine or keep two competing implementations.

The end-to-end decision pipeline is:

1. Read one current state response and preserve source identity, timestamp, match, viewer and cursor.
2. Normalize the response without losing unknown, missing, null, empty, zero, false, stale or malformed distinctions.
3. Bind the authorized account and verify the current turn/side/alive/permission conditions.
4. Build candidates only from the controlled actor's returned inventory and currently supported rules.
5. Apply legality, cost, target, resource and safety filters before scoring.
6. Forecast immediate and downstream consequences using supported mechanics.
7. Score and rank candidates using tactical objective and calibrated outcome information; represent uncertainty explicitly.
8. Select the best supported action or abstain safely when no candidate is sufficiently grounded.
9. Submit only through the gated browser transport, with a unique request identity and expected match/turn context.
10. Reconcile explicit acceptance/rejection/ambiguous outcome with fresh state and logs; never blind-retry.

Keep adapters, state, rules/mechanics, candidate generation, simulation/forecasting, strategy/scoring, WPR, transport/safety and diagnostics separated by responsibility. Extend an existing module when it owns the behavior; do not build duplicate providers/resolvers.

**Exit for Stage C:** the browser decision kernel can process representative real-source-shaped states, build only supported candidates, produce reproducible rankings, abstain safely, and pass actor/turn/target/cost/unknownness/regression tests. Synthetic behavior is clearly labeled and never described as live verification.

### Stage D — Validate decision quality and WPR

WPR is essential. Evaluate three separate outcomes: action-selection quality (the decision policy, historically called Strategic Move), WPR predictive quality, and improvement from the integrated decision path. Passing one does not imply the others.

**Action selection**
- Scope results to supported modes, classes and action families. Each scored root must contain the complete legal candidate set available from the controlled actor's verified inventory and supported rules. Unknown or incomplete domains fail closed and do not qualify.
- On untouched decision roots, measure top-choice agreement, pairwise ranking, NDCG@k and normalized regret (mean, p95, p99 and worst case) against independently converged references. Where utility-based reference scoring is used, require two independently implemented evaluators. Report legal-candidate coverage and illegal selections separately.
- Compare the policy with named, reproducible baselines on equivalent roots. Historical human actions and winners are not optimal-action labels.

**WPR**
- Define the predicted outcome, prediction time, target population, supported scope and treatment of draws/non-binary outcomes.
- Keep development, model selection, calibration and untouched confirmation data separate by actor, match and shared-root ancestry. Preserve natural prevalence. Shared-root grouping is valid only when the ancestry key and its relationship to the prediction root are established by source-backed semantics; coincident session strings, actor overlap, row adjacency or an inferred join are not proof. Actor- and match-disjoint folds do not substitute for shared-root disjointness when roots can be related.
- The current pinned historical cohort audit in [#272](https://github.com/AEG-1/veyra-model/issues/272) is `not_fit_shared_root_ancestry_unverified`: six actor-connected components remain, the largest contains approximately 99.925% of linked candidates, and there is no untouched confirmation component. Candidate `sessionId` grouping crosses actor components; unioning on it collapses the six components and does not establish common-root identity. Do not fit, score, calibrate or qualify historical WPR on this cohort, and do not cite it as a leak-safe split, unless a new source-backed audit proves root ancestry and a genuinely untouched confirmation partition.
- For current WPR engineering and pilot evaluation, reuse the existing deterministic Engine self-play population and learning/evaluation pipelines (including `training/wpr/engine_selfplay_wpr_population_r419.js`) rather than creating a parallel simulator/framework. Preserve explicit `engine_simulator` source/terminal-outcome labels, exact simulator/policy identity, deterministic seeds and known root-cluster ancestry; assign every member of a shared root cluster to one split. Evaluate 1v1 and 5v5 separately. These results are simulator evidence only, not observed-game qualification, and R419's historical thresholds/matrix are not Plan 07 acceptance criteria.
- Report raw and calibrated Brier score/skill, log loss/skill, fixed and adaptive ECE (declared bins), calibration slope/intercept, reliability diagrams and appropriate discrimination metrics (ROC-AUC and precision-recall where meaningful). Include denominators, sample counts, exclusions, uncertainty and supported mode/class slices.
- Track confidence and abstention. Do not present WPR as reliable outside its validated scope.

**Integrated decision and match quality**
- Compare the actual integrated decision path with named, reproducible baselines on matched supported roots or starting states, using comparable information, rules and compute.
- Report win/draw/loss and relevant tactical outcomes with denominators, uncertainty and subgroup results. Require a practically meaningful improvement fixed before confirmation, with no material supported-scope regression or safety/reliability trade-off.
- Keep simulator results separate from observed-game results; synthetic performance is not live-match verification.

**Qualification**
- Set sample floors and every acceptance threshold across decision-policy, WPR, integrated outcomes and subgroup checks at the most demanding level pilot evidence can defensibly support. Do not relax a criterion merely to secure a pass, or let strength on one metric compensate for failure on another. Freeze scope, baselines, metrics, splits, thresholds and analysis method before untouched confirmation; do not import Plan 06's fixed thresholds or six-cell matrix by default.
- Bind results to exact Engine, policy, WPR, schema, evaluator, simulator/runtime, data and baseline identities. Report training completion, decision-policy qualification, WPR qualification and integrated-quality qualification separately. None implies another or production readiness.

**Exit for Stage D:** reproducible, leak-safe evaluations show whether action selection, WPR and integrated match/decision quality meet preregistered thresholds on untouched data, with explicit scope and limitations. Missing thresholds, insufficient samples or failed metrics mean NOT_QUALIFIED—not an assumed pass. They do not stop independent work elsewhere.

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

The operating model supports a coordinating Tech Lead and a variable number of cross-functional contributors. The Tech Lead is a useful coordination function, not a required project dependency: any available contributor may temporarily coordinate when the lead is absent, and the rest of the team continues without waiting. Contributor count, identity, availability and current ownership are live GitHub state recorded in [Issue #148](https://github.com/AEG-1/veyra-model/issues/148) and the relevant issue/PR; they are not permanent username-to-job assignments.

**The Tech Lead is a force multiplier, not a gate.** The lead keeps the objective and interfaces coherent, helps choose useful next work, challenges incomplete results, resolves overlap and integrates work. The lead can also take implementation work directly. Routine task starts, ordinary technical decisions and independent work do not wait for the Tech Lead.

**No person is a project dependency.** If the Tech Lead is unavailable, any available contributor may temporarily coordinate #148 and keep dispatch/handoffs moving; workers continue without waiting for a replacement. If a worker is unavailable, others continue independent work and may take over the needed deliverable from its last published branch, commit or artifact. When the absence is known, do not wait for acknowledgement. When availability is uncertain and a task is genuinely waiting on that person, make one clear handoff request and proceed from published state rather than waiting indefinitely. Announce the takeover, update live ownership where useful, preserve the original branch and do not rely on private or uncommitted context. Returning contributors resume from current GitHub state.

For each deliverable, keep one primary owner and one canonical branch/PR. Other contributors may review, investigate or take a distinct implementation/test slice. Before touching the same paths, agree on the division of work. A blocked deliverable does not block its independent siblings.

## 5. Work execution rules — no task avoidance

### Starting assignments are not permanent roles or the full backlog

The starting threads in §3 and the immediate focus in §11 are starting assignments only. They are not exclusive silos, permanent job descriptions, or the complete list of product work. A worker does not stop, wait for reassignment, or declare their role finished when the starting ticket closes. The Tech Lead may also take or hand off any engineering slice. Anyone may continue into another unowned area when that is the best use of capacity.

### Definition of done

A deliverable is done only against its own acceptance criteria and the applicable requirements in §§1–2 and §10:

- **Code/product work:** intended behavior is implemented in the maintained path; focused positive, negative, boundary and relevant regression tests cover it; relevant exact-head checks pass; limitations are stated; and the PR is merged before the change is called shipped. A report, open PR, green preflight or issue closure alone is not completion.
- **Historical/data work:** exact existing input/artifact identity and code head are recorded; a reproducible query/script produces a real-data result with denominators/row counts; outputs are aggregate-only and privacy-safe; unknowns and limitations are stated. Synthetic tests do not complete a real-data claim.
- **Current-client capture:** only a positive receipt from the currently approved workflow satisfies a current-client evidence claim. A pre-auth 403/no-form receipt is a blocker record, not successful capture. No permission or route expansion is implied.
- **WPR/decision quality:** reproducible leak-safe evaluation, appropriate holdouts, named baselines, sample sizes, uncertainty and calibration/decision metrics are required for qualification; a model fit or synthetic score alone is not enough.
- **Blocked work:** block only the exact dependent claim. Record the missing fact, one sanitized reproduction, next permitted alternative and independent work continuing. Do not mark the whole lane blocked or finished.

Independent review is required only where the Plan, risk or protected integration explicitly requires it. Record the reviewed head/artifact. Do not turn routine edits into another approval ceremony. The project itself is complete only when every applicable §10 item is satisfied.

### What happens after a deliverable is done

After each accepted deliverable—or when one subtask is blocked—repeat this short loop:

1. Look at unchecked items in §10 and the relevant Stage A–F requirements. Preserve the full product finish line; do not invent goals or shrink it.
2. Check current #148 and only the relevant active issue/PR, branch head, checks and artifacts. Avoid broad branch archaeology, rereading old comment chains or re-verifying unrelated work.
3. Pick the highest-impact requirement that is **unfulfilled, unowned and actionable now**. Prefer work that uses existing code/data and advances the release path. A live-capture blocker does not outrank independent Engine, WPR, adapter, test or analysis work that can move.
4. Continue in the existing canonical thread when it fits. Add a concise #148 entry only if the slice has no visible owner/thread; create a new issue only for genuinely distinct work needing its own history.
5. Implement a coherent slice, run its relevant checks once after the batch settles, publish the concrete result/handoff, and repeat.

If the next task is not obvious, do a targeted gap check against §10 and the relevant existing implementation/tests. Do not build another board, status system, registry, prompt set or workflow just to create activity.

Every substantial piece of work must end in a concrete result: merged code, reproducible analysis, tested fix, usable source/evidence artifact or a precisely documented external blocker with the next permitted action.

Research must connect to implementation when implementation is the requested outcome: land the change, test, contract/mechanics update or evidence artifact, or state the exact unresolved dependency. Keep routine execution procedure in `AGENTS.md` and `CONTRIBUTING.md`; this Plan remains focused on product outcomes, required evidence, boundaries and acceptance.

## 6. Repository and automation discipline — protect engineering time

The repository exists to build VEYRA. Repository maintenance is supporting work, not the product.

### Work that is prohibited as a substitute for delivery

- Status-only, hash-only, manifest-only or wording-only commits/PRs with no implementation, evidence or required correction.
- Repeating a successful workflow, privacy scan, conversion, lineage run or build against unchanged inputs merely to produce a newer run ID.
- Hashing `PLAN.md`, README, status text, issue bodies, comments or ordinary documentation on every commit.
- Re-copying the same status into multiple files, issues and PRs. `work/STATUS.md` is one short snapshot; task threads carry actual progress.
- New branches, tickets, snapshots or checklists that do not represent a distinct deliverable.
- Running the full Engine build/test suite for a docs-only, status-only or comment-only change.
- Running full-corpus conversion/privacy/lineage/publication workflows just because a PR was opened.
- Treating Actions activity, commit count, checks count or hash count as progress toward product completion.

### Repository structure and failure containment — make faults visible, bounded and recoverable

"Nothing can go wrong" is not an honest engineering guarantee. The required outcome is that mistakes, missing evidence, new data shapes, failed jobs and runtime/network faults are **detected, isolated, fail closed and recoverable**, rather than silently corrupting decisions or blocking the entire project.

- Map the existing repository into canonical responsibilities: product/plan authority, current source and adapters, mechanic data/rules, decision Engine, browser/runtime safety, historical evidence tooling, tests, build/release outputs and historical archives. Keep one authoritative source for each behavior or dataset.
- Audit the current tree for duplicate/competing providers, superseded versioned files, dead code, stale instructions, repeated datasets, orphan tests and generated outputs committed unnecessarily. For each candidate, prove references/consumers and behavior before merging, deprecating, archiving or deleting it. Preserve provenance and historical receipts; never mass-delete by filename pattern or age.
- Maintain a clear dependency direction: adapters normalize inputs; the canonical contract defines semantics; rules/mechanics implement those semantics; candidate generation and forecasting consume them; strategy scores; transport/safety alone submits. Avoid circular dependencies and duplicate rule resolvers.
- Keep machine-readable registries for modules, data sources, mechanics coverage and built artifacts where each registry has a distinct purpose. Registries must describe real content; do not add a registry solely to hash a plan, a status note or comments.
- Make data transforms loss-detecting: record input identity, source schema/version, input/output row and partition counts, rejected/malformed counts and deterministic aggregate identity. Unknown fields and new enum/signature values must be surfaced, not silently dropped or coerced.
- Choose the simplest reliable run shape from measured runtime, memory and recovery needs. Partition only when a clean boundary preserves joins and denominators and materially improves throughput or restartability; do not shard merely to meet an arbitrary timeout target or create more orchestration than the split saves. A single long-running job is acceptable when it is the most efficient correct path. Persist outputs so completed work is reused and only failed work is retried.
- Keep network and action paths bounded and idempotent. Distinguish timeout-before-send, timeout-after-send and confirmed rejection; reconcile fresh state before any retry. Test stale state, duplicate requests, disconnect/reconnect, partial response, malformed payload and unavailable dependencies.
- Make builds reproducible from pinned dependencies/lockfiles and source inputs. Generated outputs must be rebuildable and checked against their manifest; do not hand-edit generated bundles.
- Require module contract tests and end-to-end regression tests across relevant boundaries. Tests must prove unknown/malformed inputs fail closed and that one broken module/partition cannot corrupt unrelated results.
- Keep cleanup incremental and behavior-preserving. Archive superseded research as history only when useful, delete only proven-unused duplicates, and preserve a clear migration note when an interface or canonical file moves.
- Release safety remains layered: exact-package verification, owner-account/own-turn/permission tests, kill switch, known-good rollback artifact and explicit owner activation decision.

### Required CI policy

1. **Always-on preflight is lightweight.** It checks repository structure and essential manifest/schema validity. It does not hash the Plan, recompute immutable data identities or build the Engine.
2. **Engine tests are change-aware.** Run source-integrity verification, deterministic builds and relevant smoke/regression tests when Engine source, data, build registry, package configuration or relevant tests change. For documentation-only changes, keep only the lightweight required preflight; the heavy Engine job must be skipped successfully.
3. **Legacy R508 tests are conditional.** Run only if the legacy R508 source or its own tests change. Do not run a 90-minute legacy suite when the source is absent or untouched.
4. **Privacy/lineage synthetic tests are path-scoped.** Run when the auditor, verifier, their workflow or their tests change—not for ordinary Plan/README/status/Engine docs edits.
5. **Full-data jobs run only for a new or changed data-processing implementation or a deliberately new data artifact.** Reuse existing verified artifacts and receipts when inputs and tools are unchanged.
6. **Selective retries only.** Never rerun successful siblings to retry one failed job. Retry only the failed job/partition after correcting or understanding the cause.
7. **No duplicate dispatch.** Before manual dispatch, check whether the same exact input/head already has a successful canonical run/receipt. If it does, use it; do not spend compute to create another identical receipt.
8. **Deliberate full-corpus dispatch.** Keep focused synthetic/unit tests automatic on relevant PR and push changes. Run the expensive pinned full-corpus analysis only by an explicit `workflow_dispatch` against the exact settled code ref, once per changed analysis implementation/input; do not launch it automatically on every PR opened/ready/synchronize event or on test-only changes. The dispatch record must identify the ref, pinned input artifact, output receipt and row/coverage denominators. Reuse an accepted exact-head receipt when code and input are unchanged.
9. **Receipt-first post-processing.** When a new script only summarizes or crosswalks an already accepted sanitized JSON/aggregate receipt, consume that exact artifact directly. Do not download or scan the full Parquet corpus again merely to regenerate the same upstream receipt. Record the artifact ID/hash and the derived output identity; run full-corpus processing only when the upstream transform changes or a deliberately new source artifact is introduced.
10. **Terminal external blocks and cancellation.** Treat an upstream 403, CAPTCHA, no-form response, explicit denial or blocked redirect as terminal for that unchanged request: preserve the minimized diagnostic, stop dependent work and do not blind-retry or dispatch another identical run. Before cancelling Actions, inspect the run and job states. Cancel only still-running jobs that strictly depend on the unavailable output and cannot produce an independent result; leave independent siblings and completed evidence intact. Never cancel a runner merely to clear old activity from the UI.
11. **Exact-head evidence once.** Run the relevant suite after code changes settle. Do not rerun unchanged green checks just to refresh a timestamp or status.
12. **Preserve the actual protection policy.** Keep the live `main` ruleset and its required status checks; do not bypass or weaken them to save time. The ruleset currently requires a PR and `Repository preflight` plus `R508 modular integrity, builds and smoke tests`, with **zero required approving reviews**. Do not impose a blanket approval or Tech Lead sign-off on every PR/commit. Obtain independent review only where a specific Plan acceptance criterion or material risk requires it (including the one-time Plan review in §9 and independent evidence/mechanics cross-review in §3). Keep irrelevant heavy jobs skipped rather than removing required integrity checks.
13. **Real-data evidence.** A deliverable whose purpose is analysis of an existing artifact must include an actual artifact-backed result on its exact code head: a full run or a deterministic bounded real-data partition. Synthetic fixtures alone are not corpus validation. Run the full aggregate once after the implementation/partitions settle, then reuse it while inputs remain unchanged.
14. **Skip semantics.** A skipped job is not a pass. State whether it is `NOT_APPLICABLE` because inputs were unchanged, `NOT_RUN`, or `BLOCKED`; never present a skipped Parquet/capture job as completed evidence.

### Push, PR and review flow

- Push coherent commits to the canonical feature branch when the account has permission. Do not push directly to protected `main`; integrate through a PR.
- The main ruleset inspected on 2026-12-07 requires a PR and the `Repository preflight` plus `R508 modular integrity, builds and smoke tests` checks. Its configured approving-review count is **zero**; it does not require one approval per commit, code-owner approval or last-push approval. The extra-approval rule is scoped to unattributed Copilot changes, not a general approval gate.
- Do not wait for the Tech Lead to approve routine feature-branch commits. Request substantive peer review at a coherent deliverable boundary when risk or the Plan requires it. Any independent review explicitly required by acceptance criteria still applies.
- New commits dismiss stale reviews under the current ruleset. Batch related work before requesting final review; avoid changing an already-reviewed diff unless fixing a real issue.
- If a feature-branch push is rejected, inspect the exact error and distinguish account permission, branch protection and workflow approval. Do not retry blindly, push to `main`, or turn an unexplained rejection into a project-wide blocker.

### Hash and identity policy

Hashes are required only where they establish meaningful identity: imported source/data, module registry integrity, reproducible build outputs, sanitized evidence artifacts and final release packages. Compute a digest when that content is first pinned or changes; reuse the existing digest for the same bytes. Never create a hash-only commit or make the Plan's text digest a prerequisite for every build. The Plan is controlled by review and owner change authority, not a rolling checksum.

### Status and PR policy

- Keep `work/STATUS.md` short: current milestone, genuine blockers, next concrete actions. Update only after a substantive milestone.
- Put technical details and evidence in the canonical task thread or a durable output file, not in repeated sync PRs.
- One coherent PR per integrated deliverable where practical. No duplicate plan/status PRs and no serial hash-sync PRs.
- A PR description states product outcome, changed behavior, exact validation run(s), remaining limitations and the next integration step. It does not reproduce the entire activity history.

## 7. Machine execution rules — never apply them to people

GitHub Actions timeouts, matrix partitions, concurrency settings and retry policies govern machine jobs only. They do **not** limit an agent's time, research duration, scope, autonomy, collaboration or continuous participation.

- Use independent jobs and `max-parallel: 5`, `fail-fast: false`, deterministic artifacts and selective retry where the work naturally benefits from parallel execution; do not build a matrix or framework when one job is simpler.
- Prefer jobs of 15 minutes or less when a correct, natural partition makes that efficient. This is a tuning target, not a hard limit: keep a longer job—including a multi-hour job—when splitting adds overhead, duplicates scans or risks breaking semantic joins. Agent work continues while it runs.
- Treat a running job as pending evidence, never as a team-wide hold. Start it once for a real code/input change, continue independent work, and inspect its result at completion or a concrete failure; reuse successful artifacts and retry only affected work.
- Credentialed source capture remains a separate workflow and can run concurrently with Parquet analysis. Do not combine conversion, privacy scans, capture, lineage, analysis and publication into one monolithic workflow.

## 8. Blocker and escalation policy

A blocker is real only when a specific necessary input, permission, source or safety condition is unavailable—not because a task is unfamiliar, a previous phase label says "deferred", a reviewer has not commented on an unrelated thread, or another agent has not completed their work.

When blocked:
1. Record one concise sanitized reproduction and the exact missing fact.
2. Identify whether the issue affects only one subtask or the whole product.
3. Continue independent implementation, analysis, tests and cross-agent assistance immediately.
4. Try a materially different permitted source/approach when reasonable. Do not repeat an unchanged blocked request.
5. Escalate only for a genuine new product decision, missing owner-controlled access, or safety/release authorization.

No old Plan 06/Plan 07 phase language, stale comment, archived PR, worker preference or ticket assignment may be used to invent a new stop condition.

## 9. Decision rights and plan lock

- The owner-approved product decisions in [the product charter](docs/PRODUCT_CHARTER.md) are fixed by this plan: browser userscript, owner account/own turn, broad solo/team scope, autonomous own-turn decisions, WPR as essential, and modular Engine as the forward architecture.
- The team is delegated routine technical execution: architecture within the approved direction, implementation sequencing, tests, review requests, cross-agent work allocation, bug fixes, research methods and integration. Do not ask the owner to choose routine engineering details.
- Only the owner changes the product objective, controlled actor/permission boundary, scope of live authorization, release activation or this locked plan's required outcomes.
- The team may improve implementation details and propose a plan amendment, but may not silently change the finish line, remove a required product capability or add new owner-only task gates.
- Any change to this locked plan must be an explicit owner-directed amendment in one reviewed PR. Comments, issue edits, worker branches, status files and stale docs do not amend it.
- Before PR #255 is merged, the independent plan review must explicitly verify this **one-time freeze-readiness checklist**:
  1. **Standing objective:** the installable autonomous own-turn product, WPR, measurable decision quality, safety and release requirements are concrete; no task/phase can dilute them.
  2. **Parallel execution:** independent work proceeds without artificial phase waits, while available contributors use live ownership in #148 and shared engineering work is picked up according to evidence and capacity.
  3. **Worker continuity:** #148 is the single dispatch point; any worker can claim when the Tech Lead is unavailable, and work continues from published state when any person is absent. Cross-team contribution remains open.
  4. **Lead accountability:** AEG-1 coordinates, reviews, redirects and can implement directly, but is not a task-start gate or a single point of failure. Deliverables are judged by real outputs, tests and evidence.
  5. **Evidence/mechanics:** all available data/source families are enumerated; observed paths/signatures require 100% accounting; supported mechanics require evidence-to-contract-to-code-to-test traceability; hidden/unobserved behavior remains unknown and fails closed.
  6. **Repository cleanup:** one canonical source per behavior, traceable consumers, no unexplained active files or contradictory instructions, safe duplicate/dead-code handling, reproducible generated outputs and provenance-preserving archives are acceptance requirements.
  7. **Resilience/automation:** long analyses use the simplest correct run shape, with deterministic partitions when measured need and semantic boundaries justify them; successful work is reused, failures are isolated and only affected work is retried; privacy and actor/turn/permission boundaries remain intact; CI is change-aware and avoids repeat work.
  8. **Final convergence:** the exact release candidate must meet every §10 criterion, and production activation remains owner-authorized only.
  9. **Document consistency:** PLAN.md, AGENTS.md, README.md, work status and #148 point to the same simple operating model; stale predecessor instructions are historical only.
  10. **Change authority:** after the lock, only an explicit owner-initiated, reviewed amendment can alter product outcomes, safety boundaries or acceptance criteria.
- Reviewers must state that this checklist passes or identify the exact unmet item and location. Resolve any genuine contradiction in this same PR; do not create a chain of plan revisions. Once the checklist, independent review and required checks pass, merge and freeze the plan rather than continuing to polish process documents.
- Once this PR passes that review, its required checks and protected-main merge, **freeze the operating plan in place**. No periodic rewrites, phase renumbering, goal softening, alternative roadmaps or process churn. Improve the product, tests, repository structure and automation under the plan; do not keep redesigning the plan as a way to avoid execution.
- The standing product objective has no artificial expiry. It remains active across workers, sessions and long periods until the full final acceptance checklist is met. A milestone, report, issue closure, PR merge, passing workflow or worker preference cannot reduce the finish line or be called product completion.
- After the freeze, only an explicit owner-initiated amendment in one reviewed PR may change required product outcomes, safety boundaries or acceptance criteria. Every amendment must explain why it is necessary, which acceptance criteria change, and how it affects quality, safety and release. No worker may self-authorize a scope reduction.
- Keep historical Plan 06 and predecessor Plan 07 text in the archive as history only. Do not resurrect their sequencing, thresholds or approvals unless the owner explicitly amends this plan.

## 10. Final acceptance checklist

The project is complete only when all of these are true:

- [ ] Current external client scripts and sanitized current API/state shapes are captured and versioned, or an explicit owner-approved alternative source is documented with equivalent provenance.
- [ ] Historical logs/matches/turns/raw/misc analysis is complete enough to support mechanics implementation, reproducible and privacy-safe.
- [ ] Canonical state/action/mechanics contract distinguishes observed facts from inference and unknowns, and the exhaustive mechanics census accounts for every mechanic-bearing path and distinct signature in all enumerated available source/data families with no silent omissions.
- [ ] Every mechanic marked supported is traceable to corroborated contract semantics, a maintained Engine implementation path, and positive/negative/boundary/interaction tests; all unresolved or unsupported mechanics remain explicit and fail closed.
- [ ] The modular Engine consumes current supported state and generates only supported legal candidates.
- [ ] The browser userscript is installable on the actual game pages.
- [ ] Solo/team and all currently supported classes/action families have explicit coverage status; unsupported cases fail closed.
- [ ] Autonomous decisions are limited to the pinned owner account on its fresh turn; team controls verify leader and server permission.
- [ ] Submission, idempotency, response classification, reconciliation, retry behavior, kill switch and rollback are tested.
- [ ] **Decision-policy quality:** on untouched roots, the complete supported legal-action set is ranked against converged references; top-choice agreement, pairwise ranking, NDCG@k, normalized regret and legality meet preregistered thresholds against named baselines.
- [ ] **WPR quality:** raw and calibrated predictions meet preregistered Brier/skill, log-loss/skill, fixed/adaptive ECE, calibration, reliability and discrimination thresholds on leak-safe untouched data, with adequate samples, natural prevalence, uncertainty and supported subgroup results.
- [ ] **Integrated improvement:** the actual decision path improves match/tactical outcomes over reproducible baselines on matched supported scenarios, with statistical support and no material subgroup regression or safety/reliability trade-off.
- [ ] **Qualification evidence:** scope, sample floors, baselines, metrics and thresholds were frozen before confirmation; results are reproducible and tied to exact artifacts. Training, decision-policy, WPR and integrated-quality claims are separate and do not imply production readiness.
- [ ] Exact release package, version, provenance, install/update instructions and rollback artifact are ready.
- [ ] Repository structure and cleanup audit is complete: every active source/data/test/workflow/build file has a documented purpose and consumer; duplicate authoritative implementations are resolved; proven-unused files are removed or archived with provenance; stale contradictory instructions are retired; generated outputs are reproducible; intentional history is clearly separated.
- [ ] All relevant code checks pass at the exact release candidate; no irrelevant full workflows were run.
- [ ] Owner explicitly authorizes production activation; no synthetic/CI success is misrepresented as live acceptance.

Until these conditions are met, the project remains in progress. Do not relabel an incomplete product as complete because a work package, report, PR or phase has closed.

## 11. Initial execution focus (not permanent assignments or a stop condition)

Current priorities and ownership live in #148 and each deliverable's canonical issue/PR; this section does not duplicate that changing queue. The starting threads in §3 are orientation only, not exclusive roles, limits or completion gates. Continue through §5 and the full §10 product finish line.
