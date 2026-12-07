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

## 3. The route from current repository to finished product

The work is organized as **independent parallel delivery streams that converge at integration**, not a phase gate or a chain of permission handoffs. The A–F headings below describe capabilities and acceptance outcomes; their order is not a start order. Every stream starts immediately from the strongest available evidence and continues while other streams are running. Only a concrete technical or safety dependency may block the affected subtask; it never blocks unrelated work.

### Mandatory parallel-execution contract — no serial critical path

This contract overrides any wording elsewhere that could be read as "finish A before starting B." **All streams below are active together from the start and remain active throughout the project.** No agent waits for a different stream, a report, a capture, a review, an issue assignment or a phase label before doing independent useful work.

| Concurrent stream | Starts immediately with | Continues into |
|---|---|---|
| Current-client capture and source interpretation | Existing capture workflow, known endpoints, permitted source paths and source-contract code | Authenticated lobby/battle capture, source/API interpretation, adapter corrections and current-client regression fixtures |
| Historical corpus census | Pinned Parquet artifact and existing converters/receipts | Independently partitioned matches, logs, turns, raw and misc profiling; event/mechanic discovery; reproducible aggregate outputs |
| Mechanics coverage and rules verification | Existing skill book, riders, cost references, resource-readiness datasets, action catalog, effects/rules code, tests and historical observations | Exhaustive source/data signature inventory, cross-source reconciliation, coverage registry, mechanic-specific code and tests |
| Engine completion and defect removal | Existing modular Engine, fixtures, module registry and all already-supported evidence | Candidate generation, legality, targeting, consequence simulation, scoring, uncertainty, abstention and runtime correctness |
| WPR and decision evaluation | Existing models/features, available labeled historical outcomes and baseline/evaluation code | Pilot analysis, leakage-safe split design, calibration, strong baselines, confirmatory evaluation and subgroup limits |
| Browser product and reliability | Existing userscript/UI, adapter/transport/safety modules and controlled fixtures | Installable package, account/turn/permission binding, asynchronous resilience, reconciliation, diagnostics, kill switch and rollback |
| Repository architecture and automation | Existing tree, dependency graph, workflows, manifests, scripts and test suite | Duplicate/source-of-truth cleanup, deterministic partitioned jobs, failure containment, modular contracts and release reproducibility |

**Parallel work rules**
- Every persistent agent must have a concrete active contribution in progress. Context anchors are not exclusive assignments. Agents may work across streams, take over an unproductive or stalled subtask, review another stream, and contribute code/tests/evidence without waiting for reassignment.
- A slow capture, one missing field, one failed partition, one reviewer or one agent must never become the project-wide critical path. Isolate the exact dependent feature, record its gap, and keep every independent stream moving.
- Start mechanics discovery, data census, Engine audits/fixes, test harness work, baseline/WPR analysis, browser integration scaffolding and repository cleanup now. Do not wait for a "complete" data dictionary or client capture to improve code whose behavior is already grounded in existing evidence.
- Use explicit contracts between streams: each handoff carries source/artifact identity, schema/version, reproducible query or command, evidence class, coverage denominator, output location and unresolved gaps. Consumers may use supported facts and must fail closed on unknown semantics.
- Integrate continuously in small coherent changes. A completed subtask is immediately replaced by the next highest-value gap or cross-stream review. There is no "wait for the next phase" state.
- A failed or incomplete partition does not cancel successful siblings. Merge completed deterministic outputs as they arrive and retry only the failed partition after correcting its cause.
- The only legitimate serial dependencies are narrow and explicit: never submit an action without a verified live actor/turn/permission/request contract; never promote an unverified mechanic to supported behavior; never release before the exact candidate passes the complete release checklist. These boundaries do not stop offline research or unrelated implementation.
- The numbered A–F stages below are **not** a waterfall, timebox or worker queue. Their exit criteria describe what the finished capability must prove. Work on later capabilities may begin before an earlier report is complete, provided the code remains within verified evidence and fail-closed boundaries.

### Stage A — Establish the real client and data evidence

