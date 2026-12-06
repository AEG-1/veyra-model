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
| WPR | Estimate win probability for one frozen population/policy/simulator; fit calibration and evaluate independently per population | `training/wpr/`, WPR portions of `training/pipeline/`, Annex A evaluator and evidence contracts | An action selector, a shared cross-population probability model, or a substitute for Strategic Move qualification |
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

### API bindings and implementation maturity

The following table binds the logical component boundaries above to the current R508 modular source exports. Function names are exact public module exports; they are implementation entry points, not independent product or gate authorities. “Implemented” means the software path exists, not that its entire supported domain is source-authenticated or qualified.

| Logical boundary | Public entry point and source | Input ownership → output | Maturity and hard boundary |
|---|---|---|---|
| Canonical legal-action domain | `createNativeLegalActionProvider`, `createNativeCatalogStochasticSearchRuntime`, `validateNativeTargetCoverage` — `src/actions/native_action_catalog.js` | Provider construction binds the canonical catalog, availability/target/action-envelope callbacks, optional runtime inventory provider and callback-echo rules. The returned provider takes `(roster, actorId, context)` and returns an actor-scoped candidate set plus completeness, runtime-inventory provenance and per-skill unresolved dispositions. | **Canonical Engine implementation.** A set is complete only when `completeActionSet === true`; a class-kit fallback is explicitly not an observed actor inventory. Unsupported or unresolved domains remain quarantined. The provider records `sourceAuthentication: integration_unverified`; it does not itself authenticate a live server action set. |
| Offline actor inventory and synthetic roots | `createVeyraOfflineSelfPlayNativeLegalActionProviderR501`, `createVeyraOfflineSelfPlayDecisionRootReceiptR511`, `createVeyraOfflineSelfPlaySyntheticRootClusterReceiptR512`, `auditVeyraOfflineSelfPlayLegalActionSiblingsR514` — `src/entry/headless_automator_entry.js` | The provider consumes a complete native roster, actor ID and Engine-created decision context; R511 additionally requires mode, side order, phase, scenario, cluster, seed, every actor manifest and the initial cycle-eligibility snapshot. R512 consumes at least two explicit root specifications. R514 independently reconstructs the audited sibling domain and compares multiplicities. Outputs are provider metadata, content-addressed decision/root-cluster receipts and per-skill sibling audit records. | **Tier 1 synthetic diagnostics only.** Receipts explicitly set `rootAdmissionEnabled: false`, `tier0Eligible: false` and `qualificationEligible: false`. Distinct synthetic signatures are not statistical independence or source authentication; these exports do not admit Tier 0 roots. |
| Strategic Move selector | `chooseStrategicMoveR455Runtime`, `r455RuntimeActionFeatures`, `assertR455ActorTokenKnownness` — `src/strategy/r455_policy_runtime.js` | Takes the decision state, actor ID, supplied legal-action set, resolvers and selector options; validates explicit actor token/token-maximum knownness; builds the frozen R455 feature vector and delegates ranking to the Strategic Move policy. Output is the chosen action and policy decision trace. | **Frozen synthetic research policy.** The exported policy metadata says `sourceDomainAuthenticated: false` and `productionSubmissionEligible: false`. It ranks the supplied candidate set; it does not expand legality or turn WPR into action value. No Gate A qualification is claimed. |
| WPR population and evaluator | `validatePopulationDomain`, `fitWprPopulationCalibration`, `validateWprCellEvidenceV2`, `evaluateWprCellV2`, `qualifyWprMatrixV2` — `training/wpr/engine_selfplay_wpr_population_r419.js` | Population validation consumes a canonical population-domain body; cell validation consumes binary evidence, split/model/calibration receipts and artifact identities; evaluation returns per-cell metrics and evidence; the matrix function consumes exactly six cell results. | **Evaluator engineering, not a qualified model.** The validation/evaluation functions enforce contracts and thresholds, but no six-cell qualification-population model fit, calibration run or final-holdout score is claimed. The exact §7.1 receipt-chain gap is recorded below. |
| Headless decision orchestration | `createVeyraHeadlessAutomator` — `src/entry/headless_automator_entry.js` | Construction requires match/viewer identity, side, a complete native `engineInputProvider`, a legal-action provider and either the repository transport or an injected transport. It exposes the agent's start/stop/tick/status controls and a bounded event journal. | **Research/shadow orchestration.** It composes components; it is not a mechanics authority, source-authentication authority or production host integration. The present release lock remains closed. |
| Browser decision package | `src/entry/player_decision_kernel_r508.js` | Exports the portable Engine, native action, availability, target/envelope, Strategic Move and SHA-256 modules through a browser-safe decision-kernel interface; training and WPR receipts are excluded from the browser artifact. | **Decision library only, not a complete userscript.** `runtime/browser/host_adapter.js` is absent. A browser build or a functioning decision library does not establish Gate P or authorize host-side action submission. |
| UI status/control panel | `mountVeyraStatusPanel` — `ui/src/panel.mjs` | Takes a root DOM element, an injected client exposing `getStatus()` and optionally `getCompactPolicyInfo()`, `start()`, `stop()` and `tickNow()`; returns the mounted host element plus `refresh()` and `destroy()`. | **Presentation component implemented.** Its registered smoke test proves Start/Tick remain disabled until both `productionSubmissionEnabled` and `activationAuthorized` are true, while Stop remains available when provided. It does not implement the game-page host adapter, native observation/inventory, action transport or the original game UI. |
| Source-state and actor-inventory adapter | `normalizeGameClientBattleState`, `createGameClientRuntimeSkillInventoryProvider` — `runtime/adapters/game_client_state_adapter_research244.js` | Normalizes one `ok:true` state response plus explicit page user/side mappings; runtime skill inventory is taken from `me.skills` only when the response proves the current living viewer owns the turn and the user/battle-key mappings agree. | **R244 research adapter.** It binds the current viewer, not an arbitrary actor's private inventory, and does not establish opponent/teammate private skills or complete production host coverage. |
| Source-action transport prototype | `createGameClientActionTransportResearch245`, `runGameClientEngineTurnResearch245` — `runtime/adapters/game_client_action_transport_research245.js` | The runner accepts the current payload, viewer identity, complete engine roster and native-ID/page-key mapping, legal-action provider, selector and transport. It verifies roster parity and chosen-action membership; the transport distinguishes accepted, rejected and ambiguous response classes and has a submission ledger. | **R245 research prototype.** The runner returns `shadow_only` while `PRODUCTION_SUBMISSION_RELEASE_LOCK.enabled === false` and deliberately does not call `transport.submit()`. The adapter is not production-authorized. |
| Release/readiness controls | `inspectReadinessR459`, `inspectOperationalHealthR459` — `runtime/safety/production_runtime_controls_r459.js` | Consumes runtime config, release lock, kill switch, artifact hashes, offline test receipts, rollback manifest and the Engine's offline-freeze inspection; returns readiness checks and an inactive/incomplete status. | **Fail-closed control plane.** Readiness can report staged-inactive, never live-action authorization; outputs keep `liveActionSubmissionEnabled: false` and `activationAuthorized: false`. They do not prove Gate P or Gate E has passed. |

