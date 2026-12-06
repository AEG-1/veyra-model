# Implementation API bindings and maturity

**Authority:** This is a companion to the [Plan 06 product architecture and gate map](PRODUCT_ARCHITECTURE_AND_GATE_MAP.md) and the locked [Operating Plan 06](../PLAN.md). It records the implemented code boundaries visible at the Plan 06 integration-parent baseline. It does not add qualification criteria, authorize deferred research, or change release controls.

## Reading the maturity column

- **Implemented software interface** means the function is present and its local code contract is inspectable. It does not mean its inputs are source-authenticated, its evidence qualifies a gate, or it is production-ready.
- **Partial / contract incomplete** means the code path exists but one or more Plan-required identities, independent receipts, source mappings, or end-to-end contracts are not yet complete.
- **Research-only / non-production** means the implementation is useful for offline evaluation or interface research but is not an authorized production integration.

## Exported API map

| Logical boundary | Actual entry point and source | Inputs and ownership | Outputs and maturity |
|---|---|---|---|
| Native legal-action domain | **createNativeLegalActionProvider** and **createNativeCatalogStochasticSearchRuntime** — src/actions/native_action_catalog.js | Factory options supply evidence-bearing availability, target, action-envelope and (when required) runtime skill-inventory providers, plus the canonical catalog, resolvers, ruleset identity and limits. The returned legal-action provider is called with a complete native roster, actor ID and decision context. The stochastic-search factory composes that provider with the native stochastic search runtime and its runtime options. | `createNativeLegalActionProvider({...})` returns a callable provider: `provider(roster, actorId, context)` returns the legal-action array, with `_nativeDecisionMetadata` attached non-enumerably. Its separate `provider.forValueObservation(roster, actorId, perspectiveSide, context, actorKnownSkills)` projection returns the frozen `{ actorId, complete, evidence, legalActions, actorKnownSkills }` value-observation object. `createNativeCatalogStochasticSearchRuntime({...})` composes a provider internally with `createNativeStochasticSearchRuntime(...)` and returns the stochastic-search runtime object, not the provider function. **Implemented software interface**; completeness still depends on the supplied evidence-bearing callbacks and exact supported rules. |
| Offline self-play actor inventory and legal actions | **createVeyraOfflineSelfPlayNativeLegalActionProviderR501** — src/entry/headless_automator_entry.js | Factory option: unresolved-availability policy. At each call it binds an actor from the complete native roster and an Engine-created decision key/state digest; actor loadout manifests are explicit synthetic inputs. Availability and target projections are supplied to the native legal-action catalog. | Returns a callable native provider with provider identity/configuration and factories for actor-loadout manifests, scheduler-bound root receipts, root-cluster receipts and sibling audits. Its inventory evidence is explicitly synthetic/reference-scoped; the provider marks Tier 0 root admission disabled. **Implemented offline interface; research-only evidence.** |
| Scheduler-bound decision root | **createVeyraOfflineSelfPlayDecisionRootReceiptR511** — src/entry/headless_automator_entry.js | Requires legal-action provider, complete roster, 1v1/5v5 mode, side order, actor ID, phase, scenario ID, initial-state cluster, seed, complete actor-loadout-manifest set and explicit initial-cycle eligible actor IDs. | Returns a content-addressed root receipt containing actor/decision identity, roster digest, native initiative/scheduler state, inventory provenance, Engine decision binding, skill dispositions and generated legal actions. The receipt explicitly sets rootAdmissionEnabled=false and tier0Eligible=false; it does not prove backend legality or exhaustive siblings. **Implemented receipt interface; Tier 1 synthetic-only.** |
| Independent legal-sibling audit | **auditVeyraOfflineSelfPlayLegalActionSiblingsR514** — src/entry/headless_automator_entry.js | Requires the non-admitted R511 receipt, exact roster/mode, all actor loadout manifests and a fresh canonical action-envelope provider. It checks receipt/roster/manifest/decision-binding consistency before independently evaluating declared skill dispositions and action siblings. | Returns per-skill coverage and missing/extra candidate audit information. It is a synthetic completeness diagnostic, not Gate A evidence or authenticated source parity. **Implemented offline audit; research-only.** |
| Strategic Move selector | **chooseStrategicMoveR455Runtime**, **r455RuntimeActionFeatures** and **assertR455ActorTokenKnownness** — src/strategy/r455_policy_runtime.js; exposed by src/runtime/r455_policy_binding_r508.js | Selector input is the Strategic Move decision input: state/actor identity, observation and candidate legal actions, with deterministic policy options. Feature generation maps an observation/candidate into the frozen R455 feature vector. The knownness guard requires explicit, valid actor token and token-maximum fields. | The selector delegates to the Strategic Move policy with the frozen R455 model and returns its action-ranking/value report. The feature helper returns the model feature record; the guard throws on missing, null or malformed token inputs. R455 is a frozen synthetic research policy, not source-authenticated, Gate A qualified or production eligible. **Implemented software interface; not qualified.** |
| Strategic Move counterfactual evaluation | **runPairedCounterfactualSimulations** and **runCounterfactualActionComparison** — src/strategy/strategic_counterfactual_runner_research173.js; **runActorObservableCounterfactualRobustness** — src/strategy/strategic_observable_counterfactual_research267.js; **createNativeCounterfactualLegalActionsProvider** — research/counterfactual/native_counterfactual_adapter_research236.js; exposed through the corresponding headless component namespaces | The paired runner accepts explicit scenarios, caller-certified legal-action provider and its identity/configuration, opponent-policy identity/version/configuration, perspective and bounded search controls; it runs material-baseline and Strategic Move search branches. Candidate comparison additionally requires an explicit continuation policy and full-information diagnostic mode. Observable robustness requires a declared hidden-state completion set, at least two scenarios and actor-observable continuation; it verifies identical actor-visible observations and candidate alternatives across completions. The native adapter bridges a supplied native provider only for the runner's bounded supported action and target scope. | Returns paired branch rows/traces and candidate-level terminal-utility ranking/regret; observable robustness returns cross-completion maximin ranking and withholds recommendations for synthetic, incomplete or tied cases. These are bounded research interfaces: provider completeness is caller-certified, source/server legality parity is unauthenticated, unsupported mechanics remain excluded, and no Gate A qualification is established. **Research-only; not a universal action simulator or qualification API.** |
| WPR population contract | **validatePopulationDomain** and **populationContractSha256** — training/wpr/engine_selfplay_wpr_population_r419.js | Accepts the versioned population-domain contract: population ID, 1v1/5v5 mode, source/label/seed protocol, candidate/opponent/optional teammate policy identities and config hashes, simulator version, controller counts and starting-alive counts. | Returns a frozen normalized contract plus its canonical SHA-256. This populationContract digest binds the WPR population/controller domain. It does **not** bind a class-roster manifest or the full Plan §7.1 artifact bundle. Class/roster identity is a separate requirement and must not be inferred from the population digest or a supported-class vocabulary. **Implemented domain validator; separate class/roster crosswalk remains incomplete at this parent baseline.** |
| WPR cell, calibration and matrix evaluation | **validateWprCellEvidenceV2**, **evaluateWprCellV2** and **qualifyWprMatrixV2** — training/wpr/engine_selfplay_wpr_population_r419.js | Cell validation accepts population/mode, rows, split manifest, frozen model, supported class IDs, artifact hashes, calibration binding, evaluation manifest, model-selection evidence and non-binary audit. Cell evaluation consumes validated evidence and preregistered bootstrap settings; matrix qualification consumes exactly six cell results. | The main-based parent baseline remains **PARTIAL**. The dependent implementation lane adds direct per-row and matrix-boundary checks for the complete ten-key §7.1 artifact identity, retains row digests and includes a public cell-validator/six-cell positive matrix fixture. Do not call the ten-identity receipt chain complete until split, model-selection and calibration identities are independently replayed and tamper-tested, and the complete exact-head suite passes. |
| Headless orchestration | **createVeyraHeadlessAutomator** — src/entry/headless_automator_entry.js | Options include match/account/side identity, Engine input provider, legal-action provider, resolvers, strategy/selector, transport, polling and journal callbacks/configuration. The Engine input provider owns the complete native state and ID mapping; the legal-action provider owns evidence-bearing candidate generation. | Returns a controller exposing start/stop/tick/retry, status and journal operations. It composes the supplied selector and R245 transport; orchestration does not establish qualification or authorize submission. **Implemented orchestration interface; live path remains release-locked and non-production.** |
| Current-viewer state and inventory adapter | **normalizeGameClientBattleState** and **createGameClientRuntimeSkillInventoryProvider** — runtime/adapters/game_client_state_adapter_research244.js | The normalizer accepts one server state payload plus viewer side/account and optional page-layout diagnostics. The inventory-provider factory accepts configurable context-key names and returns a callback that consumes that same-response state, mapped actor/account IDs and viewer/turn context. | Normalization returns a typed current-viewer decision snapshot, full server roster, viewer skill inventory and rule-derived target pools while keeping visible UI slots separate. The inventory callback supplies only the living current viewer's own skill names and rejects actor/account/turn mismatches. It does not infer teammate/opponent private inventories. **R244 research adapter; partial and non-production.** |
| Current-turn evaluation and action transport | **runGameClientEngineTurnResearch245** and **createGameClientActionTransportResearch245** — runtime/adapters/game_client_action_transport_research245.js | Turn evaluation accepts the current payload, page account/side, Engine input provider, native legal-action provider, resolvers, selector and transport. The transport factory accepts `fetchImpl`, `cryptoImpl`, `URLSearchParamsCtor`, `endpoints` and `csrfProvider`; it creates and owns its submission ledger and kill switch internally. | Turn evaluation validates current-turn eligibility, full native roster and native-ID/page-key mapping before ranking, then returns a not-ready or decision/submission result. Transport exposes state/CSRF reads, submit and fresh-state reconciliation; ambiguous POST outcomes require reconciliation rather than blind retry. Its production release lock is disabled in this repository. **R245 research adapter; non-production and submission hard-locked.** |
| Gate P readiness and operational checks | **inspectReadinessR459** — runtime/safety/production_runtime_controls_r459.js | Accepts runtime config, release lock, kill switch, artifact hashes, offline-test receipts, rollback manifest and the Engine offline-freeze inspection. | Returns a named check list and package-readiness status. Its result always keeps liveActionSubmissionEnabled=false and activationAuthorized=false; Gate E remains the only activation authority. **Implemented safety/readiness interface; it cannot grant release permission.** |
| Browser decision artifact | **player_decision_kernel_r508.js** — src/entry/player_decision_kernel_r508.js; generated from the registered browser-decision build | Exposes browser-portable decision-library behavior without Node built-ins or the training pipeline. It is not the full headless host integration. | A browser decision library only, **not a complete host userscript**. The host adapter/injection and production operational integration remain absent. **Partial package surface; Gate P is not passed.** |

