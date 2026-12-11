# Stage D R557 staged development, selection, calibration and confirmation protocol — decision draft

**Disposition: `DRAFT_NOT_PREREGISTERED`.** This document is a proposal for independent review, not a frozen protocol, pilot report, qualification, or production authorization. No simulator matches, model fitting, calibration fitting, or final-test access are performed by this draft.

**Authority:** [PLAN.md](../PLAN.md), Stage D  
**Coordination:** [Issue #492](https://github.com/AEG-1/veyra-model/issues/492)  
**Technical owner:** [Issue #488](https://github.com/AEG-1/veyra-model/issues/488)  
**Evidence basis:** merged R557 v3 48-root manifest (PR #525, current protected main), merged public-state WPR feature provider (PR #470), merged R550 R511/R514→R173 candidate bridge (PR #509), and the maintained R273/R369/R419 paths. No run outcome or model artifact is implied by these code/contract receipts.
## 0. Match-start token baseline correction

The owner reports from a direct match survey on [#489](https://github.com/AEG-1/veyra-model/issues/489) that every character starts with **40 tokens** and the token balance is capped at **40**. R557 v1/v2 currently synthesize 35–100 starting tokens with a 100-token maximum; those versions are retained unchanged for reproducibility but are not appropriate as match-start baselines under this observation. R557 v3 adds a separate, versioned synthetic match-start policy with `tokens: 40` and `tokensMax: 40` for every generated combatant.

This owner-reported match-start rule is distinct from the rest of the token lifecycle. The match census must still establish skill debit, refunds/gains, free-token procs, cap behavior after gains, and turn/death boundaries, using representative skills and both sides. The sanitized historical receipt does not retain exact numeric balances or a per-action transition trace, so R557 v3 is a corrected synthetic baseline, not a claim that every token transition has been independently observed. Do not freeze Gate 0 until the owner-reported baseline and the broader mechanics census have been reviewed against the permitted match evidence.

## Execution order and one-way data-access gates

The Stage D work is staged. The first permitted development execution has **two separate, conjunctive no-run prerequisites**: the #488 Gate 0 protocol approval and the #489 candidate-domain coverage acceptance. Neither substitutes for the other. Both must pass before a production R557 training root can be materialized. Each later stage still requires its own frozen identity and approval before its partition can be read or generated.

| Stage | Permitted partition and purpose | Entry gate | Current disposition |
|---|---|---|---|
| Gate 0 — training-run protocol approval (#488) | R557 v3 `training` only: the 12 named training seed IDs, projected into the six fixed population×mode cells. | Exact training-only run identity, code/provider/budget bindings and this protocol digest; an eligible independent #488 approval comment must bind the exact identity and protocol SHA. This approves the protocol/identity only; it is not candidate-coverage acceptance. | **DRAFT / NOT AUTHORIZED.** The generated lock remains `draft_pending_issue_488_approval` and `executionAuthorized=false`; #488 approval alone does not authorize root generation. |
| Stage 1 prerequisite — candidate-domain admission (#489) | No R557 partition read or generation; review the source-referenced candidate-coverage receipt and its immutable bindings only. | A separate, independently accepted #489 receipt bound to the same exact Stage D identity/protocol, R557.3 generator/manifest, legal-action provider/config/source, declared training domain/skill scope, all six cells and per-cell dispositions. Only `supported_complete` domains may enter the bounded run. | **BLOCKED / NO ACCEPTED RECEIPT.** #489 has not supplied an accepted coverage receipt for this exact identity. Excluded or diagnostic-only domains are not coverage passes. |
| Stage 1 — development training (#487) | Training roots only. Produce initial R273 paired matches/rollouts and R369 action-value/WPR development artifacts or exact NOT_RUN/NOT_QUALIFIED blockers. | **Both** the frozen, independently approved #488 protocol lock **and** the accepted #489 candidate-coverage receipt; the runner must verify both before any production root producer; exact-head source/build/tests; no model-selection, calibration or final-test descendants. | **BLOCKED BY BOTH PREREQUISITES.** No training root has been materialized and no match/rollout/fit is claimed. Passing either prerequisite alone does not permit Stage 1 execution. |
| Stage 2 — model selection | R557 v3 `model_selection` only, once, for a finite candidate/config shortlist. | Separate #494 preregistration/lock freezes candidate IDs/configs, feature/calibration choices, scoring rule, tie-break, compute budget, exclusions and analysis code before any selection root/hash/outcome is read. | **LOCKED.** No selection access or root generation authorized by the training lock. |
| Stage 3 — calibration development | R557 v3 `calibration` plus training roots only, after selection is complete and the chosen candidate is frozen. | Separate #495 protocol/lock binds the selected candidate, R369 cross-fit assignment, fold complements, calibration method/config, feature/model identities, row/root lineage and fit/evaluation rules. Calibration roots join development fitting; they are not a second independent holdout. | **LOCKED.** No calibration access or fit is authorized by the training lock. |
| Stage 4 — untouched confirmation | R557 v3 `final_test` only, one time. | Separate #496 confirmation lock approved before any final-test root/hash/outcome is read or generated. It binds the exact candidate and baselines, per-axis metrics, denominators/floors, practical-effect and non-inferiority margins, uncertainty/multiplicity rules, subgroup/exclusion scope, analysis code, and independent reviewers. | **LOCKED.** Final-test is untouched and prohibited under every earlier-stage lock. |

### Ownership and approval register

| Gate / deliverable | Execution owner | Protocol/independent reviewer | Current disposition |
|---|---|---|---|
| Gate 0 protocol and training-only lock (#488) | Issue #488 remains assigned to `dusk-wolf`; continuity work is covered by `replithater` at management request. Runner integration is maintained in PR #508 by `AEG-1`. | A qualified contributor outside `AEG-1`, `WerewuIf`, `replithater` and `dusk-wolf` must approve the exact protocol and identity on #488. | **PENDING.** The lock is draft-only and unapproved; a Gate 0 approval alone is not Stage 1 run authorization. |
| Candidate-domain coverage receipt (#489) | `replithater` (runner/receipt integration); `WerewuIf` (independent source/coverage review); #489 also tracks `AEG-1` coordination. | A separate eligible reviewer outside `AEG-1`, `WerewuIf`, `replithater` and `dusk-wolf` must accept the exact receipt digest, provider/domain scope, six-cell dispositions and matching Stage D identity on #489. | **PENDING / NOT ACCEPTED.** No accepted receipt is recorded for the current Stage D identity; the implementation/receipt contract is being completed under #487/#489. |
| Stage 1 training (#487) | `replithater`, `WerewuIf` | Both #488 protocol approval and #489 coverage acceptance, plus exact-head Engine validation; record actual run receipt only after both gates pass. | **BLOCKED by both independent prerequisites.** |
| Stage 2 model selection (#494) | `dusk-wolf` | Separate independent review of shortlist, metrics, tie rule, budgets and one-shot lock. | **LOCKED / NOT RUN.** |
| Stage 3 calibration (#495) | `WerewuIf` | Separate independent review of candidate identity, fold assignment, fit/evaluation floors and calibration lock. | **LOCKED / NOT RUN.** |
| Stage 4 confirmation (#496) | `AEG-1` | Independent review of every Plan §10 criterion, practical-effect/non-inferiority margins, analysis code and one-shot lock. | **LOCKED / NOT RUN.** |

No reviewer disposition is inferred from code merge, a CI pass, an issue assignment or a draft digest. Each approval must be recorded against the exact stage/identity/protocol and must be independent of the work it authorizes.

The training lock must be an allowlist, not a general run manifest: `dataAccess.training=true`; `modelSelection=false`; `calibration=false`; `finalTest=false`; `qualification=false`; `productionSubmission=false`; `productionActivation=false`. No later-partition root IDs, hashes or outcomes are accepted by the Stage 1 training interface. The exact R557 v3 manifest may describe the four split identities as static manifest metadata, but the training runner must select and materialize only the 12 training IDs. A shared source root projected into six cells or deterministic branches remains one independent source-root cluster.

A draft identity/lock file is never frozen by writing a digest. The independent #488 reviewer must approve the exact `identitySha256` and protocol source digest in an issue comment, and the lock must preserve that comment URL, reviewer, decision, scope and approval time. The eligible reviewer must be outside `AEG-1`, `WerewuIf`, `replithater` and `dusk-wolf`. This approval establishes the Gate 0 protocol decision only: while the #489 receipt is missing, unaccepted, stale or mismatched, `executionAuthorized` stays `false` and no production root producer may be called.

### Stage 1 prerequisite — candidate-domain coverage receipt (#489)

The #489 gate is a **separate evidence/admission decision**, not a second spelling of Gate 0 and not an automatic consequence of a #488 approval. Gate 0 reviews the exact training-only protocol, source identity and budgets. The #489 receipt establishes which action domains are actually safe and exhaustive enough to enter that training run. A passing #488 review cannot substitute for candidate coverage; a valid #489 receipt cannot substitute for the frozen #488 lock.

The maintained #487 runner validator is implemented in [PR #563](https://github.com/AEG-1/veyra-model/pull/563) at exact synchronized head `cfc54f906f27b699d7a44760fa073141c2ae5cdb`, based on protected main `a76685a81d17f244391d9eabd519603022ce73d0` (44 commits ahead, zero behind). Its receipt path is `data/plan07_stage_d_candidate_coverage_receipt_r489.json`, schema `veyra.plan07.stage_d.candidate_coverage_receipt.r489.v1`. This sync carries the Plan-aligned AGENTS hypothesis reporting/non-promotion text from merged #583 and the new repository-audit assertions into the candidate-coverage branch while preserving the R489 validator, Revive v2 proof, per-cell feature derivation and bounded PR-only runner. Exact-head Engine run [#48791835427](https://github.com/AEG-1/veyra-model/actions/runs/48791835427) has passed repository preflight; R508 modular integrity/build/smoke is running. Exact-head Stage D run [#48791835444](https://github.com/AEG-1/veyra-model/actions/runs/48791835444) has passed the receipt-presence skipped gate and is running the R550/R273/R369 training-evaluation/lock-gate contracts. The R508 syntax/retained lane was skipped by changed-path scope. The bounded pull-request-only one-cell diagnostic remains fixed to 5v5/11 training-root fixtures, non-persisted and non-qualifying; the prior validated run produced 9 pairs, 2 blocked, 280 development-only/uncalibrated WPR rollouts and 4 action-oracle rows with one quarantined root; action model remained `NOT_QUALIFIED`. The protected R557 → R273 → R369 job is skipped on the PR event; no protected roots/fits or later partitions ran. The earlier AGENTS hypothesis-only wording blocker has been fixed by merged #583; fresh technical re-review of this synchronized head is still required. No accepted #489 receipt or #488 Gate 0 approval exists; no training is authorized.

**Implemented receipt contract (cross-checked against PR #563 source):**

- Top-level fields: `schema`, `version=1`, `status=accepted`, `scope=r557_v3_training_only`, `coverageMode=complete_declared_domain_inventory_with_explicit_exclusions`, `candidateCompletenessMode=complete_declared_class_skill_domain_inventory`, `claim=complete_for_all_declared_training_domains`, `binding`, `cells`, `receiptSha256`, `approval`.
- `binding` is generated from the current R557/#488 lock and includes `stageDLockIdentitySha256`, `stageDProtocolSha256`, the R557 root generator ID/version/config, seed-manifest and training-seed digests, legal-action provider ID/config/source-identity digest, the provider and independent-test source-path digest maps, the canonical class-skill domain inventory plus its digest, and the exact six `cellKeys`.
- Every one of the six `cells` must enumerate all 87 canonical class-skill memberships exactly once. Each domain binds `domainId`, `className`, `skillName`, `skillId`, `skillDescriptorSha256`, `descriptorKind`, and `targetSemantics`; source-contract and independent-test evidence each bind an allowlisted source path/hash, class/skill/domain IDs and a line reference. The cell binds inventory digests, declared/supported/excluded counts, and a disposition consistent with its exact contents.
- A `supported_complete` domain must carry a nonempty actual `candidateSet`, exact `candidateCount`, `candidateSetSha256`, and candidate rows with unique IDs, target key/type, decision-state digest, source-action ID and source-receipt digest. Revive uses `veyra.r489.revive_recipient_state_coverage.v2`: the recipient census binds `actorSide` to same-response `turn.side`; each target carries its typed HP/alive/maxHP/shield source states, `targetSide`, exact parent-roster path (`teams.ally.players_by_num` or `teams.enemy.players_by_num`), `sameSideAsActor`, and descriptor/response/turn/actor identities inside the recipient-set digest. A Revive candidate must resolve to a target with `hpSourceState=number_zero`, `aliveSourceState=boolean_false`, matching descriptor/response/turn/actor and recipient-set identities, the same roster path/side relation, and `sameSideAsActor=true`; a dead opposing-side unit is rejected. Excluded domains carry no candidate rows/count/digest and remain explicitly `incomplete` or `unknown` with a reason.
- `receiptSha256` is the canonical digest of the complete receipt payload with only `receiptSha256` and `approval` omitted. The embedded `approval` binds issue 489, decision `ACCEPTED`, scope, reviewer, receipt digest, Stage D identity/protocol digests, legal-provider ID/config/source digest, R557 seed manifest digest, class-skill inventory digest, coverage-test identity digest, all six cell keys, domain count, acceptance time and the exact #489 issue-comment URL.
- The runner fetches that exact #489 comment read-only and requires one unique matching line for every binding label, an unedited timestamp, an eligible independent reviewer outside `AEG-1`, `WerewuIf`, `replithater` and `dusk-wolf`, and timestamp equality with `acceptedAt`. A label, issue assignment, digest alone or self-reported status is not acceptance.

The v2 Revive same-side recipient proof, per-cell feature derivation and bounded PR-only cell runner are present on #563 head `cfc54f90`, now synchronized to current protected main. The sync restores the merged #583 hypothesis-only non-promotion rule in AGENTS.md and carries the new repository-structure audit assertions without discarding #563's candidate-coverage work. Fresh exact-head Engine/Stage D checks are running; do not reuse pre-sync approvals as current-head review. The protected-main runner still has the global skill-book action-feature inventory schema; per-cell runtime derivation is implemented on the now-synced but unmerged #563 branch. The current Gate 0 lock directly binds the global schema and digest. Per-cell runtime schema is derived deterministically from the exact accepted R489 cell's `supportedSkillNamesByClass`; the run receipt records each per-cell feature digest, candidate-coverage receipt digest and cell key. Whether that indirect binding (locked runner source + independently accepted R489 receipt/cell allowlist + deterministic derivation) is sufficient, or six per-cell schema digests must also be frozen directly in the #488 lock, remains an explicit independent Gate 0 decision before any Stage 1 execution. The Stage 1 entry gates remain separate and unapproved: no accepted #489 receipt, no #488 Gate 0 approval, and no protected-root authorization. This draft does not claim Stage 1 execution authorization.

At minimum, the immutable receipt must bind:

- the exact Stage D `identitySha256` and protocol digest for the same frozen #488 lock;
- the R557.3 root-generator ID/version/config digest and seed-manifest digest;
- the exact native legal-action provider ID/config and a digest covering the locked provider/bridge/runner source identity;
- all six population×mode cell keys and an explicit disposition for every configured training skill in each cell, keyed by its exact canonical skill ID, name and configuration identity (plus descriptor target type and action kind for traceability); a kind-only grant such as `atk` is insufficient;
- source-referenced evidence for each `supported_complete` disposition, demonstrating exhaustive legal candidates for that specific bounded domain and the matching provider/config/source; or an explicit `excluded_incomplete` / `excluded_unsupported` disposition with its reason and evidence reference;
- an immutable digest of the receipt and an independent #489 issue-comment acceptance binding that digest to the exact provider/config/source, domain/skill scope, six-cell dispositions, Stage D identity and protocol digest.

The unit of coverage is the **exact canonical skill identity in a specific population×mode cell**, not a broad action kind or inventory category. For each cell, the receipt must enumerate every configured training skill identity and its descriptor-target contract, then assign exactly one disposition. `Aegis Intervention` must not inherit a supported `atk` disposition merely because the skill book labels its kind as attack: R423 explicitly rejects it pending a source-backed Aegis recipient set/transport. `Heal` remains `excluded_incomplete` until a complete same-decision event-time positive pre-Poison multiplier contract is available, even where R423 can enumerate its self target. `Support` / `Sanctified Breach` remains excluded until the R423 support recipient/transport path is evidenced; the narrow R443 envelope alone is not an end-to-end target contract. `Revive` may be `supported_complete` only when each applicable same-response target has source-typed HP/alive/maxHP/shield and the exact descriptor/recipient binding passes. These are skill-specific current-source dispositions to validate against the final receipt; do not infer coverage from `skill_book.json` kind labels or inventory presence.

The #489 acceptance reviewer must be a qualified contributor outside `AEG-1`, `WerewuIf`, `replithater` and `dusk-wolf`. The issue comment must record an explicit acceptance decision and the exact receipt/provider/domain/identity bindings; a label, assignment, source-code merge, CI pass, digest alone or a self-reported `complete` field is not approval. Any change to the provider, runner, domain mapping, cell scope, R557 identity or protocol invalidates the corresponding receipt/acceptance and requires fresh review.

**The accepted receipt defines the run's actual allowlist.** For every cell, candidate enumeration, action-oracle generation, training rows, and coverage denominators must be constrained to exactly the `supported_complete` domain set in that accepted receipt. Excluded families remain visible as exclusions but do not count as covered and must not enter through a skill alias, global skill-book loop, fallback provider or alternate candidate path. Every configured training domain must have exactly one disposition. Reject duplicate or empty cell/domain lists, any omitted/unknown/duplicate domain, any cell with no `supported_complete` domain, or any receipt whose supported set is not demonstrably exhaustive for its own bounded scope. A domain exclusion is not a candidate-completeness pass.

The current `known_subset_diagnostic` mode is diagnostic evidence only; it must never be relabelled as global-complete. `TIER1_SYNTHETIC_ASSUMPTION_ONLY`, `actorLoadoutAuthenticated=false`, an inventory/source list, or a candidate count without source-backed exhaustiveness does not prove candidate coverage. If a bounded supported subset is admitted, the #487 runner must materialize and train **only that exact receipt-defined scope**, with complete candidate sets for each admitted domain. It must not silently widen the scope to all skills or infer excluded candidates from a fallback/alias.

The production runner must verify both gates before any R557 root is produced on **both** public entry paths (`prepareTrainingRunInputs()` and direct `runTrainingRun()`), preferably through one shared fail-closed validator. The #489 check must reject missing, draft, unaccepted, edited, stale, wrong-identity, wrong-protocol, wrong-R557-manifest, wrong-provider/config/source, wrong-domain/skill, incomplete-six-cell, missing/duplicate/empty-domain, unsupported-disposition, and diagnostic-only receipts before `prepareTrainingRunInputsInternal()` or any root producer is reached. The validation must also prevent excluded domains from re-entering the run through aliases or global enumeration. Tests must prove that #488 approval alone cannot invoke the producer, that every binding failure blocks before it, and that an evidence-backed valid receipt fixture passes the admission check with a stubbed producer. The pull-request-only `prepareTrainingRunInputsForIntegrationTest()` may continue to exercise its bounded synthetic diagnostic, but it is not a production entry path, cannot create/accept the #489 receipt, and cannot satisfy either authorization gate.

Until both approvals are present and verified against the same current identity, the canonical lock stays `draft_pending_issue_488_approval` / `executionAuthorized=false`; Stage 1 remains `NOT_RUN`. No training root, self-play match, rollout or fit is authorized by this text or by the PR-only diagnostic.

The first permitted execution is #487's training-only R557 v3 → R550/R173 → R273 → R369 path **only after both gates pass**. It may fit development action-value/WPR artifacts and record actual per-cell denominators or exact blockers. It does not select a final candidate, calibrate a final candidate, evaluate a holdout, qualify a policy, or authorize production.

## 1. Questions and separate result axes

The pilot must report three separate outcomes. No score can substitute for, compensate for, or imply another:

1. **Decision-policy quality:** whether the frozen candidate selects strong actions from the complete legal candidate set on supported actor-observable states.
2. **WPR prediction quality:** whether the frozen predictor estimates the policy-controlled side's win probability at its declared decision time, conditional on a decisive terminal outcome.
3. **Integrated decision/match quality:** whether the complete decision path improves matched terminal outcomes against named reproducible baselines under comparable rules, information and compute.

**Strategic Move Elo is a fourth, separate relative-policy diagnostic.** It is not player Elo, not WPR, and not a substitute for decision-quality or integrated-outcome evaluation. The current `strategic_move_elo.js` qualified-source admission registry is empty, so no rated contest is currently admissible. Do not publish a rated leaderboard from R557 roots until a separate source-admission receipt and registry review exists.

Every result must retain its evidence classification: deterministic Engine self-play is `engine_simulator` evidence with `engine_terminal_outcome` labels. It is not observed-game validation, current-client capture, real-match qualification, or production readiness.

## 2. Fixed population/mode matrix

Keep the six canonical R419/R557 cells separate. Each cell has its own population-contract digest, policy/opponent identity, outcome counts, metrics and disposition.

| Population ID | 1v1 controller allocation | 5v5 controller allocation | Match modes |
|---|---|---|---|
| `engine_vs_defense_ai` | ally: 1 Engine; enemy: 1 Game AI | ally: 5 Engine; enemy: 5 Game AI | 1v1, 5v5 |
| `engine_plus_game_ai_teammates_vs_defense_ai` | ally: 1 Engine; enemy: 1 Game AI | ally: 1 Engine + 4 Game AI; enemy: 5 Game AI | 1v1, 5v5 |
| `engine_vs_engine` | ally: 1 Engine; enemy: 1 Engine | ally: 5 Engine; enemy: 5 Engine | 1v1, 5v5 |

The six-cell matrix is a scope list, not six independent root sets. Each source root projects into the cells; each projected population descendant and all no-luck branches remain attached to the same source-root cluster. Do not multiply the independent-root denominator by six or by the number of deterministic branches. The canonical R557 fixtures use no player-controlled slots.

## 3. Versioned R557 source-root split — R557 v3 mainline

R557 v1 remains immutable at 32 source-root clusters with its original 8/8/8/8 allocation and no-argument API. Its eight-root final partition remains below the R419 v1 default of ten decisive evaluation clusters and is not the Stage D confirmation source.

**Current versioned source:** R557 v3 is integrated on protected main by commit `0e0be18d1950f753bbb8f9babc7d155ccc0b9d6a` (source reviewed in [PR #525](https://github.com/AEG-1/veyra-model/pull/525)). The canonical input is `data/plan07_simulator_root_seed_manifest_r557_v3.json`; version `r557.3` pins 48 source-root seed IDs/values with 12 per partition and its own root-generator config, split protocol and producer/receipt schemas. R557 v1's manifest, hashes, no-argument default and receipt shapes remain unchanged. The manifest is source/provenance capacity, not observed outcomes, an approval to read later partitions, or qualification evidence.

| Role | R557 v3 source roots | Count | Use |
|---|---|---:|---|
| Training | `plan07-r557-v3-root-001`–`012` | 12 | Initial candidate fitting |
| Model selection | `plan07-r557-v3-root-013`–`024` | 12 | Candidate/configuration selection only |
| Calibration development | `plan07-r557-v3-root-025`–`036` | 12 | Joined to training only after model selection freezes; cross-fit calibration/development fit |
| Untouched final test | `plan07-r557-v3-root-037`–`048` | 12 | One-time confirmatory evaluation after all choices and thresholds are frozen |

The v3 manifest has its own schema/version (`r557.3`), split protocol, config identity and producer/source/population/root-cluster/cell-receipt schemas. It pins 48 unique seed IDs/values with 12 per partition. The same 48 source-root identities are reused across all six population×mode cells; the six projections and no-luck descendants do not multiply the independent-root denominator. R557 v1's manifest, hashes, no-argument default and receipt shapes remain unchanged.

After model-selection choices are fixed, training plus calibration provides **24 development clusters** for final fitting and cross-fit calibration. R369's deterministic fold rule gives `min(5, floor(24/5)) = 4` folds: six held-out roots per fold and an 18-root fit complement per fold. For training-only development before model-selection freeze, 12 roots give two folds, six held out and six in each fit complement. Both configurations are structurally above the ten-root cross-fit floor; actual decisive-root, row and class sufficiency remains empirical and must pass in every fold/cell. The 12 model-selection roots exceed the existing two-root scenario evaluation floor but do not establish adequate search power. The 12 final-test roots exceed the ten-root structural minimum but do not guarantee ten **decisive** final roots in every cell.

The R557 v3 split is now the maintained mainline source. Any allocation change requires a new versioned manifest/producer/receipt contract; do not reinterpret or edit the v1/v2 allocation in place. The existence of the four-way manifest does not authorize selection, calibration or confirmation work: those partitions remain gated as shown above.

## 4. WPR target, decision time and denominators

### Target and forecast time

- **Target:** `policy_side_win_conditional_on_non_draw`. R273's terminal row builder maps the completed match winner relative to the policy's seat (including seat-swapped pairs) to the explicit rollout labels `ally`, `enemy` or `draw`; `ally` is policy-side win for that rollout, not a globally fixed team. The maintained R369 WPR adapter maps `ally` to binary `y=1`, `enemy` to `y=0`, and excludes `draw` rows from binary fitting/scoring while retaining them in rollout accounting. Unknown/incomplete terminal outcomes must remain blocked upstream; do not coerce them to losses.
- **Prediction time:** one forecast per distinct actual decision-state snapshot observed for the policy side, at that side's `decisionPly` before its action. R273's rollout builder deduplicates repeated snapshots by decision-state hash within that policy-side match. If a match terminates before the policy side makes a decision, it emits one explicitly marked initial-root fallback observation at `decisionPly = -1`; that fallback is not relabelled as a real decision.
- **Label:** every decision-state observation from a match receives that match's eventual terminal result relative to the same policy seat. Multiple rows from one match are correlated forecasts, not independent matches. They remain nested under the original source-root cluster for uncertainty estimation.
- **Perspective/features:** the maintained R173 path records one `veyra_public_state_value_observation_v3` projection per actual decision for the acting policy side. The new candidate provider in `training/wpr/policy_win_features.js::buildPublicStateWinFeatures` consumes only this side-relative public projection and emits the frozen numeric schema `veyra.plan07.public_state_win_features.r557.v1`: HP/alive summaries, normalized shield/token/resource values, public damage and status-counter summaries, with known-fraction features for optional values. It excludes IDs, actor-private fields, static skill/build inventories, class/role vocabularies, effect labels, action/search outputs, turn/history/cursor values and timestamps. Missing optional data is represented by a zero placeholder only alongside an explicit known-fraction feature; it is not asserted to be zero. The existing `buildPolicyWinFeatures({allyPolicy,enemyPolicy})` remains a separate policy-delta feature contract and is not this state provider.
  
  R273 binds the injected public-state provider's ID/version/config/source identity into paired-run identity and rollout rows; the maintained learner checks identity consistency through training and evaluation. The public-state feature provider was merged in PR #470 (`b864955bd7cf99bcb6ad3e218cd50a481d6a792a`). Its identity binding is still a caller/source declaration, not independent proof that arbitrary callback code matches the declaration: the run harness must resolve the source SHA from the exact registered module and preserve the full provider identity in model/calibration/evaluation receipts. Provider implementation and identity binding alone are not WPR validation or qualification.

### Count and publish each denominator separately

For each cell, the receipt/report must include:

- terminal matches attempted, completed and excluded, by policy seat and paired scenario;
- unique source-root clusters and the number contributing at least one decisive observation;
- unique terminal match IDs / pair IDs;
- unique decision-state observations after within-match state-hash deduplication;
- total WPR observation rows, decisive binary observation rows, policy-side wins, opponent-side wins and draw observation rows;
- per-root row counts and class outcomes, plus all exclusions and fallback-root observations.

The R419 v1 `minimumEvaluationOutcomes` is applied to decisive **decision-state observation rows**, not 100 independent terminal matches. Never describe that row floor as a match-count floor. Root clusters are the independent resampling unit. Draw rows remain in all-rollout accounting but are excluded from binary fitting/scoring; draw-only roots do not satisfy decisive-root floors. Preserve natural class prevalence; do not rebalance the final-test set.

### WPR development and evaluation floors

Candidate floors, to be accepted or revised before freeze:

| Stage | Candidate requirement per cell | Source basis |
|---|---|---|
| Training + calibration development | At least 10 distinct source-root clusters with decisive rows; at least 20 decisive out-of-fold observations; both policy-side classes | R369 cross-fit contract; training and calibration partitions join only after model selection |
| Every cross-fit training complement | At least 5 decisive source-root clusters, at least 20 decisive non-draw observations and both policy-side classes in **each** fold-fit complement | R369 deterministic root-fold assignment calls R408 `Learning.trainWpr()` once per complement; each call enforces these floors |
| WPR learner fit | At least 5 decisive training clusters, at least 20 decisive rows and both classes | R408 maintained learner; required independently for each fold-fit complement |
| Final evaluation | At least 10 distinct final-test root clusters contributing decisive rows, at least 100 decisive decision-state observation rows and both classes | R419 v1 defaults and its fail-closed gate |
| Uncertainty | 2,000 completed source-root cluster-bootstrap replicates, 95% percentile intervals | Candidate proposal; R419 v1 supports 200–2,000 and defaults to 200 |

The maintained R369 assignment uses `foldCount = min(5, floor(developmentRootClusterCount / 5))`, hashes/sorts root-cluster IDs deterministically, and distributes them round-robin across folds. Under the current R557 v3 proposal, training plus calibration provides 24 development roots after model selection freezes, yielding **four folds** (six held-out roots and an 18-root fit complement per fold). Before model-selection freeze, the 12 training roots alone yield **two folds** (six held-out and a six-root fit complement). Each fold's held-out clusters are excluded from fitting; every complementary training subset must independently retain at least five decisive roots, at least 20 decisive non-draw rows and both policy-side classes before `Learning.trainWpr()` can run. The combined held-out out-of-fold predictions must separately retain at least 20 decisive observations and both classes before a calibrator can be fit. These root counts describe structural capacity only: decisive rows/classes may be concentrated in individual roots or folds and leave a complement below its floor. Record each fold's held/fit roots and decisive class/row counts in the development receipt. If any complement or the combined OOF set fails, that cell is `NOT_QUALIFIED`/`NOT_RUN`; do not inspect final-test data, rebalance outcomes, change folds post hoc, or move roots to rescue it.

A cell that misses any required floor is `NOT_QUALIFIED`; do not pool it with another population/mode, substitute draws for decisive rows, or add post-hoc roots to secure a pass. The 2,000-replicate proposal is a computational precision choice, not 2,000 independent samples. Resampling keeps every row from a selected source-root cluster together.

## 5. WPR metrics and candidate gate

Report raw and calibrated results separately; the calibrated result is the candidate qualification path. Report the prevalence-only baseline for each cell, computed within that cell's decisive evaluation labels. The prevalence baseline is a no-feature reference, not a trainable model and not a label-balancing operation.

| Metric | Required reporting | Candidate decision rule for each cell |
|---|---|---|
| Brier score and prevalence-baseline Brier skill | Raw and calibrated **point estimates**; 95% root-cluster bootstrap interval for calibrated path only | R419 v1 candidate gate: calibrated point Brier skill > 0 and calibrated 95% lower bound > 0 |
| Log loss, prevalence-baseline `logLossBaseline`, `logLossSkillScore` | Raw and calibrated **point estimates**; calibrated 95% root-cluster bootstrap interval | **Diagnostic only for this protocol.** Report prevalence entropy and skill, including null for a single-class sample; do not gate on log-loss skill. PR #432 (merged as `c4a643e71e723faa2b44142270e7f6ee757755e0`) added this diagnostic and calibrated-path intervals but intentionally left the R419 v1 qualification predicate unchanged. |
| Fixed-bin ECE | 10 fixed bins; raw and calibrated **point estimates**; 95% root-cluster bootstrap interval for calibrated path only | R419 v1 candidate gate: calibrated point ECE ≤ 0.10 and calibrated 95% upper bound ≤ 0.10 |
| Adaptive ECE | 10 adaptive bins; raw and calibrated point estimates | Descriptive only; no qualification threshold |
| ROC-AUC | Raw and calibrated **point estimates**; 95% root-cluster bootstrap interval for calibrated path only | R419 v1 candidate gate: calibrated point AUC > 0.5 and calibrated 95% lower bound > 0.5 |
| Average precision / PR-AUC | Raw, calibrated, prevalence | R419 v1 point condition: calibrated average precision > cell prevalence |
| Calibration slope/intercept | Raw/calibrated, fit convergence and uncertainty | Descriptive only; no numerical qualification range |
| Prevalence, accuracy, sensitivity, specificity, balanced accuracy, reliability bins | Raw/calibrated with counts | Descriptive/supporting metrics; do not use them to compensate for a failed primary gate |

**Bootstrap scope is asymmetric in the maintained v1 implementation:** `evaluateWprPopulation()` builds raw and calibrated point summaries, but calls `clusterBootstrap()` only with `calibratedBinaryRows`. Therefore the existing 95% root-cluster interval fields describe the **calibrated path only**; raw metrics and raw log-loss skill are point estimates unless a separate, reviewed raw-path bootstrap is implemented and preregistered. PR #432's newly registered log-loss-skill interval is also calibrated-path only. Do not label or imply raw-path confidence intervals from the current v1 report.

For this draft, adopt the maintained R419 v1 gate as the candidate per-cell primary WPR rule, without changing its predicate: exact population-contract match; validated cross-fitted calibration; train/evaluation root separation; both terminal classes; at least **10 decisive evaluation root clusters** and **100 decisive non-draw decision-state rows**; completed calibrated-path bootstrap; calibrated fixed-bin ECE ≤ 0.10 by point estimate and 95% upper interval; calibrated AUC > 0.5 by point estimate and 95% lower interval; calibrated average precision > prevalence; and calibrated Brier skill > 0 by point estimate and 95% lower bound. A root or row containing only draws does not satisfy a decisive binary floor.

**Bootstrap run setting:** explicitly override the R419 v1 default of 200 replicates to request **2,000** root-cluster bootstrap replicates per cell and set `minimumClusterBootstrapReplicates = 2,000`. R419 v1 supports up to 2,000; require all 2,000 to complete as valid replicates before the calibrated confidence gates can pass. Use percentile 95% intervals and a deterministic per-cell seed derived from the preregistered protocol identity. The raw and calibrated point summaries are both reported, but the maintained v1 interval fields are produced only from calibrated binary rows.

PR #432's prevalence-entropy `logLossBaseline` and `logLossSkillScore` are **diagnostic only** in this protocol. Report raw and calibrated points plus the calibrated-path interval; single-class/zero-entropy results remain null. No log-loss-skill gate is proposed because the independently reviewed #432 change intentionally did not alter the R419 v1 qualification predicate. Adding such a gate later requires a separate reviewed evaluator change and a new protocol digest. Adaptive ECE and calibration slope/intercept are descriptive only; report their values, fit-convergence state and uncertainty where produced, but set no numerical pass range here.

**Six-cell multiplicity rule:** the primary WPR claim is one global conjunction: all six population×mode cells must independently satisfy every primary per-cell WPR gate above. No cell is pooled, weighted against another, or rescued by a strong result elsewhere. The global WPR disposition is qualified only if every required cell passes; this is an intersection-union decision, not six separate unadjusted success claims. Per-cell numbers and failures remain visible as component diagnostics. Any additional family of inferential cell-to-cell or baseline-comparison claims must be predeclared and use Holm family-wise adjustment at 0.05; secondary claims cannot change the primary conjunction result.

## 6. Decision-policy quality

For every supported decision root, the reference must include the complete legal candidate set available to the controlled actor from verified inventory and supported rules. Unknown, incomplete or unauthenticated candidate domains fail closed and do not qualify.

Report, per cell and supported decision family:

- top-choice agreement and pairwise ranking against independently converged reference choices;
- NDCG@k at predeclared values of k;
- normalized regret (mean, p95, p99 and worst case) relative to the reference utility;
- legal-candidate coverage, missing/unknown candidate count and illegal-selection count;
- root-level denominators, candidate-set sizes and uncertainty.

Use named reproducible baselines, including the maintained Game AI behavior policy R376 and Engine hybrid policy R377 where their contracts apply. Freeze each baseline's policy ID/version/config digest, simulator/runtime, information set and compute budget. A utility-based reference requires two independently implemented evaluators with matching declared utility contracts; freeze their identities and disagreement handling before confirmation.

### Terminal outcome and utility integrity (mandatory go/no-go)

The maintained terminal contract and action-oracle cross-check are implemented, merged and independently reviewed for the current supported simulator scope. Preserve the following boundaries exactly:

- **Primary terminal tuple:** the `evaluateTerminalState()` predicate output admits a win/loss only as `terminal: true`, `outcomeKnown: true`, `winnerSide: 'ally'|'enemy'`, and `draw: false`. Its captured-draw input tuple is `terminal: true`, `outcomeKnown: true`, literal `winnerSide: null`, `draw: true`, and reason `captured_match_draw`; literal null is required and an omitted winner is not equivalent. `resolveKnownTerminalOutcome()` then normalizes that confirmed draw to `winnerSide: 'draw'`, `draw: true`, `outcomeKnown: true`, preserving the reason in the emitted row/event. The resolver's returned tuple therefore does **not** use `winnerSide: null`; that null exists only on the predicate input. `matchEnded` and `explicitDraw` are not fields on this returned predicate tuple. A null winner alone is never a draw.
- Simultaneous elimination (`winnerSide: null`, `draw: null`, `outcomeKnown: false`), missing/non-boolean flags and contradictory tuples remain unresolved/malformed. They must not be mapped to utility 0.5 or enter WPR binary labels. Fail closed before a completed outcome row is emitted.
- **WPR mapping:** R273 maps a completed match result relative to each policy's seat to `ally`, `enemy` or `draw`. R369 maps ally→1 and enemy→0 for binary fitting/scoring, excludes draws from those binary rows, and retains every rollout in outcome accounting. Unknown/incomplete terminal outcomes remain blocked; never coerce them to losses.
- **Action-policy candidate utility:** for every candidate × paired scenario, the primary R173 row and terminal trace event must carry complete, mutually consistent outcome tuples and bind the same branch identity and exact final-state hash. The independent R273 final-roster evaluator validates side, boolean `alive`, finite nonnegative HP and alive/HP consistency, then independently recounts surviving ally/enemy units without calling the primary terminal predicate. Its utility/winner must match the primary row. Missing/malformed/stale trace, unknown tuple, evaluator mismatch, unresolved roster or primary/independent disagreement quarantines the **entire affected source root**; do not drop only the bad candidate or paired scenario.
- The receipt records the comparison unit (one terminal branch per candidate per paired scenario), expected/attempted/matched/rejected/unresolved counts and disposition, plus both evaluator IDs, versions, methods and source identities. The second evaluator is an independent final-roster **utility mapping**, not a second simulator.

**Integrated implementation record:** [PR #437](https://github.com/AEG-1/veyra-model/pull/437) merged as `04d5c637f372ab7b6bf5182f9eb6ee91b764ba31`. Its final reviewed head was `662cab6b712292daa9d2b8d97b835c9db8a42544`; exact-head Engine [#48397155619](https://github.com/AEG-1/veyra-model/actions/runs/48397155619) passed repository preflight, all 77 registered source/data integrity checks, deterministic builds, generated-output integrity/syntax, full modular smoke/equivalence and release-fail-closed. The retained R508 syntax/legacy lane was skipped by path scope, not passed. The independent reviews checked the strict tuple, final-state-hash/branch binding, simultaneous-elimination rejection, whole-root quarantine and registered malformed-tuple regressions; all three inline review threads are resolved.

**Explicit limitation:** the independent R273 final-roster evaluator supports known single-side elimination only. It is not an independent draw verifier, and the current R173 counterfactual action-policy branch runner does not emit a confirmed-draw action-utility result. The shared primary resolver has a strict captured-draw tuple, and WPR retains a draw label if a supported match source emits it, but no draw may enter action-policy utility at 0.5 until a future draw-producing source supplies a separately verifiable draw receipt and an independently reviewed draw-utility contract. Do not represent the current elimination-only cross-check as validating draws or complete ruleset coverage.

The terminal-label/utility implementation prerequisite is **complete for the current elimination-only candidate scope**. This does not establish broader mechanics coverage, current-client parity, WPR quality, decision-policy qualification, integrated outcome quality or production readiness. No match generation, fit/calibration, final-test use, pilot or production action follows from #437.

Do not treat historical human actions as optimal-action labels. The existing Research.186 decision benchmark describes its baseline as `observed_historical_action_not_optimal_label` and its publication status as internal diagnostic only / not ranking-eligible; that historical comparison is not an oracle for this qualification axis.

**Open decision:** no numeric top-choice, NDCG, pairwise-ranking or normalized-regret acceptance limits are set here. Reviewers must freeze them against the named baselines on development/model-selection evidence before final-test. Legal-candidate coverage must be complete (100%) and illegal selections must be zero for any claimed qualifying scope.

## 7. Integrated decision and match quality

Compare the complete integrated decision path with named reproducible baselines on matched supported roots/starting states. Both sides must receive comparable information, rules, candidate availability and compute. Where comparing two frozen policies, use the same source state and deterministic seed with policy seats swapped; keep paired results under one root cluster.

For each of the six population/mode cells, report match-level win/draw/loss, terminal-match denominators, tactical outcome measures, paired differences from each named baseline, root-cluster uncertainty, exclusions and supported-scope regressions. Do not reuse WPR decision-state observation rows as match counts.

**Open decision:** before final-test, reviewers must set a numerically meaningful minimum improvement over the named baseline(s), the interval/confidence rule for that paired improvement, and explicit non-inferiority margins for material supported-scope regressions and safety/reliability trade-offs. A merely positive point estimate is not by itself a practical-improvement criterion. Do not choose the margin after viewing final-test results.

## 8. Strategic Move Elo — separate and currently blocked

If a rated comparison is later admitted, contestants must be immutable policy ID/version/config-hash identities, evaluated on the same exact source state and luck seed twice with seats swapped. Keep 1v1/5v5 and population divisions separate. Report uncertainty and match/root denominators.

The current source-qualified admission registry in `strategic_move_elo.js` is empty. R557 simulator-root provenance alone does not populate that registry or qualify real-source contest admission. Until a separately reviewed admission receipt exists, do not run or publish a rated leaderboard; Elo remains unqualified and cannot satisfy any WPR, decision-policy or integrated-outcome criterion.

## 9. Stage-specific identity, leakage and execution locks

### Gate 0 — training-only development identity (#488 → #487)

The only lock being prepared for the first development run is a training-only lock. It binds, before root generation:

- exact R557 v3 manifest digest, root generator ID/version/config, simulator version and the 12 training seed IDs; no model-selection/calibration/final-test IDs or derived receipts;
- all six canonical R419 population/mode contracts, controller/starting-alive allocations, source-root and population-root receipt contracts;
- exact Engine source/build identity, R173/R273/R369/R419 versions, and code/source digests for the root producer, R550 bridge, native provider, turn scheduler, trainer and evaluator;
- policy A/B and any teammate/opponent IDs, versions and config digests for each cell;
- native legal-action provider ID/config, R550 bridge contract, Tier-1 evidence tier and `known_subset_diagnostic` candidate-set mode; unresolved/unsupported domains remain visible and cannot become global-complete labels;
- registered WPR feature provider ID/version/config/source/schema/feature names and the actor-observable boundary, plus the action-feature schema/names/digest;
- self-play/action-oracle budgets, max plies/pairs, search/node/candidate budgets, WPR/action-value fit settings and actual R369 sample floors;
- failure handling: no fabricated/repeated rows, preserve blocked/invalid/incomplete pairs, exact NOT_RUN/NOT_QUALIFIED reasons, no held-out evaluator on training rows;
- exact lock schema/version, protocol SHA, identity digest and explicit data-access flags.

#### Gate 0 source-bound values, budgets and unresolved approvals

The current runner makes the following training-only proposal explicit. These values describe the checked-in source configuration; they are **not** proof of adequate power, candidate completeness, or a successful fit. The eligible independent #488 reviewer must accept each fixed setting or require a documented change before approving the exact generated identity/protocol digest.

| Lock input | Current source-bound value | Gate 0 disposition |
|---|---|---|
| Root source | R557 `r557.3`; the versioned manifest contains 48 root seeds across four 12-seed partitions. Gate 0 selects exactly the 12 rows marked `training`; the model-selection, calibration and final-test IDs/outcomes are not exposed to Stage 1. | Fixed to the merged R557 v3 manifest and root-generator ID/version/config. The exact seed-manifest and config digests are generated into the draft lock; they must be regenerated after this protocol/source revision. |
| Six-cell denominator | Three canonical populations × two modes (`1v1`, `5v5`) = six cells. The same 12 training source-root clusters are projected into each cell. | Fixed source scope. The independent root denominator is **12**, not 72; six projections, seat swaps and deterministic branches do not multiply source-root clusters. |
| Policy identities | Each cell binds policy A, policy B and an optional teammate policy by ID, version and config digest through its population contract. | Fixed from the maintained population/policy builders and included in the generated lock; no policy substitution after lock approval. |
| Legal-action provider | R501 provider with `unresolvedAvailabilityPolicy=exclude_skill`; `evidenceTier=TIER1_SYNTHETIC_ASSUMPTION_ONLY`, `actorLoadoutAuthenticated=false`, `tier0Eligible=false`, `candidateCompletenessMode=known_subset_diagnostic`. | Fixed as the explicit non-qualifying source state. These flags and the known-subset diagnostic are **not** a candidate-completeness pass. Only the independently accepted #489 receipt may admit exact `supported_complete` class-skill domains per cell. |
| Rollout/WPR and action features | WPR uses the registered public-state feature-provider ID/version/config/source/schema/feature identity and actor-observable boundary. Gate 0's current lock identity records a **global skill-book-derived action-feature inventory schema and digest**. | PR #563 head `cfc54f90` is synchronized to protected main and implements a separate per-cell runtime schema after R489 validation from each cell's accepted `supportedSkillNamesByClass`, recording `featureNamesSha256`, `candidateCoverageReceiptSha256` and `candidateCoverageCellKey` in the training-run receipt. Fresh exact-head Engine/Stage D checks are in progress on this sync. The frozen Gate 0 lock does **not** directly enumerate six per-cell schema digests. Whether locked runner source + accepted R489 receipt/cell allowlist + deterministic derivation is sufficient or six direct per-cell hashes must be frozen remains an explicit #488 decision. The code is unmerged and no Stage 1 authorization exists.
| Self-play cap | `maxPairs=12` per cell, `maxPlies=160`, `seatSwapped=true`. | Fixed execution caps; the paired/seat-swapped structure is retained. The cap is not a promise that 12 complete pairs will result; all blocked, invalid and incomplete attempts must remain accounted. |
| Action-value/oracle cap | `maxPlies=120`, `searchPlies=4`, `nodeBudget=1500`, `maxCandidates=128`; provider candidate mode remains `known_subset_diagnostic` until #489 admission. | Fixed compute ceilings only. A 128-candidate ceiling or nonempty subset is not evidence of an exhaustive legal-action set. |
| Fit configuration | WPR: `epochs=1200`, `learningRate=0.05`, `lambda=0.01`. Action value: `lambda=1`. | Fixed source defaults proposed for this bounded run; the #488 reviewer must explicitly accept or request changes before freezing. No outcome-driven retuning or repeated fit is permitted under this lock. |
| Training fit floors | WPR: `completeRollouts=20`, `decisiveRollouts=20`, `independentTrainingClusters=5`, `decisiveClusters=5`, and both policy-side outcomes required. Action value: at least 5 independent training clusters and 1 non-tied within-state comparison; `known_subset_diagnostic` remains diagnostic absent #489 admission. | Fixed source-enforced minimums for training-run validity, not qualification thresholds. Empirical failure produces the recorded `NOT_RUN` / `NOT_QUALIFIED` disposition; no root reuse or outcome balancing to make a floor pass. |
| CI-only integration | One test-only cell (`engine_vs_defense_ai`, `5v5`), 11 training roots, `maxPlies=160`, disposition `test_only_not_candidate_selection_or_qualification`. | Test-only path; it is not the 12-root-per-cell Stage 1 run, does not contribute to a qualification denominator and cannot authorize roots/fits. |
| Failure accounting | `noFabricatedRows`, `noRepeatedRootsToSatisfyFloors`, `preserveBlockedAndInvalidPairs`, `persistExactNotRunAndNotQualifiedBlockers`, `doNotCallHeldOutEvaluatorOnTrainingRows`, and `unknownCandidateDomainsFailClosed` are all `true`. | Fixed invariants. Any blocked/invalid/incomplete pair remains represented; unknown or excluded candidate domains fail closed and do not count as covered. |
| Access scope | `training=true`; `modelSelection=false`; `calibration=false`; `finalTest=false`; `qualification=false`; `productionSubmission=false`; `productionActivation=false`. | Fixed one-way access boundary. No Gate 0 approval or #489 receipt may widen these flags or authorize later-stage partitions. |

The 40-token match-start value/cap in §0 remains an owner-reported synthetic-baseline input, not a fully observed token-lifecycle contract: the broader debit/refund/proc/cap/turn/death census is unresolved and must be reviewed before Gate 0 is frozen. The #488 reviewer must either explicitly accept this bounded owner-reported assumption for R557.3 training-only development or require an independently supported correction; neither choice changes live legality. The current #489 supported-domain set is separately unresolved until an eligible reviewer accepts the exact receipt on #489.

Any change to a source-bound budget, floor, seed set, provider, cell, feature schema, failure rule or access flag changes the lock identity and requires a fresh generated draft plus a new independent #488 approval. These values may not be tuned after observing training outcomes.

The Stage D runner may generate a **draft proposal** from the checked-in current source, but `status=draft_pending_issue_488_approval` and `executionAuthorized=false` are never runnable. Before the file can become `status=frozen`, an independent reviewer must post an explicit `APPROVED` decision on #488, naming the exact identity/protocol digests and training-only scope. The lock records the reviewer login, issue-comment URL and timestamp; the reviewer must not be the protocol/runner authors or Tech Lead. The exact lock file must then validate byte-for-byte against the current source/providers/budgets. Missing/stale/mismatched/self-approved lock state blocks before `prepareTrainingRunInputs()` calls R557.

The first permitted execution is #487's training-only R557 v3 → R550/R173 → R273 → R369 path. It may fit development action-value/WPR artifacts and record actual per-cell denominators or exact blockers. It does not select a final candidate, calibrate a final candidate, evaluate a holdout, qualify a policy, or authorize production.

### Later locks — no authority inherited from Gate 0

- **Model selection (#494):** before reading/generating any model-selection roots, freeze a finite candidate/config shortlist; exact model and feature identities; selection metrics/scoring; tie-breaking; resource budgets; exclusions; one-use analysis and reporting code. Use the 12 model-selection roots once for the declared selection purpose. No adaptive sweeps, repeated score-driven tuning or confirmation claims.
- **Calibration (#495):** only after candidate selection is frozen, freeze the training+calibration cross-fit plan, root/fold assignment, per-fold fit complements, feature/calibrator identities, class/row floors and evaluation rules. Use calibration roots only as part of this declared development/cross-fit procedure; do not present them as an independent holdout after fitting.
- **Untouched confirmation (#496):** before any final-test root/hash/outcome is read/generated, freeze the chosen candidate/baselines, all per-axis metrics and denominators, sample floors, practical-effect/non-inferiority margins, uncertainty/multiplicity and subgroup/exclusion scope, exact analysis/source identity, and required independent reviews. A failed/insufficient one-shot final-test remains failed/insufficient; no tuning or rerun against the same roots.

### Leakage and receipt lineage

All descendants of one source root, including six population projections, seat-swapped matches and deterministic no-luck branches, remain in that source-root split. Track source-root and cluster identity through every branch, match, decision-state row, model, calibrator and report. Never count six cells or multiple branches as independent roots. Verify no training/model-selection/calibration/final-test root overlap across stages. Training-only artifacts/locks must explicitly mark every later-stage data-access flag false; a later-stage lock cannot retroactively authorize an earlier access.

## 10. Fixed decisions, candidate rules and approvals still open

| Decision | Candidate in this draft | Required disposition |
|---|---|---|
| Root allocation | R557 v3 12/12/12/12 is integrated on protected main; same 48 source roots are projected into the six cells; 24 training+calibration roots exist only after selection freeze | **Fixed source contract.** Gate 0 independently approves only use of the 12 training roots. Separate #494/#495/#496 locks are still required for later partitions. |
| Model-selection adequacy | 12 independent roots | Limit this to one predeclared, bounded selection step over a finite frozen shortlist. Freeze candidate identities/configs, feature schema, calibration choice, scoring criterion and compute budget before reading this split. No broad hyperparameter/feature sweep, adaptive repeated tuning or reuse for confirmation. If broader search is necessary, create a new independently versioned manifest with more selection roots before any matches. |
| Final-test WPR floors | Per cell: ≥10 decisive root clusters, ≥100 non-draw decision-state rows and both classes | Adopt as R419 v1 candidate floors; every cell must pass independently |
| Bootstrap | 2,000 requested **and completed valid** root-cluster replicates per cell; calibrated-path 95% percentile intervals only | Adopt as the Plan 07 run override; R419 v1 defaults to 200 and supports at most 2,000 |
| Log-loss skill | Prevalence-entropy diagnostic; no pass threshold | Keep non-gating, consistent with independently reviewed PR #432 |
| ECE and discrimination | Fixed ECE 10 bins ≤0.10 point and 95% upper bound; AUC >0.5 point and 95% lower bound; AP > prevalence; Brier skill >0 point and 95% lower bound | Adopt the maintained R419 v1 candidate checks for this draft; do not import v2 annex criteria |
| Calibration | Slope/intercept and adaptive ECE reported as descriptive only; no numerical bounds | Freeze as non-gating; any later gate requires a reviewed evaluator change |
| Six-cell matrix | Global WPR result is an all-six intersection-union conjunction; no pooling. Separate inferential cross-cell/baseline comparisons use Holm at 0.05 | Adopt this multiplicity rule; do not make six separate unadjusted qualification claims |
| Decision-policy thresholds | Coverage 100%, illegal selections 0; numeric ranking/regret limits unset | Set numeric limits and reference evaluator(s) |
| Integrated outcomes | Matched root comparison; positive practical improvement and no material regression | Set minimum effect size, confidence rule and non-inferiority margins |
| Feature provider binding | Merged R419 public-state WPR feature provider and source identity; R273/R408 identity binding | **Implementation fixed.** The exact run lock must still bind its registered ID/version/config/source/schema and preserve the identity through training receipts; this is not model-quality evidence. |
| Terminal outcome/utility integrity | Strict R173 tuple; R273 row/trace/hash binding and independent elimination-only final-roster recount for every candidate × paired scenario; explicit draw tuple retained but not independently utility-qualified | **Implemented for current elimination-only action-policy scope:** PR #437 merged, exact-head Engine #48397155619 green, independent reviews complete. Any future draw-capable action-utility source still requires a separate independent draw receipt; whole-root quarantine on any unresolved/mismatch. |
| Strategic Move Elo | No ratings until source admission registry has a reviewed entry | Confirm blocked/diagnostic-only status |

Each candidate threshold/rule in this table remains **proposed, not approved**, unless marked fixed by an integrated source contract. Record one explicit approving reviewer, UTC timestamp, rationale and exact protocol/identity digest for every approval. A proposed metric gate does not become a pilot/qualification gate merely because its implementation exists. The Gate 0 training-only permission is separately approvable on #488 and does not approve any of the model-selection, calibration or confirmation decisions below.

### Fixed by merged source contracts

- R557 v3 48-root manifest/version and 12/12/12/12 partition identities; six population×mode cells share the same source roots.
- R550 joins existing R501/R511 candidate enumeration and R514 independent sibling audit to R173. Only exact independently audited skill domains are promoted; unknown/partial domains stay unresolved and force diagnostic-only candidate-set disposition.
- R273 preserves seat-swapped pair/rollout lineage; R369 WPR uses policy-side terminal outcomes, excludes draws from binary fit/scoring while retaining them in overall accounting, and enforces its learner floors.
- The Stage D execution path must remain training-only at Gate 0, Tier-1 synthetic assumptions/nonqualification only, and keep the live R553 current-viewer authorization path unchanged.

### Open approvals

- Numeric action-policy ranking/regret limits, reference convergence criteria and baseline comparison practical margins.
- Whether the proposed R419 v1 WPR per-cell gates/floors and 2,000 completed bootstrap override are adequate for the stated claim; any change requires reviewed evaluator/protocol identity.
- The exact finite model-selection shortlist, score/tie rule and resource budget (#494).
- The final selected model's cross-fit calibration method, folds and calibration-specific gates (#495).
- Integrated W/D/L practical effect and non-inferiority margins, confirmation subgroup scope and exclusions (#496).
- Any Strategic Move Elo source admission; the current registry is empty, so Elo remains blocked/diagnostic-only.

## 11. Go/no-go before untouched confirmation

The final-test run is permitted only after Gate 0 training and Gate 1 model selection have completed, the selected candidate is frozen, Gate 3 calibration is complete, and every confirmation condition below is approved. These are not prerequisites to the earlier training-only development run:

1. The versioned split/producer receipt is integrated and independently checked; R557 v1 remains unchanged.
2. The feature-provider identity and all policy/simulator/evaluator/baseline identities are bound into the run/model receipts; primary and independent terminal-utility evaluators agree on every candidate × paired scenario, with explicit confirmed-draw handling, exact final-trace binding and whole-root quarantine on unknown/malformed/mismatched outcomes.
3. Every cell's population contract, target, prediction time, observation unit, denominator, draw handling and root ancestry are frozen.
4. Sample floors, metrics, baselines, thresholds, interval and multiplicity rules for all three qualification axes are approved and encoded.
5. Candidate policies/configurations are frozen after model selection; final-test root hashes have not been accessed by those choices.
6. Independent reviewers approve the exact protocol digest and the final-test execution plan.
7. The exact terminal outcome/utility implementation, malformed/unknown/draw edge tests and source/trace provenance checks are merged and pass exact-head Engine integrity/build/smoke/equivalence/release-fail-closed validation.

Until then the disposition remains **`NOT_PREREGISTERED`** and final-test execution is **not authorized**. Missing identities, roots, classes, outcomes, reference coverage, uncertainty, thresholds or approvals produce `NOT_QUALIFIED` / `NOT_RUN`, never an assumed pass. No result in this document implies real-match qualification, production submission, or activation.