**A1. Current-client capture**
- Complete credentialed capture through the repository's approved capture source using the existing Actions secrets `DEMONICSCANS_LOGIN_USER` and `DEMONICSCANS_LOGIN_PASSWORD`. Do not create a new credential or expose secret values.
- The standard capture includes authenticated lobby **and battle page**. Battle capture is not an optional owner opt-in.
- Retain bounded external `.js`/`.mjs` source assets with stable index, content type, byte count and SHA-256 manifest. Produce endpoint and state/API schema summaries from read-only JSON responses.
- Permit one same-origin sign-in POST; after authentication, only same-origin GET/HEAD. Block gameplay and account/team-setting mutations.
- Do not retain authenticated page HTML, inline scripts, raw state values, request/response headers, cookies, CSRF material, request bodies, HAR or screenshots.
- Remove collaborator actor allowlists, actor/triggering-actor equality gates, one-time handoffs and separate battle-page opt-ins. Normal GitHub write permission and protected-main review are the repository permission model.
- On CAPTCHA, 403 or external redirect, record only sanitized status and stop. Do not bypass, inspect/retain blocked content, guess a destination or repeatedly retry an unchanged route. Investigate a materially different permitted capture path or source; do not call the blocked diagnostic a successful capture.

**A2. Historical corpus research**
- Reuse the existing Parquet bundle `16062205690` from run `47816824681`; do not rerun conversion for unchanged data.
- Complete the match/log analysis in PR #248 and the turns/raw/misc analysis in Issue #252. These are collaborative work threads, not exclusive assignments.
- Produce field/type/presence profiles, turn and actor chronology, match/log joins, roster and viewer perspective, skill/effect lifecycle evidence, resource/cost fields, damage/healing/shield evidence, action/target descriptors, result/outcome coverage and cursor/sequence observations.
- Preserve absent, null, empty, zero, false and malformed as separate states. State denominators and distinguish direct observations from inference.
- Every analysis result must have a useful report, machine-readable aggregate output and reproducible query/script. No raw identifiers, raw rows or private values in public artifacts.

**A3. Evidence integration**
- Reconcile current-client scripts and state schemas against historical observations and the existing Engine.
- Record each important mechanic/field as **observed**, **cross-source corroborated**, **inferred**, **synthetic-only** or **unresolved**.
- For each unresolved item, record the exact product impact and the next permitted experiment or source needed. Do not make the entire project wait on an unrelated unknown.

**Exit for Stage A:** actual source assets and sanitized state/API shape evidence are captured or a precise access blocker and alternative evidence path are recorded; both historical family reports are reproducible; a shared evidence map identifies what the Engine may safely consume. Pre-auth 403/no-form diagnostics alone do not satisfy current-client capture.

### Stage B — Make the game model implementable

Create and maintain one canonical, versioned mechanics/state contract used by the adapter, Engine, tests and evidence reports. It must describe, where evidence supports it:

- Actor, viewer, side, team, turn, alive/dead and leadership semantics.
- State freshness, match identity, event cursor and sequence completeness.
- Supported class/skill/action catalogue, resources, costs and availability.
- Target identity and target restrictions.
- Damage, healing, shields, mitigation, status/effect application, stacking, ownership, duration, tick/expiry and cleanse semantics.
- Action request fields, acceptance/rejection/ambiguous responses and post-action state reconciliation.
- Mode/class/action-family support coverage and explicit unsupported/unknown cases.

Do not create a second catalogue or parallel rules provider without a demonstrated missing capability. Reconcile the existing skill book, browser-client evidence, historical corpus and modular Engine. A skill's presence in a reference catalogue is not proof that it is currently equipped, legal or available to the controlled actor.

**Exit for Stage B:** every implemented action family has explicit input fields, preconditions, cost, target rules, effect/result semantics and evidence classification, plus positive/negative/boundary tests. Unknown families remain visible as unresolved; they are not silently guessed or falsely marked complete.

### Cross-cutting mandatory deliverable — exhaustive mechanics coverage and verification

This is not satisfied by a first-pass data dictionary, a hand-picked list of interesting skills, or a few isolated audit tests. Start it **in parallel immediately** and continue it as new source/data evidence arrives.