## Mechanics kernel public exports

The registered `kernel` target (`node scripts/build-headless-runtime.js kernel`) builds `dist/veyra-engine-kernel-r508.cjs` from `src/core/engine.js` as Node CommonJS. Requiring the generated artifact exposes exactly two public members:

| Export | Responsibility | Boundary |
|---|---|---|
| `resolveAttack` | Resolve one canonical Engine attack exchange and its resulting event/state report. | Mechanics only; callers must provide the complete supported inputs. This does not create a decision root, enumerate the full legal-action domain or select an action. |
| `clashScore` | Calculate the canonical clash score from supplied combat values. | A mechanics primitive only; it does not establish that an action is available, legal, accepted or strategically optimal. |

The kernel export is intentionally limited to `resolveAttack` and `clashScore`. It is not the full headless runtime, browser decision library, scheduler/root provider, host adapter, transport, Strategic Move policy, WPR evaluator or release authority. The registered smoke suite asserts the exact two-key CommonJS export surface so the mechanics artifact cannot silently grow into a second product/API boundary.

## Headless runtime public exports

The registered `headless` target (`node scripts/build-headless-runtime.js headless`) builds `dist/veyra-headless-runtime-r508.cjs` as Node CommonJS from `src/runtime/r455_policy_binding_r508.js` and its registered dependency graph. The exported root object is frozen and has exactly 74 own string properties, with no symbol-keyed exports. The registered `tests/headless-runtime-smoke.cjs` asserts this complete root surface so an unreviewed export addition, removal or rename cannot silently change the integration API.

