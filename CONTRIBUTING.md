# Contributing to VEYRA

## Authority

The active requirements are defined only by [`PLAN.md`](PLAN.md) (VEYRA Operating Plan 06, LOCKED). Do not change its thresholds, evidence tiers, population definitions, acceptance criteria or release controls unless the user explicitly authorizes an unlock or controlled successor plan. Any authorized change must precede confirmatory evaluation; never change thresholds after observing results.

R508 is the current cumulative Engine candidate. Its 74-module source tree is merged on `main`; GitHub Actions has passed source integrity, all three deterministic builds, generated-output hashes and the modular smoke/equivalence suite, including the Phase 1 inventory-provenance guard. Do not create or maintain parallel cumulative Engines.

## Execution priority and conflict resolution

1. Root `PLAN.md`, especially Section 6, is the sole authority for phase order, requirements and acceptance.
2. `work/STATUS.md` records the current active deliverable and next implementation step. `work/CURRENT_ENGINE.json` is its machine-readable identity/status companion.
3. Other documents are scoped references, not independent backlogs. An issue/comment or a source-contract document must not override the Plan or current status. When they conflict, correct the reference/issue; do not silently change the Plan.

**Current design focus: Plan 06 Sections 4–5 — Product Architecture and Gate Map.** Tier 0 evidence generation/admission, Tier 1 sensitivity research and Tier 2 alternative-mechanics research are **[SKIPPED — DEFERRED RESEARCH]** for the present work cycle only. Their definitions, permitted-use boundaries and qualification criteria remain unchanged. Gate B Stage 1 and Stage 2 remain defined and are not independently marked skipped. Section 6 Phases 1 and 2 remain defined and unchanged. Use `work/STATUS.md` for the active design deliverable and the next handoff.

When Section 6 implementation resumes, Plan 06 §2.10 still applies: synthetic work does not wait for captures. Use fixed canonical rules, complete known synthetic state and native reducers/schedulers. Label incomplete rows as `conditional`, `synthetic-assumption-only` or `unresolved`; never promote reference data or an assumption to Tier 0.

The client API/HAR/source contract is deferred reference material for later adapter hardening and Gate D. Do not make live captures, authentic live-player identity, or opening the pinned dataset a prerequisite for Phase 1. Plan 06 places Gate D after Gate P and explicitly says not to open the pinned dataset before Gate D.

## Non-negotiable engineering rules

1. Maintain one integrated cumulative Engine. Do not create a competing production Engine or disconnected runtime implementation.
2. Inspect the exact current Engine, canonical rule/reducer/provider path, source contract and tests before changing behavior.
3. Prefer native rules, state, providers, reducers and schedulers. Do not introduce duplicate mechanics resolvers for behavior the Engine already owns.
4. Preserve Tier 0 canonical evidence, Tier 1 labelled synthetic assumptions and Tier 2 alternative-mechanics hypotheses as separate evidence classes.
5. Unknown is not zero, false, null or an empty collection. Quarantine only the affected action/field/envelope and continue independent work.
6. Never use historical human choices or winners as optimal-action labels.
7. Keep Strategic Move selection separate from WPR outcome prediction.
8. Keep live action submission and activation hard-locked. A green test suite or production-ready package is not release authorization.
9. Every change must advance an implementation, qualification, production-readiness or evidence deliverable. Cosmetic-only changes do not satisfy Plan 06's forward-progress rule.
10. Do not claim that a fixture, smoke test or synthetic result proves live-source behavior or final-engine qualification.

## Research and artifact lifecycle

- `research/` is not a general-purpose dumping ground. Keep a research-named module only while it is referenced by the module registry/build graph, a test, or an active issue with a concrete next acceptance test.
- When an experimental implementation becomes the canonical implementation, integrate it into the appropriate `src/`, `runtime/` or `training/` domain. Update imports, registry entries, hashes and tests in the same change; do not keep two live copies of the same implementation.
- Remove a research module only after a repository-wide consumer/dependency scan and regression tests prove it is redundant. Its historical evidence may be retained separately by hash; do not keep obsolete code in the active build just for a revision diary.
- Do not commit one-file-per-run research notes, numbered audit diaries, raw capture dumps, large matrices, generated datasets, checkpoints, duplicate plans, upload instructions or full training/WPR receipt archives. Put active blockers and decisions in the relevant GitHub issue; retain only compact manifests/checksums needed to reproduce the current acceptance result.
- Generated `dist/` outputs are rebuilt by scripts and must not be hand-edited or committed. Large immutable evidence packages remain separate from runtime source; record their identity in the current manifest or an issue when needed.
- Keep `work/` to exactly two current files: `STATUS.md` and `CURRENT_ENGINE.json`. Update them in place; never create a run-numbered work log.
- Use one focused work branch per deliverable. After a change is merged, close or remove superseded branches when the repository maintainer can do so; do not use old branches as a second workspace.