**Census boundary:** account for every mechanic-bearing field family and every distinct observed mechanic/action signature in all available evidence:
- Every row/field path in the pinned historical families: matches, logs, turns, raw snapshots and misc/header records.
- Every available current-client script/API/schema capture, page-derived skill descriptor, action request/response descriptor and client-side rule reference.
- Every existing repository source-of-truth input and implementation surface, including data/skill_book.json, data/skill_riders.json, data/skill_cost_reference_2026-11-06.json, all data/nonultimate_*readiness_rules*.json files, action catalogs/resolvers, resource rules, effects, combat math, scheduler/turn rules, transition logic and existing independent-sibling/feature-boundary tests.
- Every distinct class, mode, skill/action family, effect/status, resource/cost, target kind/restriction, trigger, damage/healing/shield/mitigation outcome, stacking/ownership/timing/expiry/cleanse behavior, summon/roster/turn rule and event/result category actually represented by those sources. Expand this list from observed data rather than assuming it is exhaustive in advance.

**Required method and outputs**
1. Perform a complete path/type/presence census, preserving absent, null, empty, zero, false and malformed as different states. For each family report denominators, counts, joins, version/mode/class slices and unknown/unclassified values. Do not silently discard fields or event kinds because they are unfamiliar.
2. Enumerate all distinct mechanic-bearing values/signatures, not just common or already implemented examples. Use independent partitions by data family and/or mechanic domain. Each partition must be reproducible and publish a deterministic sanitized aggregate plus its input identity and coverage counts; one slow/failed partition must not hold back the others.
3. Reconcile historical evidence with current-client source and the existing Engine. Historical frequency, a skill-book row, a spectator event or a simulated result alone does not establish current legality, full semantics or an optimal choice. Preserve viewer perspective and privacy boundaries.
4. Maintain one canonical, versioned mechanics coverage registry/contract at data/mechanics/coverage_registry.json (schema: veyra.mechanics_coverage.v1). This registry maps to existing rule/data files and Engine modules; it must not duplicate their full rule definitions. For each mechanic/signature record: stable non-sensitive key; category and source field/path; mode/class/action scope; observed presence and denominator; preconditions; resource/cost rules; actor/target rules; effect/result semantics; lifecycle/timing/stacking/ownership where relevant; evidence provenance and class; confidence; current Engine module; tests; and status.
5. Assign each entry one honest status: **supported and corroborated**, **observed but semantics incomplete**, **inferred**, **unresolved/not observable**, or **explicitly unsupported**. Record contradictory evidence and version drift instead of choosing a convenient interpretation. A skill reference row does not prove current actor inventory, equip status, readiness, legality or server acceptance.
6. Every mechanic marked supported must map end-to-end to the canonical contract, one maintained implementation path, and positive, negative, boundary and relevant interaction/regression tests. Where semantics are not established, retain the entry as unresolved and make the Engine abstain or exclude it safely.
7. Build automated coverage checks in scripts/verify-mechanics-coverage.js with contract tests in tests/mechanics-coverage-contract.cjs. Every discovered mechanic-bearing field family and unique signature must be mapped to a registry entry or a documented exclusion with a reason. New/unrecognized values must surface as coverage failures or explicit unresolved entries, never disappear into a default branch. Report coverage as a fraction with its denominator; no hand-waved "mostly complete" status.
8. Obtain independent cross-review of the registry against the source/data and of implementation/tests against the registry. A researcher must not self-certify the completeness of their own audit.

**Non-negotiable completion definition:** 100% accounting of the mechanic-bearing paths and distinct signatures actually present in the enumerated available source/data corpus, with every item classified and traceable. 100% implementation-and-test traceability for every mechanic claimed as supported. This does **not** permit claiming knowledge of mechanics absent from all available evidence; genuinely unobserved/hidden behavior remains explicitly unknown and fail-closed. No phase, report, partial skill list or small selected test set can waive this requirement.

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

### Stage D — Deliver and validate WPR and decision quality

WPR is essential, not optional polish. Treat outcome prediction and action selection as related but separately measured capabilities.