The 35 component-module namespaces are:

```text
combat
engine
advancedResource
effects
shieldLedger
triggers
deterministicForecast
strategicPolicy
strategicObservation
strategicValueObservation
strategicValueFeatures
strategicPublicHistoryBranch
strategicMoveElo
strategicDecisionBenchmark
strategicCounterfactualRunnerResearch173
strategicObservableCounterfactualResearch267
turnScheduler
rosterSlots
nativeTransition
nativeActionCatalog
nativeAvailabilityAdapterR385
nativeAvailabilityInstrumentationR386
nativeCounterfactualAdapterResearch236
gameClientStateAdapterResearch244
gameClientActionTransportResearch245
gameClientLogObservationResearch246
liveCombatStatObservationResearch246
captureObservationAdapterResearch247
captureTickReconcilerResearch430
turnCycleObservationResearch439
liveDecisionObservationResearch248
gameClientObservationTransportResearch249
nativeTurnPreparation
policyWinFeatures
terminalState
```

The direct orchestration, legal-action, offline self-play, target/action-envelope, and current-viewer entry points are:

```text
createVeyraHeadlessAutomator
createVeyraNativeLegalActionProvider
createVeyraCurrentViewerNativeLegalActionProvider
createVeyraOfflineSelfPlayNativeLegalActionProviderR501
inspectVeyraOfflineSelfPlayActionDomainMatrixR509
createVeyraOfflineSelfPlayDecisionRootReceiptR511
createVeyraOfflineSelfPlaySyntheticRootClusterReceiptR512
auditVeyraOfflineSelfPlayLegalActionSiblingsR514
createVeyraOfflineSelfPlayNativeLegalActionProviderR503
createVeyraOfflineSelfPlayNativeLegalActionProviderR504
createVeyraOfflineSelfPlayTargetTypeManifestR501
createVeyraCurrentViewerActionEnvelopeProviderR442
createVeyraCurrentViewerActionEnvelopeProviderR443
createVeyraCurrentViewerActionEnvelopeProviderR445
createVeyraCurrentViewerActionEnvelopeProviderR447
createVeyraCurrentViewerActionEnvelopeProviderR453
inspectCurrentViewerActionEnvelopeCoverageR445
inspectCurrentViewerActionEnvelopeCoverageR447
inspectCurrentViewerActionEnvelopeCoverageR453
createVeyraCurrentViewerStatusNativeLegalActionProvider
createVeyraCurrentViewerStateClockNativeLegalActionProvider
createVeyraCurrentViewerRuntimeStateNativeLegalActionProvider
createVeyraCurrentViewerRuntimeHeadlessAutomator
createVeyraRuntimeSkillInventoryProvider
createVeyraCurrentViewerAvailabilityEvidenceProviderR385
```

