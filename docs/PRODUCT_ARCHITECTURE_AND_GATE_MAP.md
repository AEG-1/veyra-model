# VEYRA product architecture and gate map

**Authority:** [Operating Plan 06](../PLAN.md), locked SHA-256 `82b4c33264ecac373e300b597f4f5993b06df5fda02b84a9407ec5eb4874d08a`. This document is an implementation-facing interpretation of Plan 06 §§4–5. It introduces no new qualification route, threshold, evidence tier, population, production permission, or dependency.

**Design status:** architecture and gate-map baseline. It describes the current modular implementation, the required contracts between its logical components, and the evidence needed to move each gate. It is not a claim that any currently blocked gate has passed.

## 1. Product boundary and operating matrix

VEYRA is one cumulative, deterministic-first decision Engine. The component boundaries below are logical responsibilities and contracts within that Engine; they are not instructions to create separate competing engines or independent production products.

The Engine must preserve six distinct evaluation populations:

| Mode | Operating configuration |
|---|---|
| 1v1 | Engine vs game-managed Defense AI |
| 1v1 | Engine-controlled actor and game-managed teammates vs Defense AI |
| 1v1 | Engine vs Engine |
| 5v5 | Engine vs game-managed Defense AI |
| 5v5 | Engine-controlled actor and game-managed teammates vs Defense AI |
| 5v5 | Engine vs Engine |

The population identity is part of every relevant root, dataset, model, calibration, evaluation and qualification artifact. Results cannot be pooled across cells to conceal a failing cell. A WPR model is a probability estimator for one frozen population/policy/simulator identity; it is not the Strategic Move selector.

### Scope for this design cycle

Tier 0 canonical/rule-derived evidence generation and admission, Tier 1 synthetic-assumption sensitivity research, and Tier 2 alternative-mechanics research remain **[SKIPPED — DEFERRED RESEARCH]**. Their definitions and permitted uses remain unchanged. Existing Tier 1 material is historical, non-qualifying evidence. No Tier 0-dependent gate can qualify while required Tier 0 evidence is absent.

This document work does not open the pinned dataset, run live captures, fit or calibrate a model, score a final holdout, promote a model, enable action submission, or activate production. Gate B Stage 1 and Stage 2 remain defined; neither is independently marked skipped. Plan 06 Section 6 Phases 1 and 2 remain defined and unchanged.

## 2. Logical component architecture

| Component | Primary responsibility | Current implementation surface | Must not become |
|---|---|---|---|
| Canonical mechanics and state | Own fixed rules, skill/resource costs, targets, effects, shields, state transitions, terminal conditions and turn scheduling | `data/`, `src/core/`, especially `engine.js`, `effects.js`, `advanced_resource.js`, `native_transition.js`, `native_turn_preparation.js`, `turn_scheduler.js` | A second rules engine, a UI-derived ruleset, or a caller-supplied substitute for a native reducer |
| Decision-root and legal-action boundary | Bind a decision to its actor, side, turn/phase, complete known state, inventory/availability, target set, scheduler context, full legal-action sibling set and provenance | `src/actions/`, `src/core/turn_scheduler.js`, `runtime/adapters/`, offline root/provider modules under `src/entry/` and `research/` | A partial action list presented as exhaustive, an opponent inventory inferred from the viewer, or unknown state coerced to a default |
| Strategic Move | Rank the complete certified legal-action set using actor-observable features, deterministic forecasts, action-value inference and permitted counterfactual/rollout evaluation | `src/strategy/strategic_policy.js`, `strategic_observation.js`, `strategic_value_*.js`, `deterministic_forecast.js`, counterfactual runners, `training/evaluation/` | WPR, a legality provider, historical player-choice imitation, or a selector that silently omits unresolved siblings |
| WPR | Estimate win probability for one frozen population/policy/simulator; fit calibration and evaluate independently per population; preserve and report a separate, content-addressed audit of draws and other non-binary terminal outcomes | `training/wpr/engine_selfplay_wpr_population_r419.js`, WPR portions of `training/pipeline/`, Annex A evaluator and evidence contracts | An action selector, a shared cross-population probability model, binary-score inclusion of draws/non-binary outcomes, or a substitute for Strategic Move qualification |
| Evidence and qualification | Preserve root ancestry, tier, identity, row/feature/outcome digests, split membership, model/calibration identities and gate-specific evaluation receipts | `qualification/`, evidence contracts under `training/wpr/`, `build/module-registry.json`, `SHA256SUMS_SOURCE.txt`, `work/CURRENT_ENGINE.json` | A dashboard status, a test log, a legacy receipt or a declaration whose contents cannot be reproduced |
| Orchestration and runtime adapters | Compose the Engine, obtain the current observation through the appropriate adapter, schedule a decision, and pass a selected action through independently controlled transport | `src/entry/headless_automator_entry.js`, `runtime/adapters/`, `runtime/safety/` | A source of canonical mechanics, a qualification authority, or a permission to submit actions |
| UI and build/package boundary | Display controller state and operator controls; generate reproducible headless, mechanics and browser-decision artifacts | `ui/`, `scripts/`, `build/`, `dist/` (generated only) | An authority for legality, hidden state, model qualification or live-action authorization |