- Establish the target population, match modes, class coverage, outcome definition and observation limitations.
- Establish pilot variance and a reproducible baseline before choosing confirmatory thresholds.
- Prevent leakage across actor, match and shared-root ancestry. Use disjoint development, calibration/validation and untouched confirmatory evaluation data.
- Compare raw and calibrated WPR using Brier score, log loss, calibration intercept/slope, reliability diagrams and discrimination. Report sample sizes, denominators, uncertainty and relevant mode/class slices.
- Measure action selection separately using decision/match outcome uplift against strong reproducible baselines on the same scope. Historical human choices are not optimal labels.
- Freeze the confirmatory protocol and thresholds before looking at confirmatory results. Do not weaken thresholds after seeing outcomes.
- Track confidence and abstention. A probability is not authoritative when the state/evidence is outside the validated domain.

**Exit for Stage D:** reproducible WPR fitting/calibration pipeline, leak-safe evaluation, named baselines, a preregistered protocol, results on untouched evaluation data and explicit limits by mode/class/population. No claim of state-of-the-art or global qualification without comparable evidence.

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

Production activation is a distinct owner release decision. Do not enable live programmatic submission or claim readiness solely because unit tests, synthetic runs or a build pass. The exact candidate must first meet all prior exit conditions and the owner must explicitly authorize the release.

After launch, maintain a rolling evidence and defect backlog. Game updates trigger targeted recapture/revalidation of affected contracts, not automatic full-corpus reconversion or every workflow in the repository.

**Project completion means:** an installable userscript, verified current client contract, evidence-backed mechanics coverage, autonomous safe own-turn decision/submission flow, validated WPR, demonstrated decision quality against baselines, exact release package, kill switch/rollback and usable operating instructions.

## 4. Persistent team and collaboration

The project is staffed by persistent research and engineering agents, not people restricted to one ticket.

| Agent | Strongest context | Coordination role |
|---|---|---|
| **WerewuIf** | Historical evidence, match/log analysis and quantitative validation | Coordinates the match/log implementation thread |
| **replithater** | Turn/state data, raw snapshots and mechanics discovery | Coordinates turn/state analysis |
| **dusk-wolf** | Current-client capture, runtime observation and automation | Coordinates capture and workflow reliability |

These are **context anchors, not exclusive ownership, assignments, quotas or permission boundaries**. Every agent may research, implement, test, review, pair, reconcile evidence, integrate or take over any subtask in any area. A lead coordinates a result; the lead is not the only person allowed to work on it and is not an approval gate.

All agents remain active after a task or PR is completed. At each milestone they report the result and next-work need in the #148 dispatch loop. The lead assigns a concrete next deliverable; if the lead is unavailable, the agent claims the highest-priority unclaimed task and announces the claim before starting. An agent blocked on one item is immediately assigned or self-claims independent work. Nobody waits idle for reassignment, but task ownership and acceptance are recorded so work is not duplicated.