The game-client boundary exports are `createGameClientActionTransport`, `createGameClientAutoPlayer`, `runGameClientEngineTurnResearch245`, `createGameClientRuntimeSkillInventoryProvider`, and `normalizeGameClientBattleState`. The R455 binding exports `chooseStrategicMoveR455Runtime`, `assertR455ActorTokenKnownness`, `r455RuntimeActionFeatures`, and `getCompactPolicyInfo`.

The compatibility aliases are intentional: R503/R504 offline-provider factories refer to the R501 implementation; R445/R447/R453 action-envelope factories refer to the R447 implementation; the R445/R447/R453 coverage names refer to the corresponding documented coverage inspector aliases. The registered smoke checks the alias identities rather than merely checking that the names exist.

The remaining root properties are metadata: `version` is `4.3.0-headless-automator`, `product` is `headless_pvp_automator`, and frozen `defaults` contains `pollIntervalMs: 650` and `journalLimit: 2000`. Frozen `buildInfo` contains exactly `product`, `baseEngineVersion`, `compactModelVersion`, `embeddedTrainingReceipt`, `embeddedWprQualificationReceipt`, `sourceModules`, `trainingPipelineIncluded`, and `offlineSelfPlayIncluded`; the values identify the modular R508/R455 build, source-module build, training-pipeline inclusion, and absence of embedded training/WPR qualification receipts.