The API table is a binding map, not an assertion that all interfaces form one already-complete production call chain. In particular, the R244/R245 adapters remain research code, the R455 policy remains synthetic-only, the R511/R512 roots remain non-admitted, and the browser decision kernel lacks its host adapter.

## 3. Interface and artifact contracts

The following are logical minimum contracts derived from Plan 06 and the existing module boundaries. They do not imply that every existing call currently serializes a single shared schema. Where an implementation does not yet produce a required field or independently reproducible artifact, the corresponding evidence remains incomplete.

| Contract | Required bound information | Validation / failure behavior |
|---|---|---|
| Engine identity | Engine/source revision; canonical rules/data hashes; simulator/build identity; relevant module registry identity | A mismatched or unregistered dependency blocks reproducible evaluation/build |
| Population contract | The canonical `validatePopulationDomain()` body binds population ID/mode, source/label/seed declarations, candidate/opponent/teammate policy IDs, versions and config hashes, ally/enemy Engine/game-AI/player controller counts, and starting-alive counts. Its `populationContract` digest covers that body only; class/roster and other artifact hashes are separate identities. | Independently recompute the population digest; reject unsupported/mixed cells or any controller-topology mismatch. Never infer class/roster identity or the other §7.1 artifact hashes from this digest |
| Decision root | Actor and side; decision/turn/phase identity; full roster/state snapshot; explicit known/unknown values; native scheduler context; root ancestry/cluster and seed; population context. An exact initial-state SHA-256 identifies bytes; the `initialStateCluster` identifies independent ancestry. | One exact root hash must map to one cluster, but multiple distinct exact root hashes may share a cluster (mirrored/derived roots). Split membership is disjoint by both hash and cluster; sample floors, subgroup roots and whole-root bootstrap count unique cluster IDs only. Missing/inconsistent roots remain quarantined |
| Legal-action set | Root ID/digest; complete candidate inventory; per-action actor, skill/action kind, resource/cost, target/recipient set, slot/mode/availability conditions; evidence origin; completeness status | Compare exact multiplicities; record missing, extra, duplicate and unverified siblings separately; incomplete sets are quarantined |
| Observation and feature vector | Actor-observable source fields only; explicit feature schema/version/hash; value provenance; root/action binding | Unknown/private/future fields remain excluded from policy features; schema or digest mismatch rejects the row |
| Strategic Move result | Root/action-set identity; selected action and ranked alternatives; frozen policy/model/feature hashes; deterministic seed and evaluation configuration; value/counterfactual trace as applicable | Result is not a legal-action certificate or accepted-action record; policy comparisons require independent holdout evidence |
| WPR model and calibration | Cell identity; frozen WPR model and feature-schema hashes; policy/simulator/population identities; training, model-selection and calibration root/cluster inventories; calibration method and artifact. The calibration binding is additional provenance, not a substitute for any Plan §7.1 identity. | Independently reproduce the model, population and calibration bindings; keep training/model-selection/calibration/final-test partitions disjoint by both exact root hash and ancestry cluster. Refit/replay mismatch fails closed |
| WPR final evaluation | The ten distinct Plan §7.1 identities; decisive binary rows and a separate draw/other non-binary audit; exact final-test cluster and root inventories; natural prevalence; raw/calibrated predictions; reliability, point, subgroup and whole-cluster bootstrap evidence. Calibration remains an additional eleventh provenance hash. | Revalidate the complete identity set, row bodies and the binary-plus-non-binary final-test inventory at cell and matrix boundaries. Non-binary records remain outside binary metrics/floors/bootstrap. The present nested split/model-selection/calibration receipt chain remains **INCOMPLETE** until each nested receipt independently binds and revalidates the required identity bundle; an outer cell digest cannot substitute |
| Gate evidence receipt | Gate and Plan identity; exact artifact hashes; input/output receipt digests; counts and eligibility; required point/interval/subgroup evidence; parent receipts; explicit status | Gate status is derived only from its own complete required evidence and dependencies; no retroactive pass from a different artifact hash |
| Runtime/host contract | Current actor/turn identity; full state and actor inventory provenance; safe target/action envelope; request identity; expected turn; acceptance or ambiguity record | No submission unless the independent release authority permits it; ambiguous responses trigger fresh state reconciliation |
| Production release manifest | Current Plan SHA-256; Engine/policy/WPR/config/package hashes; per-gate qualification flags; the ten independent Plan 06 §9 completion claims (`training_complete`, `policy_qualified`, `wpr_qualified`, `synthetic_strength_qualified`, `external_near_sota_qualified`, `source_verified`, `strategic_move_elo_qualified`, `production_ready`, `final_engine_qualified`, `production_activated`); each claim's status, exact artifact hashes and receipt SHA-256 | Any stale Plan or artifact identity, missing gate, missing host integration, absent required receipt or false authorization keeps release blocked; one claim never implies another |