## Parallel worker coordination

The repository has one maintainer-led execution queue. Parallelism is for independent deliverables, not parallel copies of the same work.

1. **Check before branching.** Before creating a branch, read Plan 06, this file, `work/STATUS.md`, relevant open issues and open PRs. Confirm that the exact deliverable is active, not deferred, already owned, superseded or covered by another PR. The queue owner records one accountable worker/branch per deliverable.
2. **One branch, one reviewable outcome.** Use `work/<issue-or-plan-step>-<short-scope>`. Keep one coherent Plan-mapped deliverable per branch. Do not create branches for individual files, tests, run numbers or speculative follow-ups. Do not push to another worker's branch or take over its commits without an explicit handoff.
3. **Base and stacking.** Base on current `main` by default. Stack on another work branch only when a concrete prerequisite makes an independent diff impossible; name the prerequisite PR and exact merge order in the PR body. Keep stacks short and linear. Do not stack unrelated work or create competing integration PRs for the same deliverable. Once a prerequisite merges, retarget/rebase the dependent work to `main` and verify its diff contains only its own change.
4. **No branch-specific governance debris.** All workers follow this file and the shared PR template. Do not add duplicate plans, branch-specific cleanup guides, progress diaries, run-numbered status files, copied receipts or extra `work/` files. Put review discussion in the PR, current handoff in `work/STATUS.md`, and durable requirements in Plan 06 only through an explicitly authorized plan change.
5. **Required PR description.** State the exact Plan 06 section/requirement, objective, included and excluded scope, observable acceptance criteria, affected files/interfaces, branch dependency, verification commands and results at the exact head SHA, and any remaining gaps. List exact CI run URLs; do not cite an earlier green commit as validation of a newer head.
6. **Review and merge discipline.** The queue owner checks scope, architecture, tests, artifact hashes, source registry/checksum synchronization, status accuracy and release/evidence claims. A change is not complete until current-head CI passes all applicable jobs and the review finds no unresolved blocker. Close superseded PRs as superseded, not as completed work. Remove merged/superseded branches when permissions allow; never delete a branch still used by an open dependent PR.
7. **Priority lock.** Current scheduling is Plan 06 §§4–5. Tier 0, Tier 1 and Tier 2 evidence work are deferred. Do not start new Phase 1 evidence audits, WPR model fitting/calibration, pinned-dataset access, live captures or Gate D work under the guise of parallel progress. Do not weaken gates, thresholds, evidence requirements or production locks.

## Required change workflow

- Map the change to a Plan 06 requirement and state its acceptance test before implementation.
- Work on a focused branch. Keep the one cumulative Engine identity traceable; do not retain obsolete working branches or duplicate version snapshots as project artifacts.
- Add positive, negative, boundary, adversarial and regression tests for changed behavior.
- Validate source integrity; build every affected target; run smoke, syntax and relevant fast/slow suites. Record incomplete or skipped checks explicitly.
- Preserve reproducible root/action/roster/seed/policy/simulator/assumption hashes and complete terminal receipts for synthetic work.
- Verify exact Engine, model, evaluator, configuration and package hashes before a handoff.

## Sensitive data and generated artifacts

Never commit raw HAR files, browser profiles, session cookies, authorization headers, personal access tokens or unredacted response captures. HAR files can contain active credentials. Use the approved local source-admission workflow only at the Plan 06 stage that authorizes it (Gate D follows Gate P); commit only sanitized manifests, derived evidence permitted by Plan 06, and integrity receipts. This security rule does not block Phase 1 offline synthetic work. Do not commit generated training datasets, checkpoints or model artifacts unless their storage and retention have been explicitly approved.

## Pull request checklist

- [ ] The change maps to a named Plan 06 requirement.
- [ ] The exact cumulative Engine baseline and relevant source identities are pinned.
- [ ] No canonical mechanic was inferred from a synthetic assumption or UI-only signal.
- [ ] The appropriate tests and syntax check pass; unrun checks are clearly identified.
- [ ] Production action submission remains hard-locked.
- [ ] Evidence claims are supported by immutable manifests and hashes.
- [ ] No secrets, raw HAR files or private captures are included.
- [ ] No duplicate Engine, obsolete plan copy or non-essential historical run report is added.