`productionSubmissionStatus` is the exact R245 release-lock object. It reports `enabled: false`, code `VEYRA_PRODUCTION_SUBMISSION_NOT_QUALIFIED`, zero source-admission registry entries, and `serverExportedLegalActionSetRequired: false`. It separately reports `acceptedActionEvidenceComplete`, `realMatchQualification`, `modelQualification`, and `reconciliationQualification` as false. `canonicalActionDomainTrusted` is true; this is a ruleset trust statement, not a source-admission or production-readiness pass. The object is frozen and is not an activation API. The frozen R455 compact-policy metadata returned by `getCompactPolicyInfo` has exactly ten fields: `id`, `version`, `modelSha256`, `featureCount`, `featureNames`, `status`, `sourceDomainAuthenticated`, `productionSubmissionEligible`, `productionSubmissionEnabled`, and `activationAuthorized`. It identifies a frozen synthetic research policy and reports source authentication, production eligibility, production submission and activation as false.

The headless build is the Node integration surface, not the browser-decision artifact or a generated userscript. Its module namespaces include offline research, evaluation and host-adapter code; it is not the restricted browser portability bundle. The build metadata does not embed a training receipt or WPR qualification receipt, and the R245 production submission lock remains disabled. A generated headless artifact or passing smoke test does not pass Gate P, Gate E or any model qualification gate.

### Headless orchestrator controller contract

Calling `createVeyraHeadlessAutomator(options)` constructs an inert controller; construction does not poll state, schedule a timer, invoke host callbacks, or submit an action. Its required bindings are a positive safe-integer `matchId`, non-null page `pageUserId` retaining the host's original type, `myBattleSide` of `ally` or `enemy`, callable `engineInputProvider` and `legalActionsProvider`, and a transport exposing callable `readBattleState` and `submit`. The polling factory additionally requires callable `fetchImpl`, `setTimeoutImpl` and `clearTimeoutImpl`; `pollIntervalMs` is an integer from 250 through 10,000. The journal limit is an integer from 10 through 100,000. The factory validates these bindings before returning.

The returned controller is frozen and exposes exactly eleven own string properties, with no symbol-keyed properties:

| Property | Contract |
|---|---|
| `version` | `4.3.0-headless-automator` |
| `product` | `headless_pvp_automator` |
| `mode` | `live_action_transport` |
| `start()` | Explicitly starts the R245 poll/decide loop; repeated start while running returns false. |
| `stop()` | Stops the poller and clears its scheduled timer; returns false when already stopped and idle. |
| `tickNow()` | Requests an immediate poll only while running and idle; otherwise returns false. |
| `retryCurrentTurn()` | Clears the current-turn block, then uses the same running/idle guard as `tickNow()`. |
| `resetLogCursor(sinceLogId)` | Allowed only while stopped and idle. Returns a frozen cursor result; resetting to zero signals that full history replay is required. |
| `getStatus()` | Returns a frozen status snapshot containing player state, action/poll counters and last-observed/decision/error summaries. |
| `getJournal()` | Returns copies of the current journal rows; tokens, cookies, request bodies and full private state are not journaled. |
| `clearJournal()` | Clears the retained journal rows and returns true. |

The controller status has exactly `version`, `product`, `mode`, `player`, `counters`, `lastObserved`, `lastSubmission`, `lastDecision`, `lastError`, and `journalEntries`. The `player` status records `running`, `inFlight`, `matchId`, `lastLogId`, `blockedTurnNo`, `lastResult`, and `lastError`. The frozen `counters` record contains `pollTicks`, `acceptedActions`, `actionAttempts`, `rejectedActions`, and `ambiguousActions`.

The registered headless smoke test constructs the controller with injected inert host bindings and verifies the exact eleven-property surface, frozen root, status/counter schemas, cursor reset semantics and journal operations. It also checks that construction and passive stopped-state methods call none of the transport, fetch, timer or observer callbacks. The live loop is not started by the smoke test. This protects the API's explicit-start boundary without making network requests or authorizing action submission.

### Current-viewer headless facade contract

`createVeyraCurrentViewerRuntimeHeadlessAutomator(options)` composes the current-viewer R244 inventory binding, R384 state-clock bridge, and the R345 runtime-state binding before constructing the same R455/R245 controller. The caller must pass `nativeLegalActionOptions` as an object containing the evidence-bearing availability, target and action-envelope provider configuration. The factory owns `legalActionsProvider`; providing that property directly is rejected with `VEYRA_CURRENT_VIEWER_AUTOMATOR_PROVIDER_OVERRIDE`, rather than allowing a caller to bypass the current-viewer binding.