### Plan 06 §7.1 artifact-identity crosswalk and receipt status

Plan 06 §7.1 names ten distinct identities. The logical six-cell population envelope is not one digest that subsumes all ten. The intended per-cell identity mapping is:

| Plan 06 identity | Canonical per-cell field | Required canonical source |
|---|---|---|
| Engine | `artifactHashes.engine` | Exact frozen Engine/source and canonical data identity |
| Policy | `artifactHashes.policy` | Exact frozen Strategic Move policy artifact |
| WPR model | `artifactHashes.wpr` | Exact frozen WPR model artifact |
| Feature schema | `artifactHashes.featureSchema` | Digest of the ordered feature-name/schema contract |
| Simulator | `artifactHashes.simulator` | Exact simulator implementation/configuration identity |
| Opponent policy | `artifactHashes.opponentPolicy` | Exact opponent policy identity/version/configuration |
| Controller population | `artifactHashes.populationContract` | Digest returned by `validatePopulationDomain()`: population/mode, source/label/seed protocol, policy identities, controller counts and starting-alive counts |
| Class/roster | `artifactHashes.classRosterContract` | Separate digest of the canonical class/roster contract; the current draft body declares the ordered twelve-class universe and a roster-manifest hash |
| Configuration | `artifactHashes.configuration` | Exact evaluation/runtime configuration identity |
| Data manifest | `artifactHashes.dataManifest` | Exact data/source manifest identity |

The existing calibration identity (`artifactHashes.calibration`) is additional provenance required by the WPR calibration contract; it is not a replacement for the class/roster identity and does not change the ten-item Plan list.