The modular build dependency graph is source-controlled by `build/module-registry.json`. `scripts/build-headless-runtime.js` walks declared `__require` dependencies and builds the registered headless, mechanics-kernel and browser-decision targets. Generated files under `dist/` are outputs, not hand-edited source. The browser decision kernel excludes the training pipeline and Node built-ins; it is a decision library, not a complete production userscript.

### Responsibilities and interface ownership

1. **Canonical Engine owns mechanics.** State mutation, costs, effect timing, turn order, targeting primitives and terminal outcomes must flow through the native rules/reducers/scheduler. Adapters normalize inputs; they do not re-implement those mechanics.
2. **The root provider owns completeness declarations.** It must prove that the snapshot is decision-bound and that the action set covers the full supported domain. Unsupported, unknown or incomplete dimensions remain explicitly unresolved/quarantined; they do not disappear from denominators.
3. **Strategic Move owns ranking only.** It accepts a root and its certified legal siblings, then returns a ranking/value trace tied to policy and feature identities. It cannot expand legality by inventing actions or reinterpret a WPR probability as an action value.
4. **WPR owns outcome probabilities only.** One WPR evaluation cell is bound to one mode, controller composition, policy, simulator, population contract, feature schema and frozen model/calibrator identity. Cell outputs stay separate.
5. **Evidence receipts own reproducibility, not truth by declaration.** A receipt is valid only to the extent its referenced inputs and derived inventories can be reproduced. A SHA-256 digest detects content changes; it does not prove that an external claim is true or that an unexecuted algorithm was followed.
6. **Runtime transport owns side effects.** A selected action is not an accepted action. Only the appropriate response/event provenance can establish acceptance. Ambiguous transport outcomes require a fresh state read before any retry.
7. **UI owns presentation.** It can display readiness and expose Start/Stop/one-tick affordances. It cannot certify server legality, actor identity, inventory, acceptance or a release gate.

The exact exported entry points, input/output ownership and implementation maturity for these logical boundaries are mapped in [Implementation API bindings and maturity](IMPLEMENTATION_API_BINDINGS.md). That companion explicitly distinguishes an implemented local software interface from a complete, source-authenticated or production-qualified contract.

## 2A. Controller topology and actor authority

The six evaluation cells are the Cartesian product of two modes and three controller configurations. Controller composition determines decision ownership, policy identity and the authority of actor-specific information; it is not merely a reporting label.

| Operating configuration | Decision ownership | Required population identity | Boundary to enforce |
|---|---|---|---|
| Engine vs game-managed Defense AI | VEYRA controls its actor; the identified game-managed Defense AI controls the opposing defender | Mode, controlled actor/side, Defense AI identity/version, roster contract, simulator and VEYRA policy hashes | The controlled actor's authoritative inventory applies only to that actor. Never infer the Defense AI's private inventory or hidden state from presentation data |
| Engine + game-managed teammates vs Defense AI | VEYRA controls one actor; teammate and opposing decisions remain owned by their game-managed controllers | Mode, controlled actor/side, teammate-controller identity, Defense AI identity/version, roster contract, simulator and VEYRA policy hashes | Teammate actions/inventories are not VEYRA decisions and cannot be fabricated from the controlled actor's inventory |
| Engine vs Engine | Each side is controlled by its own frozen VEYRA policy instance | Mode, side-specific policy identity/version, actor/side assignments, roster contract, simulator and configuration hashes | Maintain separate actor-bound state, policy hashes and action traces for each side; mirrored seats remain paired observations under one independent initial-state root |

The WPR population-domain contract fixes the roster-controller composition by mode as follows:

| Population cell | 1v1 controller counts (ally vs enemy) | 5v5 controller counts (ally vs enemy) |
|---|---|---|
| Engine vs Defense AI | 1 Engine vs 1 game-managed defender | 5 Engine vs 5 game-managed defenders |
| Engine + game-managed teammates vs Defense AI | 1 Engine + 0 game-managed teammates vs 1 game-managed defender; the teammate-controller identity remains bound even with no teammate slots | 1 Engine + 4 game-managed teammates vs 5 game-managed defenders |
| Engine vs Engine | 1 Engine vs 1 Engine | 5 Engine vs 5 Engine |

These are controller-slot counts, not alive-unit counts. The starting-alive counts are bound separately and may describe a partial-alive state without changing the roster/controller contract. Player-controlled slots are excluded from all three canonical populations; human choices remain observations, not Engine-policy decisions or optimal-action labels. WPR must reject a population receipt whose counts, mode or controller identities do not match its declared cell. The game-managed teammate policy identity is bound as a complete ID/version/configuration-hash tuple, including the hybrid 1v1 cell where there are zero teammate slots.

Each configuration applies independently in 1v1 and 5v5. The population contract must identify the controller assignment for every actor relevant to the match; generic labels such as `Engine`, `AI` or `teammate` are insufficient to reconstruct provenance.

### Decision-time information ownership