The returned facade is frozen and exposes exactly ten own string properties, with no symbol-keyed properties: `product`, `mode`, `provider`, `qualification`, `agent`, `start`, `stop`, `tickNow`, `retryCurrentTurn`, and `getStatus`. The `agent` property is the full frozen eleven-property headless controller described above. The facade methods delegate to that controller; the facade intentionally does not duplicate the controller's reset-cursor or journal APIs.

The frozen `provider` descriptor has exactly `id`, `runtimeStateFields`, `excludedFields`, `runtimeStateEvidence`, `stateClockFields`, and `stateClockEvidence`. Its provider identity is `veyra-r345-current-viewer-runtime-decision-state-v1`. Runtime fields are limited to `hp`, `maxHP`, `alive`, `role`, `advancedClassName`, `tokens`, `resource`, `resourceMax`, and `advancedResourceName`; exclusions list shield/attack/defense/equipment/pet/critical inputs that are not supplied by this bridge. The clock bridge is exactly `stunTurns`, `poisonTurns`, `oathShieldCooldown`, and `tauntTurnsRemaining`. These client-derived values do not authenticate backend legality or arbitrary actor inventories.

The frozen `qualification` descriptor has exactly `status`, `currentViewerStateBinding`, `ownSkillInventory`, `backendLegalActionParity`, `opponentPrivateSkillInventory`, `combatStats`, `automaticRootConstruction`, and `productionQualified`. It explicitly identifies a research candidate, same-response current-viewer binding, own-viewer-only skill inventory, unauthenticated backend legality, unavailable opponent-private inventory, partial fail-closed combat stats, disabled automatic root construction and false production qualification. These labels are descriptive boundaries, not gate outcomes.

The registered headless smoke constructs this facade using empty default provider options and injected inert controller bindings. It asserts the exact facade/provider/qualification surfaces and frozen states, verifies facade/controller composition, rejects missing provider configuration and caller-owned provider overrides, and confirms construction does not poll, fetch, schedule timers, invoke callbacks or submit actions.



## Browser decision library public exports

The registered `decision` build (`node scripts/build-headless-runtime.js decision`) installs the frozen public object `VEYRA_DECISION_KERNEL_R508` from `src/entry/player_decision_kernel_r508.js` as `dist/veyra-player-decision-kernel-r508.js`. Its complete exported namespace and member surface is asserted by the registered browser smoke test:

| Namespace | Public members | Ownership and contract |
|---|---|---|
| `buildInfo` | `engineVersion`, `target`, `includesTrainingPipeline`, `includesTrainingReceipt`, `includesWprReceipt`, `browserPortableSha256` | Build metadata only. The target is `browser-decision-kernel`; the training pipeline and full training/WPR receipts are excluded. These fields do not represent gate completion or qualification. |
| `engine` | `resolveAttack`, `clashScore` | Exposes the canonical mechanics entry points included in this decision bundle. It is not the full headless Engine/orchestration API. |
| `nativeActions` | `createNativeLegalActionProvider`, `createNativeCatalogStochasticSearchRuntime`, `validateNativeTargetCoverage` | Native action-domain construction and target-coverage validation. Completeness still depends on the evidence-bearing callbacks and supported rule scope supplied by the caller. |
| `availability` | `AVAILABILITY_GATES`, `assessSkillAvailabilityR385`, `createCurrentViewerAvailabilityEvidenceProviderR385` | Gate vocabulary, pure availability assessment and current-viewer evidence-provider factory. These inspect only the documented current-viewer evidence scope; they do not provide arbitrary teammate/opponent private inventories or authenticate backend legality. |
| `targetProvider` | `SCHEMA`, `createCurrentViewerR244TargetProviderR423` | Versioned provider-schema identifier and current-viewer target-provider factory. It is not a source of hidden or future target state. |
| `actionEnvelope` | `SCHEMA`, `createCurrentViewerActionEnvelopeProviderR447`, `createCurrentViewerActionEnvelopeProviderR453`, `inspectRuleCoverage`, `inspectRuleCoverageR453` | Versioned schema, canonical provider factory, R453 compatibility alias and rule-coverage inspectors (including the R453 alias). The aliases resolve to the same underlying factory/inspector; results remain bounded by the declared client-visible contract and canonical rules. |
| `policy` | `chooseStrategicMove`, `buildFeatures`, `assertActorKnownness`, `model`, `modelInfo` | Frozen R455 Strategic Move inference/feature surface. The model is synthetic research-only; exposing the selector does not establish complete legal-action coverage, Gate A qualification or source authentication. |
| `modelInference` | `validateActionValueModel`, `predictActionValue`, `predictActionUtility` | Pure action-value model validation and inference. This is separate from training and does not fit, calibrate or qualify a model. |
| `sha256` | `sha256Hex`, `stableValue`, `stable` | Browser-portable SHA-256 and stable-JSON helpers. `sha256Hex` hashes string inputs as supplied UTF-8 text; non-string inputs are first serialized through `stable`. `stableValue` recursively sorts each object's own enumerable string keys and preserves array order; `stable` applies `JSON.stringify` to that normalized value. These establish reproducible byte representations/digests, not the truth of an asserted source claim. |
| `production` | `submissionEnabled`, `activationAuthorized`, `qualificationStatus` | The bundle reports `false`, `false` and `NOT_QUALIFIED_PLAN06_LOCKED`. This is status metadata, not a release authority or a way to enable submission. |