The current #113 parent source predates the separate class/roster digest. The draft #122 child adds `classRosterContract` and an eleven-key artifact-hash map, and propagates the identity through binary/non-binary rows, cell sample evidence and the matrix validator. That is a necessary improvement, but it does **not yet close** the nested receipt chain:

- The split-manifest body binds the class/roster body and root/cluster partitions, but does not independently carry the complete ten-identity bundle plus calibration.
- The model-selection receipt binds the cell population identity, selected/candidate WPR models, selection metadata, root rows and class/roster body/digest; it does not independently carry the full Engine, policy, feature-schema, simulator, opponent-policy, configuration, data-manifest and calibration bundle.
- The calibration binding covers the WPR model, training rows, feature schema, population contract, calibration artifact and training/calibration root inventories; it does not independently bind the full Plan identity set or the class/roster body.
- The proposed `rosterManifestSha256` is a digest field, not source authentication. Its referenced manifest still needs a canonical body/schema, producer identity and declared scope so that the roster identity is independently reproducible rather than an opaque caller-supplied hash.
- At the reviewed #122 head, the registered positive six-cell fixture manually assembles cell/sample evidence for matrix testing; the direct cell-validator probes stop at the expected sample-floor failure. A successful public `validateWprCellEvidenceV2()` path at its prescribed synthetic fixture floors is still required to demonstrate end-to-end cell-level identity propagation.

Therefore the architecture target is to bind the same canonical ten-identity set (plus separate calibration provenance) into the split manifest, model-selection receipt, calibration binding, binary and non-binary rows, cell evidence and six-cell matrix, and independently reproduce it at every boundary. **Current receipt-chain status: INCOMPLETE.** A re-signed outer cell/metric digest cannot make a nested receipt complete. Issue #118 remains open; no final holdout access, model qualification or gate pass is authorized by this evaluator-contract work.

### Evidence lineage and data flow

A root's lineage must remain visible from the source or declared synthetic assumption through the final evaluator output. Root clusters represent shared initial-state ancestry, including paired seeds, mirrored seats and derived scenarios. Different row IDs do not create independent samples. One exact initial-state hash has one cluster assignment, while multiple exact hashes may share an ancestry cluster; the cluster ID, not root-hash cardinality, defines the independent sampling/bootstrap unit.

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
- Training, model selection, calibration and final-test partitions are pairwise disjoint by both ancestry cluster and exact initial-state hash. One exact root hash maps to one cluster, while distinct exact hashes may share a cluster. Unique cluster IDs—not root-hash or row counts—govern independent sample floors and whole-root bootstrap units.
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
| **D — source verification** | P passed; only then may the designated read-only source-verification work begin | Source integrity/admission, authenticated actor and action provenance, accepted-action evidence, replay and reconciliation; exact cohort admission | After P; cannot close before B Stage 2. **DEFERRED / NOT RUN:** do not open the pinned dataset or capture live data in this design cycle |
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

### Plan 06 §9 completion-claim contract

The release manifest carries ten independent fields under `completionClaims`, one for each Plan 06 §9 label. Each entry contains:
- `value`: a boolean claim value; it remains `false` until that specific requirement is fully satisfied.
- `status`: one of `PASS`, `BLOCKED`, `DEFERRED`, `NOT_RUN`, `INCOMPLETE` or `FAILED`.
- `artifactHashes`: exact Plan and Engine identities to which the status applies (expanded to the relevant policy, WPR, simulator, schema and package hashes when those artifacts exist).
- `receiptPath` and `receiptSha256` are a paired repository-relative receipt path and SHA-256 digest; both remain `null` when no receipt exists. A failed/incomplete claim may retain its own receipt without becoming a pass.
- The release guard resolves every supplied receipt inside the repository, rejects path/symlink escapes and non-files, and recomputes the digest from the actual bytes. A true claim additionally requires `PASS` and its own verified receipt.

A false value with `NOT_RUN` is not a failed test; `DEFERRED` records scheduling only; `BLOCKED` records unmet prerequisites. A status may become `PASS` only with its own complete, reproducible receipt and exact artifact identities. The ten fields are deliberately not derived from one another: in particular, training completion cannot imply policy/WPR qualification, Gate Q cannot imply source verification or Stage 2, and no technical status can imply activation.

## 6. Current implementation and gap register

This is a snapshot of the repository state associated with this design, not a new qualification authority.