- The legal-action provider constructs VEYRA candidates only for the actor whose decision is being made, using that actor's decision-time state and authoritative inventory/availability.
- Game-managed teammate and Defense AI behavior belongs to the simulator/source-controller boundary. Record their policy identities and permitted observable outputs, but do not promote hidden inventory, future events or presentation-only fields to decision-time features.
- In Engine-vs-Engine evaluation, both policy instances use the same canonical mechanics but retain separate actor-bound roots, policy hashes, side assignments and action traces. Shared rules do not imply shared private state or interchangeable decision receipts.
- WPR training/evaluation binds controller composition and frozen policy identities. Calibration or outcomes from one composition cannot be transferred to another, even within the same mode.
- Seat swaps record the side/controller permutation and retain the common initial-state root. They do not increase the independent-root count.

This separation is required by Phase 2's mixed-roster tournaments and Phase 5's internal reference panel: materially different policy families, including game-managed/Defense AI behavior, must not be replaced by seed-only variants. It also preserves Phase 7's rule that only the controlled actor's authoritative inventory is used to derive its candidate request.

## 3. Interface and artifact contracts

The following are logical minimum contracts derived from Plan 06 and the existing module boundaries. They do not imply that every existing call currently serializes a single shared schema. Where an implementation does not yet produce a required field or independently reproducible artifact, the corresponding evidence remains incomplete.

| Contract | Required bound information | Validation / failure behavior |
|---|---|---|
| Engine identity | Engine/source revision; canonical rules/data hashes; simulator/build identity; relevant module registry identity | A mismatched or unregistered dependency blocks reproducible evaluation/build |
| Population contract | One of the six exact population/mode cells; candidate, opponent and optional teammate policy identities; simulator version; source/label/seed protocol; controller counts and starting-alive counts | validatePopulationDomain hashes the canonical population/controller-domain payload. It does not hash the class-roster manifest or the full Plan §7.1 artifact bundle; class/roster identity remains separate. Reject unsupported or mixed cells; never pool populations |
| Decision root | Actor and side; decision/turn/phase identity; full roster/state snapshot; explicit known/unknown values; native scheduler context; root ancestry/cluster and seed; population context | Missing or inconsistent decision-time facts leave the root incomplete and outside qualifying denominators |
| Legal-action set | Root ID/digest; complete candidate inventory; per-action actor, skill/action kind, resource/cost, target/recipient set, slot/mode/availability conditions; evidence origin; completeness status | Compare exact multiplicities; record missing, extra, duplicate and unverified siblings separately; incomplete sets are quarantined |
| Observation and feature vector | Actor-observable source fields only; explicit feature schema/version/hash; value provenance; root/action binding | Unknown/private/future fields remain excluded from policy features; schema or digest mismatch rejects the row |
| Strategic Move result | Root/action-set identity; selected action and ranked alternatives; frozen policy/model/feature hashes; deterministic seed and evaluation configuration; value/counterfactual trace as applicable | Result is not a legal-action certificate or accepted-action record; policy comparisons require independent holdout evidence |
| WPR model and calibration | Cell identity; frozen model and feature hashes; training/model-selection/calibration root inventories; policy/simulator identity; calibration method/artifact; immutable training and calibration evidence | All four root partitions are disjoint; each cell has an independent model/calibrator contract; model and calibration replay mismatch fails closed |
| WPR final evaluation | Frozen artifact hashes, including the Plan 06 controller-population identity and separate class/roster identity; decisive binary holdout rows with observation/root/feature/outcome digests; separate draw/other non-binary audit; exact final-test root/cluster inventory; natural-prevalence raw and calibrated predictions; reliability, point metrics, cluster-bootstrap and subgroup evidence | Matrix independently revalidates population-domain controller topology, row/split/model-selection/calibration class-roster bodies, calibration/root partitions, the non-binary audit and exact binary-plus-non-binary final-test inventory. Non-binary rows remain outside binary metrics, class floors, subgroup scoring and bootstrap. Smoke tests do not prove model qualification |
| Gate evidence receipt | Gate and Plan identity; exact artifact hashes; input/output receipt digests; counts and eligibility; required point/interval/subgroup evidence; parent receipts; explicit status | Gate status is derived only from its own complete required evidence and dependencies; no retroactive pass from a different artifact hash |
| Runtime/host contract | Current actor/turn identity; full state and actor inventory provenance; safe target/action envelope; request identity; expected turn; acceptance or ambiguity record | No submission unless the independent release authority permits it; ambiguous responses trigger fresh state reconciliation |
| Production release manifest | Current Plan SHA-256; Engine/policy/WPR/config/package hashes; per-gate qualification flags; the ten independent Plan 06 §9 completion claims (`training_complete`, `policy_qualified`, `wpr_qualified`, `synthetic_strength_qualified`, `external_near_sota_qualified`, `source_verified`, `strategic_move_elo_qualified`, `production_ready`, `final_engine_qualified`, `production_activated`); each claim's status, exact artifact hashes and receipt SHA-256 | Any stale Plan or artifact identity, missing gate, missing host integration, absent required receipt or false authorization keeps release blocked; one claim never implies another |