Current collaboration anchors:
- [Shared rolling backlog, open questions and evidence index #148](https://github.com/AEG-1/veyra-model/issues/148)
- [Client capture and source research #152](https://github.com/AEG-1/veyra-model/issues/152)
- [Turn/state data and mechanics research #252](https://github.com/AEG-1/veyra-model/issues/252)
- [Actions automation reliability #254](https://github.com/AEG-1/veyra-model/issues/254)
- [Match/log implementation PR #248](https://github.com/AEG-1/veyra-model/pull/248)

These threads organize shared work; they are not separate silos or gates between workstreams.

### Mandatory idle-worker dispatch loop — report, assign, execute

Issue [#148](https://github.com/AEG-1/veyra-model/issues/148) is the single shared dispatch point. Do not create a second task board, status ledger or recurring heartbeat system.

**Dispatch triggers:** an agent must report to #148 when it completes an assigned deliverable, becomes blocked, finishes a review, discovers its next task is waiting on an external dependency, or has no clear next useful task. A worker does not silently go idle, wait for a new chat prompt, or assume a closed issue ends its participation.

**Worker handoff format** — post only on a real handoff, not on a timer:
- State: `READY`, `BLOCKED` or `COMPLETE`.
- Current task: canonical issue/PR, branch and exact head.
- Result: changed paths, artifact/report, reproducible command/query and validation result. For a blocker, include the sanitized reproduction and the exact missing input.
- Next useful work: one concrete proposal with expected deliverable and acceptance check.
- Parallel continuation: what work remains possible now and what alternative is being tried.

**Lead dispatch obligation:** the lead responds with a concrete assignment, not a vague encouragement. Each assignment states:
1. one accountable primary agent;
2. canonical parent issue/PR (use an existing thread unless the work is genuinely independent);
3. exact bounded deliverable and intended output path/artifact;
4. objective acceptance checks, including tests/evidence required;
5. immediate first action and any real dependency;
6. integration destination/branch and reviewer.

The lead records that assignment in the canonical thread and updates GitHub assignees so the owner is visible. One issue/task has one directly accountable primary assignee; collaborators remain free to contribute everywhere. Do not assign every agent to every issue as a substitute for task-level ownership.

**No-response fallback:** if the lead is unavailable or no assignment arrives, a ready agent does not wait. It chooses the highest-priority unclaimed, unblocked task from #148 or an active thread, posts a short claim with its proposed acceptance check, then begins. If two agents claim the same task, they coordinate immediately and split distinct outputs or have one review the other; they do not create competing implementations.

Maintain a compact live queue in #148 with only: task, primary agent, parent thread, acceptance result, state and next handoff. Keep one active primary deliverable and one clear follow-on for each persistent agent where workload permits. Do not manufacture tasks to keep someone busy; if all current tasks are blocked, the lead must identify an independent investigation, test, audit or review from the standing product objective.

**No idle state:** after `COMPLETE`, `READY` or `BLOCKED`, an agent either receives/claims the next task or continues a clearly identified cross-stream contribution. A blocked agent is reassigned to work that does not depend on the blocker. Review waiting, branch conflicts, missing data partitions or a slow capture never justify project-wide idling.

### Lead enforcement and delivery accountability

The lead is accountable for **real product progress**, not for keeping tickets tidy. Leads must actively drive the work, inspect what was actually delivered and challenge avoidance. Do not rubber-stamp activity as progress.

- Keep a ranked set of concrete next deliverables across all parallel streams. Ensure every persistent agent has a useful active task and an obvious next task; when one completes or stalls, immediately redirect that capacity to another unblocked gap or cross-review.
- Review the actual diff, executable tests, query/script, generated aggregate and evidence—not the worker's confidence or status wording. Ask: what changed, what can now be demonstrated, which acceptance criterion moved, and what remains false or unknown?
- Reject status-only updates, hash churn, issue grooming, architecture prose, test plans without executions, preflight-only success, repeated blocker reports, and "waiting for another agent" when independently useful work exists. Return the deliverable with the exact missing implementation/evidence/test and require that work next.
- Challenge claims such as "mechanics complete," "capture complete," "safe," "validated" or "done" against the stated denominators, provenance, edge cases, code and tests. A narrow demonstration cannot stand in for complete coverage.
- A blocker report is not permission to idle. Require the exact sanitized reproduction, missing dependency, alternative path attempted, and active parallel contribution. If the blocker is local to one slice, keep the rest of the stream active.
- When an agent repeats non-delivery or under-scopes a task, the lead must say specifically what failed acceptance, split out a smallest executable next result, pair or take over the work, and invite any other agent to contribute. Do not leave a vague ticket open and hope it improves.
- No agent holds an active task indefinitely by being absent, unresponsive or repeatedly non-delivering. After one clear handoff request, if no substantive output or valid blocker arrives, the lead reassigns the deliverable to another available agent and preserves the context in the canonical thread. A person's inactivity must never block the work.
- Criticism must be direct, evidence-based and about the work/product outcome—not personal attacks. Recognize a useful result, but do not soften an unmet acceptance criterion into a pass.
- Workers report concrete paths/outputs, the exact reproducible command or query, test result and remaining gap. A message saying "I can help," "I reviewed it," "working on it," or "blocked" without an artifact or precise next action is not delivery.
- A task can be marked complete only when its declared acceptance tests and outputs exist. Closing a subtask never closes the larger product obligation or ends the agent's participation.

## 5. Work execution rules — no task avoidance

Every substantial piece of work must end in a concrete result: merged code, reproducible analysis, tested fix, usable source/evidence artifact or a precisely documented external blocker with the next permitted action.

- Start from the product outcome and current evidence. Do not start by creating a new issue, plan, status file, branch or hash ledger.
- Investigate and implement in the existing canonical thread. Open a new issue only for genuinely distinct work that cannot be tracked clearly in #148 or an active implementation thread.
- A report is not a substitute for implementation when implementation is the requested outcome. After research, connect findings to a code change, test, mechanics entry or explicit unresolved dependency.
- A test plan is not a test result. A green preflight is not evidence that the product behavior works. Synthetic tests do not prove live game behavior.
- Do not mark a task complete because a PR was opened, a workflow started, a hash was recorded, documentation was rewritten or a status comment was posted.
- A blocker must state: the exact operation attempted, the sanitized observed result, why the next obvious attempt is not valid, the best alternative being pursued, and which independent work continues. Do not repeatedly report the same blocker without new evidence.
- If a required source is unavailable, try another permitted existing source, code path, artifact, replay, test fixture or cross-agent investigation. Do not invent access, bypass access controls or wait indefinitely.
- When one agent finishes its current deliverable, it selects the next open high-value contribution or helps another agent. Ticket closure is not permission to stop contributing.
- Keep changes coherent and reviewable. Do not fragment one implementation into serial branches/PRs solely to create task boundaries.
- Keep user/owner comments for genuine product decisions, safety issues or missing external authorization. Do not ask the owner to reconfirm instructions already recorded here.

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
- Make every large analysis restartable by deterministic partition. Write immutable per-partition outputs, validate each before combine, preserve successful siblings when one fails, and combine only matching source/schema identities. A rerun must not duplicate counts or mutate an already-published artifact.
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
8. **Exact-head evidence once.** Run the relevant suite after code changes settle. Do not rerun unchanged green checks just to refresh a timestamp or status.
9. **Preserve required protection.** Keep one independent review and the required code checks for protected `main`. Do not weaken branch protection to save time; make irrelevant jobs skip rather than removing real integrity checks.

### Hash and identity policy

Hashes are required only where they establish meaningful identity: imported source/data, module registry integrity, reproducible build outputs, sanitized evidence artifacts and final release packages. Compute a digest when that content is first pinned or changes; reuse the existing digest for the same bytes. Never create a hash-only commit or make the Plan's text digest a prerequisite for every build. The Plan is controlled by review and owner change authority, not a rolling checksum.

### Status and PR policy

- Keep `work/STATUS.md` short: current milestone, genuine blockers, next concrete actions. Update only after a substantive milestone.
- Put technical details and evidence in the canonical task thread or a durable output file, not in repeated sync PRs.
- One coherent PR per integrated deliverable where practical. No duplicate plan/status PRs and no serial hash-sync PRs.
- A PR description states product outcome, changed behavior, exact validation run(s), remaining limitations and the next integration step. It does not reproduce the entire activity history.

## 7. Machine execution rules — never apply them to people

GitHub Actions timeouts, matrix partitions, concurrency settings and retry policies govern machine jobs only. They do **not** limit an agent's time, research duration, scope, autonomy, collaboration or continuous participation.

- Use independent, resumable jobs for batch analysis. Target `max-parallel: 5`, `fail-fast: false`, distinct deterministic artifacts and selective retry.
- Where practical, keep an individual automated job at 15 minutes or less. Split only the machine process; do not split research ownership or make people wait on artificial partitions.
- Credentialed source capture remains a separate workflow and can run concurrently with Parquet analysis.
- Do not combine conversion, privacy scans, capture, lineage, analysis and publication into a single monolithic workflow.
- A completed job is an input for the team's next work, not the end of the workstream.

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
  2. **Parallel execution:** capture, historical census, exhaustive mechanics, Engine, WPR/evaluation, browser integration and repository/automation work can all start immediately; only narrow, evidenced safety/runtime dependencies serialize a specific behavior.
  3. **Worker dispatch:** #148 is the sole dispatch point; READY/BLOCKED/COMPLETE handoffs, a named primary assignee, acceptance-based task assignment, self-claim fallback and reassignment of absent/non-delivering primaries are explicit. Cross-team contribution remains open.
  4. **Lead accountability:** deliverables are judged by diffs, executable tests, reproducible queries and evidence; weak/partial work is returned with a precise next action; repeated non-delivery cannot hold the project.
  5. **Evidence/mechanics:** all available data/source families are enumerated; observed paths/signatures require 100% accounting; supported mechanics require evidence-to-contract-to-code-to-test traceability; hidden/unobserved behavior remains unknown and fails closed.
  6. **Repository cleanup:** one canonical source per behavior, traceable consumers, no unexplained active files or contradictory instructions, safe duplicate/dead-code handling, reproducible generated outputs and provenance-preserving archives are acceptance requirements.
  7. **Resilience/automation:** long analyses are deterministic, partitioned, restartable and selectively retryable; failures are isolated; privacy and actor/turn/permission boundaries remain intact; CI is change-aware and avoids repeat work.
  8. **Final convergence:** the exact release candidate must meet every §10 criterion, and production activation remains owner-authorized only.
  9. **Document consistency:** PLAN.md, CONTRIBUTING.md, README.md, work status and the shared backlog do not contradict the operating rules; stale predecessor instructions are historical only.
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
- [ ] WPR is fitted/calibrated and validated on leak-safe data against named baselines.
- [ ] Decision quality is measured against strong reproducible baselines with uncertainty and subgroup results.
- [ ] Exact release package, version, provenance, install/update instructions and rollback artifact are ready.
- [ ] Repository structure and cleanup audit is complete: every active source/data/test/workflow/build file has a documented purpose and consumer; duplicate authoritative implementations are resolved; proven-unused files are removed or archived with provenance; stale contradictory instructions are retired; generated outputs are reproducible; intentional history is clearly separated.
- [ ] All relevant code checks pass at the exact release candidate; no irrelevant full workflows were run.
- [ ] Owner explicitly authorizes production activation; no synthetic/CI success is misrepresented as live acceptance.

Until these conditions are met, the project remains in progress. Do not relabel an incomplete product as complete because a work package, report, PR or phase has closed.

## 11. Immediate execution order — simultaneous start, continuous convergence

The numbering below is an index of parallel outcomes, **not a sequence**. Start and continue every stream now:
1. **Current-client capture/source:** credentialed lobby + battle capture, real external source assets, sanitized state/API schemas, endpoint/request/response semantics (#152).
2. **Full historical census:** independently partition matches, logs, turns, raw and misc from the pinned artifact; create reproducible aggregates and reconcile their joins/chronology (#248 and #252).
3. **Exhaustive mechanics audit:** enumerate every mechanic-bearing path and distinct signature from historical data, current client, existing data references and Engine code; map all entries to supported / observed-only / inferred / unresolved / unsupported and build automated coverage checks.
4. **Engine implementation:** audit all existing modules and tests, fix real gaps, implement supported mechanics, candidate legality/target/cost/consequence handling, uncertainty and safe abstention.
5. **WPR and decision quality:** begin cohort/baseline/variance/leakage work immediately; progress fitting, calibration and evaluation as suitable data partitions arrive.
6. **Browser integration:** improve the real adapter, installation surface, transport, actor/turn/permission guards, reconciliation, diagnostics, responsiveness and kill switch against existing fixtures and confirmed contracts.
7. **Repository and automation reliability:** audit duplicate/source-of-truth structure; clean safely; split long machine work; make all analyses deterministic, restartable and selectively retryable (#254).

Every stream publishes usable intermediate outputs and consumes compatible results from other streams as soon as available. A missing source, one large partition, one incomplete report or one agent may delay only the exact dependent behavior. It may not stop independent mechanics discovery, existing-code audits, test development, baseline work, integration scaffolding, repo cleanup or other analysis.

The project converges only when the final acceptance checklist is objectively satisfied. A stream or agent never self-declares the whole product finished because its local task, report, PR or phase is closed.