| Area | Existing implementation/evidence | Remaining gap / honest status |
|---|---|---|
| Modular Engine | R508 source is represented by 74 registered modules; CI verifies source/data hashes, deterministic builds, generated-output hashes and modular smoke/equivalence tests | Original 12.8 MB monolith is not committed, so its historical 107/107 fast and 76/76 slow suites are local-only rather than GitHub-replayed |
| Mechanics and scheduler | Canonical core modules own reducers, effects, resources, targeting primitives and turn scheduling | Only exact rule-backed scopes are complete; unsupported/unknown domains remain quarantined |
| Root and legal-action coverage | Actor-bound manifests, scheduler-bound receipts, synthetic root clusters and scoped sibling audits exist | Recorded matrix baseline is 0/960 complete candidate domains and zero Tier 0 roots admitted; Tier 1 diagnostics do not satisfy canonical admission |
| Strategic Move | Frozen R455 policy/runtime and decision/feature/evaluation modules are present | Existing R455 remains synthetic-only and not source-authenticated or production-eligible; no Gate A pass is claimed |
| WPR | The canonical integration parent is PR #113. Its current children separate controller topology/terminal identity (#120), class/roster artifact identity (#122), shared root ancestry (#124), and release dependency closure (#121). The intended implementation order is #113 → #120 → #122 → #124 → #121; #126 is a docs-only child of #113. #125 is closed unmerged as a superseded root-cluster duplicate. | #124 is the sole open §7.2 implementation, stacked on #122 head `6fb30501`; exact-head workflow #47613855514 is running. Its reviewed diff preserves one exact root hash→one cluster, allows multiple exact hashes in one cluster, and tests the public cell/split boundary. Superseded #125 head `276a635f` did pass workflow #47613995919, but was closed unmerged because #124 is based on the newer evaluator head and has stronger validation; do not treat #125 as integrated. #113 head `c8a0c212` remains 50 commits ahead and one behind current `main`; its old run #47607883741 predates the required rebase. #120 head `bed92063` run #47609916107 failed source-integrity before builds/tests. #122 head `6fb30501` run #47611394510 passed tooling/scale/release checks on the previous root-cluster semantics, but review changes remain on nested receipt completeness and the positive public cell-validator path. #121 run #47610783849 passed only its pre-rebase dependency head. This is evaluator/architecture engineering only: no WPR model fit, calibration run, final-holdout score or qualification is claimed; CI and synthetic timing are not model evidence |
| Browser decision build | Browser-portable decision kernel is generated without Node built-ins or training pipeline | It is a library, not a complete userscript; the required `runtime/browser/host_adapter.js` is not present |
| Runtime safety | Default controls keep action submission disabled and the kill switch engaged; UI controls remain unavailable unless independently authorized | These controls are safety boundaries, not evidence that Gate P/D/E have passed |
| Release manifest | Current gate and authorization flags are fail-closed; the ten Plan 06 §9 completion claims are separately represented with false values, explicit states, Plan/Engine hashes and null receipts | Extend each claim's artifact binding as its policy/WPR/simulator/schema/package artifacts are created; a claim cannot pass without its own immutable receipt. The release builder still checks exact Plan identity before evaluating release blockers |

### Release identity

The authoritative current Plan 06 SHA-256 is `82b4c33264ecac373e300b597f4f5993b06df5fda02b84a9407ec5eb4874d08a`. The release manifest, module registry and current Engine manifest must bind this exact value. A stale Plan hash is an identity failure, even when all gate flags are false; the release builder must remain fail-closed and identify the mismatch explicitly.

## 7. Recommended execution order after this design

1. Review and accept this architecture/gate map against Plan 06 §§4–5 without changing Plan requirements or numeric thresholds.
2. Continue only implementation work that is authorized by the active status and does not violate the Tier 0/1/2 deferrals or the no-training/no-capture boundary.
3. Before any WPR model work resumes, finish evaluator-contract review, ensure all four root partitions are independently evidenced, and establish Annex A scale/runtime feasibility without using final holdout data for tuning.
4. Resume Tier 0/1/2 work only when explicitly rescheduled; preserve all original gate criteria and dependencies.
5. Do not proceed to production package activation or live action submission until every required gate and exact-hash authorization is independently satisfied.

## 8. Source map

- [Operating Plan 06](../PLAN.md) — sole requirements and numeric-acceptance authority.
- [Current work status](../work/STATUS.md) — active scheduling and current handoff.
- [Current Engine manifest](../work/CURRENT_ENGINE.json) — frozen Engine/Plan/build identity.
- [Modular build architecture](MODULAR_BUILD_ARCHITECTURE.md) — module graph, outputs and build constraints.
- [Engine and source contract](ENGINE_AND_SOURCE_CONTRACT.md) — deferred Gate D source/API contract.
- [Evidence and qualification](EVIDENCE_AND_QUALIFICATION.md) — tier meanings and gate interpretation.
- [Production release manifest](../qualification/production-release.json) — fail-closed release state.