### Terminal-outcome accounting and binary-score eligibility

Plan 06 §7.2 requires natural target-population prevalence and separate reporting of draws and other non-binary terminal outcomes. The final-test inventory therefore retains every observed terminal outcome.

Each non-binary row binds the exact population/mode, unique observation ID, root-cluster ID and root SHA-256, complete terminal-outcome body/digest, explicit `draw` or `non_binary` classification, matching source result, source reason code, and all ten frozen cell artifact hashes. The terminal record must be non-decisive and must carry the same `observationId` and `reasonCode` as the audit row; the row's `sourceOutcome` must match the terminal record's `result`. A draw classification must correspond to a source result of `draw`; other non-binary classifications must correspond to a non-draw, non-decisive source result. The required §7.2 mapping is one exact root hash to exactly one cluster; multiple distinct exact root hashes may map to the same cluster, and independence/bootstrap counts use unique cluster IDs. The current #120 matrix implementation still enforces reverse cluster-to-single-root uniqueness; #131 is the sole correction lane. Until its positive shared-cluster and negative conflicting-cluster canaries pass on the integrated head, §7.2 remains INCOMPLETE.

The cell receipt derives draw, other-non-binary and total non-binary counts from this audit. It also carries the exact union of decisive-binary and non-binary final-test cluster IDs and root hashes plus a digest of that inventory. The cell evaluation artifact preserves the validated final-test split manifest body and the calibration binding that fixes the training/calibration root partitions, as well as their digests. At the six-cell matrix boundary, the evaluator independently recomputes the binary-plus-non-binary union, validates the preserved split manifest again, cross-checks training and calibration root/cluster lists against the calibration binding, reuses the validated model-selection receipt for its partition, and requires exact equality with the manifest's final-test cluster/root lists and the receipt's derived inventory. A re-signed audit moved to a foreign final-test cluster/root, or a re-signed training/calibration inventory that contradicts its calibration binding, must fail.

Binary outcome denominators, class floors, calibration/discrimination metrics, subgroup scores and whole-root bootstrap inputs use decisive binary rows only. Non-binary rows remain in the complete terminal-outcome inventory and are never discarded, mapped to wins/losses or relabelled to meet a binary floor.

The evaluator exports the canonical non-binary row-digest and audit-summary helpers so evidence producers can construct the same content-addressed contract that validators consume. This is an evidence-integrity contract, not source authentication: a caller-supplied record does not prove that a live match occurred or that its source is authoritative. Gate D remains separate.

### Evidence lineage and data flow

A root's lineage must remain visible from the source or declared synthetic assumption through the final evaluator output. Root clusters represent shared initial-state ancestry, including paired seeds, mirrored seats and derived scenarios. Different row IDs do not create independent samples.

```mermaid
flowchart TD
  Rules[Canonical rules, state and scheduler] --> Root[Decision root and provenance]
  Root --> Domain[Complete legal-action domain]
  Domain --> Move[Strategic Move ranking]
  Move --> Result[Decision result and trace]
  Rules --> Sim[Deterministic simulator and native reducers]
  Sim --> Outcomes[Paired outcomes and terminal labels]
  Outcomes --> Tier[Evidence-tier and root-lineage receipts]
  Tier --> Data[Population-specific datasets]
  Data --> Train[WPR model fit]
  Data --> Select[Model selection on disjoint roots]
  Train --> Frozen[Frozen per-cell model]
  Select --> Frozen
  Frozen --> Cal[Held-out calibration on disjoint roots]
  Frozen --> Eval[Final holdout evaluation on untouched roots]
  Cal --> Eval
  Eval --> GateC[Gate C evidence]
  Result --> GateA[Gate A evidence]
  Tier --> GateB1[Gate B Stage 1 paired, seat-swapped, root-disjoint synthetic tournament]
  Outcomes --> GateB1
  GateA --> GateQ[Gate Q exact-hash matrix]
  GateB1 --> GateQ
  GateC --> GateQ
  GateQ --> GateP[Gate P package readiness]
  GateP --> GateD[Gate D read-only source admission and replay]
  GateD --> GateB2[Gate B Stage 2]
  GateB2 --> GateD2[Gate D closeout]
  GateD2 --> GateE[Gate E explicit activation]
```

The graph describes evidence dependencies, not permission to execute deferred work. In the current cycle, Tier 0/1/2 research, WPR fitting/calibration/holdout scoring and Gate D live-source work remain outside the active design task.

### Runtime decision and trust flow

```mermaid
flowchart LR
  Host[Host observation] --> Adapter[Read-only state adapter]
  Adapter --> Snapshot[Authenticated decision-time snapshot]
  Snapshot --> Root[Root and scheduler binding]
  Root --> Actions[Native complete action domain]
  Actions --> Selector[Strategic Move selector]
  Selector --> Review[Selected action and trace]
  Review --> Guard[Independent release and turn guard]
  Guard -->|authorized only after Gate E| Transport[Action transport]
  Transport --> Accepted[Accepted response / committed event]
  Transport -->|ambiguous| Reconcile[Fresh state read and reconciliation]
  Reconcile --> Snapshot
  Accepted --> Journal[Redacted provenance journal]
  Guard -->|not authorized| Locked[No submission; remain stopped]
```