The registered browser smoke test asserts the exact own-property set for every namespace, rejects symbol-keyed exports, checks the documented callable exports, verifies the R447/R453 compatibility aliases, and checks the R508 build metadata, frozen synthetic model status, availability-gate vocabulary, and false submission/activation flags. It also pins recursive object-key ordering, array-order preservation, structured-value hashing and the distinction between hashing pre-serialized string bytes and JSON-serializing a non-string value. Known SHA-256 vectors cover empty and UTF-8 input plus padding-boundary and multi-block lengths. The build rejects Node/native-require dependencies and excludes the training pipeline and full training/WPR receipts.

This public object does **not** include a page/host injection adapter, authenticated state acquisition, the R244/R245 live state/transport integration, a polling/controller lifecycle, CSRF handling, or a live action-submission API. Those concerns are not implied by the presence of mechanics, target, availability or action-envelope providers. The browser artifact remains a decision library, not a complete userscript or production integration; Gate P is not passed and Gate E remains the only authority that could lift the live-action hard lock.

## Plan 06 identity and ancestry invariants

The WPR population contract is one identity layer, not a substitute for the separate artifact identities. At the parent baseline, the V2 artifact hash list contains engine, policy, WPR, feature schema, simulator, opponent policy, populationContract, configuration, data manifest and calibration. The Plan §7.1 controller-population identity maps to the canonical populationContract payload; the class/roster contract remains distinct. Do not label a class vocabulary or an opaque roster hash as a reproducible class-roster contract without a defined manifest schema, producer, scope and tamper-reproduction test.

The split, model-selection and calibration receipts must ultimately bind/revalidate the same complete per-cell Plan §7.1 identity bundle at cell and six-cell matrix boundaries. That requirement is **INCOMPLETE** until the dependent implementation and exact-head tests demonstrate it. A digest over a parent object does not transitively prove that a nested receipt carried or revalidated identities that are absent from its own canonical body.

Plan 06 §7.2 also requires root ancestry to survive mirrored and derived scenarios. The intended relation is: one exact root hash maps to exactly one independent cluster, while multiple distinct exact root hashes may share one cluster. Split/sample/bootstrap independence is counted by unique cluster IDs, not by row count or number of root hashes. The parent WPR audit's stricter reverse uniqueness is an integration blocker. Keep both positive shared-cluster and negative conflicting-cluster canaries; do not impose a cluster-to-single-root bijection.

## Current project status

Current pull-request ownership, branch heads, validation runs, integration order and open blockers are maintained in the [current work status](../work/STATUS.md). This API map records durable software interfaces and their maturity; it is not a second status log or a source of mutable PR/CI state.

A tooling/CI pass validates only the exercised software paths. It is not a Plan gate pass, a WPR model qualification, source authentication or production readiness.

No Tier 0/1/2 research, pinned-data/final-holdout access, model fitting/calibration, qualification, promotion, source capture, production submission or activation is authorized by this API map. Preserve all Plan thresholds, populations, sample floors, split rules, evidence tiers, gate dependencies and release permissions.