The present product remains on the locked side of this flow. The adapter and safety controls do not imply that a live host adapter is complete or that any live request may be sent.

## 4. Trust boundaries and invariants

### Authority order

1. **Canonical mechanics:** fixed game rules and the Engine's native state, rules, reducers, providers and scheduler define mechanics, costs, legality and transitions.
2. **Authenticated decision-time source state:** for a future source-backed integration, the same-response authenticated actor/roster/turn payload supplies current identity, state and that actor's skill inventory. It must not be replaced with spectator/UI presentation fields.
3. **Action acceptance:** an accepted action is established by a successful source response or source-linked committed event, not by a click, request attempt, selector output or historical player action.
4. **Presentation and history:** browser UI state, historical spectator fields and recorded player choices may provide context, but do not independently establish legality, private inventory, optimality or server acceptance.
5. **Release authorization:** only the explicit Plan 06 Gate E decision, bound to exact final artifact hashes, can lift the action-submission hard lock.

### Permanent invariants

- One cumulative Engine and one canonical mechanics path.
- Strategic Move selects actions; WPR predicts outcomes.
- Complete legal-action siblings are required for qualification; do not drop unresolved actions to improve a denominator.
- Unknown, absent, explicit null, zero, false, malformed and parse failure remain distinguishable.
- Tier 0, Tier 1 and Tier 2 remain separate; Tier 1/2 research cannot be averaged into canonical evidence.
- Historical human choices/winners are observations, not optimal-action labels.
- Natural holdout prevalence is preserved; no reweighting or post-hoc bin/subgroup selection.
- Training, model selection, calibration and final-test roots are pairwise disjoint by ancestry, cluster and initial-state identity.
- Every qualification statement refers to the exact frozen Engine/policy/WPR/config/data hashes evaluated.
- No status screen, CI pass, legacy receipt or synthetic fixture can independently promote a gate.
- Logs and receipts redact credentials, cookies, CSRF values and other live secrets.

## 5. Gate map

Plan 06 controls each gate's full acceptance criteria. The summary below identifies the evidence route and the dependencies; it does not restate or relax Plan thresholds.

| Gate | Purpose and entry conditions | Required evidence and exit condition | Dependency / present state |
|---|---|---|---|
| **A — Strategic Move** | One frozen candidate policy and feature schema; complete canonical decision roots and legal-action domains; valid paired/counterfactual evaluation setup | Independent canonical holdouts, decision-quality and robustness evidence, exact policy/Engine identity, and every Plan 06 criterion | Precedes Q. **BLOCKED / NOT QUALIFIED:** Tier 0 root admission and complete domains are absent; current diagnostics are not a pass |
| **B Stage 1 — synthetic tournament** | Frozen Engine/policy and preregistered paired, seat-swapped synthetic tournament design across the required operating configurations | Root-disjoint held-out tournament outcomes, prescribed analysis and exact artifact identity; simulator-relative claim only | Upstream of Q. **NOT CLAIMED:** no Stage 1 pass asserted here; this stage is not marked deferred |
| **B Stage 2 — source-backed Strategic Move Elo** | Gate P passed; Gate D source admission/replay has produced eligible source-backed cohorts | Admitted source cohort, actor/controller/action provenance, complete replay/reconciliation and source-backed Elo evidence under Plan 06 | Gate D admission precedes Stage 2; D closeout follows Stage 2. **BLOCKED:** P and D prerequisites are not met |
| **C — WPR** | Frozen separate WPR candidate and complete population-specific training, model-selection, calibration and final-test splits | Every six-cell Annex A v2 sample floor, point metric, confidence-bound, subgroup, natural-prevalence and reproducibility requirement | Upstream of Q. **BLOCKED / NOT QUALIFIED:** evaluator tooling exists, but no six-cell Annex A model qualification is claimed |
| **Q — final Engine quality** | Same exact frozen Engine/policy/WPR/config artifact hashes; applicable A, B Stage 1 and C evidence present | All applicable Plan 06 quality, runtime, correctness, lifecycle and six-population requirements pass conjunctively | Requires A/B Stage 1/C. **BLOCKED:** upstream gates are not qualified |
| **P — production readiness** | Q passed; package, host integration, operational controls and rollback are complete | Deployable and reversible package; offline/browser/transport tests; security and operations evidence; live action submission remains disabled | After Q, before D. **BLOCKED:** current browser decision output is a library, not a complete userscript; required host adapter/release evidence is absent |
| **D admission/replay** | P passed; only then may designated read-only source-verification work begin | Source integrity/admission, authenticated actor and action provenance, accepted-action evidence, replay and reconciliation; exact cohort admission | First D stage after P. **DEFERRED / NOT RUN:** do not open the pinned dataset or capture live data in this design cycle |
| **D closeout** | P, D admission/replay and B Stage 2 complete | Reconciled source-backed evidence and final source-verification closeout receipt | After B Stage 2. **BLOCKED:** Stage 2 and D prerequisites are not complete |
| **E — activation** | Q, P, D closeout and B Stage 2 complete; explicit release decision for exact final hashes | Explicit, auditable activation authorization and final artifact identity; only this gate can lift the submission hard lock | Last internal gate. **BLOCKED:** no release authorization |
| **X — external comparison** | Independent external systems/benchmark protocol and fair comparison setup | Separate externally reproducible comparison evidence for a near-state-of-the-art claim | Independent of internal gate sequence. **NOT RUN / NOT CLAIMED** |

### Gate-state vocabulary

Use states consistently in manifests and reports:

- **PASS:** every required criterion and dependency for that gate passed on the exact bound artifact hashes; evidence is retained and reproducible.
- **BLOCKED:** one or more mandatory prerequisites or artifacts are absent, invalid, or failed. This is not an assertion that unrun work was attempted and failed.
- **DEFERRED:** execution is intentionally not scheduled in the current work cycle; the requirement and dependency remain in force.
- **NOT RUN:** no qualifying execution/evidence has been performed for that item.
- **INCOMPLETE:** some work or diagnostics exist, but the required denominator, artifact identity, provenance or acceptance set is unfinished.
- **FAILED:** a required executed criterion did not pass. Do not use FAILED for work that was simply deferred or never run.

A green CI workflow means only the registered jobs passed. It does not mean a gate passed unless those jobs actually exercised the gate's full criteria and produced the required evidence receipt.

### Machine-enforced dependency closure

The release guard enforces the Plan 06 dependency order whenever a downstream gate flag or completion claim is asserted. A boolean alone is insufficient: direct prerequisite claims must independently have `value: true`, `status: PASS`, and receipt bytes that pass the existing path and SHA-256 checks.

| Gate/state being asserted | Required gate flags | Required independently passing completion claims |
|---|---|---|
| **Q — final Engine quality** | None | `policy_qualified` (A), `synthetic_strength_qualified` (B Stage 1), `wpr_qualified` (C), plus `final_engine_qualified` as Q's own outcome receipt |
| **P — production readiness** | `gateQ` | `production_ready` as P's own outcome receipt |
| **D admission/replay** | `gateP` | `source_verified` as the admission outcome receipt |
| **D closeout** | `gateP`, `gateDAdmission` | `source_verified` and `strategic_move_elo_qualified` (B Stage 2) |
| **E — activation** | `gateQ`, `gateP`, `gateD` | `production_activated` as E's own outcome receipt |

The executable sequence is A + B Stage 1 + C → Q → P → D admission/replay → B Stage 2 → D closeout → E. The Stage 2 claim itself cannot PASS before P, D admission and source verification. The independent §9 `training_complete` claim remains separate; Plan 06 §5 does not add it as a further Gate Q prerequisite. Gate X's `external_near_sota_qualified` is independent and not required for internal activation. Missing prerequisites produce deterministic blockers; receipt-byte failures are reported separately.

This enforces existing Plan 06 §§4–5 requirements without adding a gate, evidence tier, numeric threshold or permission to run deferred work.

### Plan 06 §9 completion-claim contract

The release manifest carries ten independent fields under `completionClaims`, one for each Plan 06 §9 label. Each entry contains:
- `value`: a boolean claim value; it remains `false` until that specific requirement is fully satisfied.
- `status`: one of `PASS`, `BLOCKED`, `DEFERRED`, `NOT_RUN`, `INCOMPLETE` or `FAILED`.
- `artifactHashes`: exact Plan and Engine identities to which the status applies (expanded to the relevant policy, WPR, simulator, schema and package hashes when those artifacts exist).
- `receiptPath` and `receiptSha256` are a paired repository-relative receipt path and SHA-256 digest; both remain `null` when no receipt exists. A failed/incomplete claim may retain its own receipt without becoming a pass.
- The release guard resolves every supplied receipt inside the repository, rejects path/symlink escapes and non-files, and recomputes the digest from the actual bytes. A true claim additionally requires `PASS` and its own verified receipt.

A false value with `NOT_RUN` is not a failed test; `DEFERRED` records scheduling only; `BLOCKED` records unmet prerequisites. A status may become `PASS` only with its own complete, reproducible receipt and exact artifact identities. The ten fields are deliberately not derived from one another: in particular, training completion cannot imply policy/WPR qualification, Gate Q cannot imply source verification or Stage 2, and no technical status can imply activation.

## 6. Current implementation and gap register

This is an implementation-status snapshot, not a qualification authority. Plan 06 remains controlling; a passing software test does not pass a gate.

| Area | Present implementation | Honest status / remaining boundary |
|---|---|---|
| Modular Engine | R508 is represented by 74 registered modules; CI validates source/data hashes, deterministic builds, generated outputs and modular smoke/equivalence. | The original monolith is absent from the repository. The browser decision artifact is a library, not a complete host userscript. |
| Mechanics, scheduler and legal actions | Canonical modules own reducers, effects, resources, targeting primitives and turn scheduling. Actor-bound manifests, scheduler-bound roots and scoped sibling audits are implemented. | Only exact rule-backed scopes are supported. Diagnostic root/action coverage does not admit Tier 0 roots or prove all legal domains. |
| Actor information and feature boundaries | Public/actor-private observation boundaries and root-bound synthetic inventory manifests are implemented and tested. | Synthetic/reference inventory is not authenticated live actor inventory. Unknown, private and future fields remain excluded; unsupported domains stay unresolved. |
| Strategic Move | Frozen R455 policy/runtime and decision/feature interfaces are present. | R455 is synthetic research-only, not source-authenticated or Gate A qualified. No Strategic Move qualification is claimed. |
| WPR and population evidence | Annex A v2 evaluator code, per-cell contracts, metric/subgroup checks, split/root inventories, bootstrap receipts and six-cell matrix replay are under exact-head contract review in #122 and its focused §7.2 child #131. | #122 rebased head `b5640163` passed exact-head workflow [#47684742902](https://github.com/AEG-1/veyra-model/actions/runs/47684742902). #131's clean one-commit child `b205c16b` passed exact-head workflow [#47693544436](https://github.com/AEG-1/veyra-model/actions/runs/47693544436), including the §7.2 positive shared-cluster and negative cross-cluster canaries, modular smoke/equivalence, scale and fail-closed checks. §7.1 remains **INCOMPLETE** because the external class/roster producer, reproducible manifest and source authentication remain unresolved. §7.2's software correction is validated but remains **INCOMPLETE** until the final integrated head is reviewed; no WPR model was fitted/calibrated for confirmatory use, no final holdout was scored, and no WPR gate is passed. |
| Gate dependency and completion claims | The isolated #121 release-guard child adds machine-enforced Q/P/D admission/D closeout/E prerequisite closure; #130 adds typed, byte-verified claim-specific receipt structure. | All ten values and gate/release flags remain false. `CLAIM_GATE_VERIFIERS` remains empty; receipt structure and CI do not qualify gates. |
| Runtime safety and release | Action submission and activation remain disabled; kill-switch and release checks fail closed. | Safety flags are not gate evidence. Gates P/D/E remain unpassed and no live transport or activation is authorized. |

### Current integration graph and validation state

The integration order is strictly serialized; old PR heads and successful ancestor runs do not validate descendants.

```
main
└─ #113 72731b99 (green: #47682857692, #47682863363)
   └─ #120 6e8972b8 (green: #47683391712)
      └─ #122 b5640163 (green: #47684742902)
         └─ #131 b205c16b (green: #47693544436)
            └─ #121 (clean release-closure child to be rebased/validated)
               └─ #130 (rebase/validate after #121)
```

- **#113 — architecture/release parent.** Main-based parent head `72731b9946c2a469bf5f570468ba92c23e7fb35d`; exact-head PR-triggered run [#47682857692](https://github.com/AEG-1/veyra-model/actions/runs/47682857692) and duplicate push run [#47682863363](https://github.com/AEG-1/veyra-model/actions/runs/47682863363) passed. It remains the integration root.
- **#120 — controller topology and terminal identity.** Head `6e8972b8b97286d211c4936a6afb574024dcb9b6`, based on #113; exact-head run [#47683391712](https://github.com/AEG-1/veyra-model/actions/runs/47683391712) passed the full registered modular workflow. The legacy monolith suite is skipped because its source is absent.
- **#122 — Plan §7.1 controller-population/class-roster identity crosswalk.** Head `b5640163707fd5021cbe219bcfff7f3fded54ee7`, directly based on #120; exact-head run [#47684742902](https://github.com/AEG-1/veyra-model/actions/runs/47684742902) passed preflight, source integrity, deterministic builds/output hashes, modular smoke/equivalence, WPR scale and fail-closed release check. Keep §7.1 **INCOMPLETE**: the external class/roster producer is not registered, composition is `NOT_IMPLEMENTED`, and source authentication is deferred to Gate D.
- **#131 — Plan §7.2 shared-ancestry correction.** Cleaned to one commit, head `b205c16b99d6336cc1170c8d3b6cdb91a0fbeced`, directly based on #122. It changes only the evaluator cardinality logic, positive/negative root-cluster canaries and integrity/byte metadata. Exact-head run [#47693544436](https://github.com/AEG-1/veyra-model/actions/runs/47693544436) passed source integrity, builds/output hashes, full modular smoke/equivalence, WPR scale and fail-closed release validation. The absent legacy monolith suite remains skipped. §7.2's software correction is validated; keep §7.2 **INCOMPLETE** until final integrated-head review.
- **#121 — gate dependency closure.** The prior branch head `3924fec81fdd46bc02f0d93a5343c7da29246bba` passed [#47674592011](https://github.com/AEG-1/veyra-model/actions/runs/47674592011) on older ancestry, but contains inherited WPR and stale shared snapshots. Carry only the release guard, dependency tests, release manifest and compact CURRENT_ENGINE cleanup onto the final #131 head; recompute registry totals and reconcile docs. Run exact-head CI.
- **#130 — Plan §9 completion-receipt semantics.** Corrected head `c2d5d5da9a3fc47d9d1cd93f9bf9b45ce6f6199c` passed [#47684047638](https://github.com/AEG-1/veyra-model/actions/runs/47684047638), including typed/byte-verified receipt checks, modular smoke/equivalence, WPR scale and fail-closed release check. Its current base is the old #121 head; rebase only after #121 is integrated/validated.
- **Supporting children.** #127's API-binding table is integrated into #113; #128's source-pin repair is integrated into #120. Their earlier checks do not validate updated parent/descendant heads.

Keep all PRs draft until the final integrated exact-head workflow and review are green. Do not merge sibling/stale ancestry independently. A passing software workflow is not a Plan gate pass.

### Plan 06 §7.1/§7.2 contract boundaries

The §7.1 bundle has ten independent identities: Engine, Policy, WPR model, feature schema, simulator, opponent policy, controller population, class/roster contract, configuration and data manifest. The population-domain digest can bind controller/population fields, but it does not substitute for a reproducible class/roster manifest. Calibration remains additional provenance, not a replacement identity. The full bundle must be bound and independently revalidated through the source rows, split manifest, model-selection receipt, calibration binding, cell evidence and six-cell matrix boundary. Until every nested receipt passes exact-head adversarial tests, the status is **INCOMPLETE**.

For §7.2, one exact root hash may map to only one independent cluster; multiple distinct exact roots may map to the same cluster. A reverse cluster→single-root bijection is invalid. Split/sample/bootstrap independence is counted by unique cluster IDs, not by the number of root hashes or rows.

No Tier 0/1/2 research, pinned-data/final-holdout access, model fitting/calibration, source capture, promotion, action submission or activation is authorized by this document. All Plan thresholds, population definitions, sample floors, split/bootstrap rules, evidence tiers, gate dependencies and release permissions remain unchanged.

### Plan 06 §7.1 population and class/roster identity crosswalk

The WPR evaluator maps the ten required Plan 06 §7.1 identities one-to-one to each cell artifact manifest. The existing `populationContract` is the controller-population identity; `classRosterContract` is the separate tenth identity. The evaluator additionally carries `calibration` as provenance, not as a substitute Plan identity.

- `populationContract` is recomputed from the complete validated population-domain contract: population ID and mode, candidate/opponent/game-managed teammate policy identities, ally/enemy Engine/game-AI/player counts, and starting-alive counts. Cell and matrix validation reproduce the digest.
- `classRosterContract` binds the ordered twelve-class supported universe and a roster-manifest SHA-256. The current producer is explicitly `external_manifest_not_registered_in_repository`, composition status is `NOT_IMPLEMENTED`, and source authentication is `unauthenticated_until_gate_d`. Its opaque manifest hash is a content identity only; it does not reproduce actual roster composition or authenticate its source. This class/roster sub-identity therefore remains **INCOMPLETE** until the external manifest schema/producer is registered and its source is handled under the read-only Gate D boundary.
- Binary and non-binary source rows carry the canonical `classRosterContract` body and digest. The row digest binds them; the split manifest, model-selection receipt, calibration binding, cell sample, metric-evidence binding and six-cell matrix independently carry or replay those identities. The matrix requires the same canonical class-roster contract in every cell and recomputes class evidence from final-test rows.

The V2 artifact bundle has eleven entries: the ten independent identities specified by Plan 06 §7.1 plus the evaluator's additional `calibration` provenance binding. The complete chain has passed its current synthetic evaluator CI, but that tooling pass does not authenticate the external roster producer or close the class/roster sub-identity.

## 7. Execution order and deferral

1. Complete the implementation-facing Product Architecture and Gate Map under Plan 06 §§4–5, including the exported API/maturity table and explicit gate dependencies.
2. Review the existing stacked contract work only to remove demonstrated architecture/receipt blockers and produce one clean, exact-head-validated integration. Do not create sibling implementations or convert evaluator tooling into evidence claims.
3. Keep Tier 0, Tier 1 and Tier 2 evidence research **[SKIPPED — DEFERRED RESEARCH]**. Section 6 Phases 1 and 2 remain defined and unchanged; they are not active until the user changes the schedule.
4. Do not open pinned data, run captures, train/calibrate/qualify, promote, submit live actions or activate production without the Plan 06 gate sequence and explicit release authorization.

## 8. Source map

- [Implementation API bindings and maturity](IMPLEMENTATION_API_BINDINGS.md) — exact exported entry points, ownership and maturity boundaries.
- [Operating Plan 06](../PLAN.md) — sole requirements and numeric-acceptance authority.
- [Current work status](../work/STATUS.md) — active scheduling and current handoff.
- [Current Engine manifest](../work/CURRENT_ENGINE.json) — frozen Engine/Plan/build identity.
- [Modular build architecture](MODULAR_BUILD_ARCHITECTURE.md) — module graph, outputs and build constraints.
- [Engine and source contract](ENGINE_AND_SOURCE_CONTRACT.md) — deferred Gate D source/API contract.
- [Evidence and qualification](EVIDENCE_AND_QUALIFICATION.md) — tier meanings and gate interpretation.
- [Production release manifest](../qualification/production-release.json) — fail-closed release state.
