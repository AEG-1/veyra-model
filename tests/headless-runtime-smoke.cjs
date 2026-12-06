'use strict';
const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const moduleNamespaces = [
  'combat', 'engine', 'advancedResource', 'effects', 'shieldLedger', 'triggers',
  'deterministicForecast', 'strategicPolicy', 'strategicObservation',
  'strategicValueObservation', 'strategicValueFeatures', 'strategicPublicHistoryBranch',
  'strategicMoveElo', 'strategicDecisionBenchmark',
  'strategicCounterfactualRunnerResearch173', 'strategicObservableCounterfactualResearch267',
  'turnScheduler', 'rosterSlots', 'nativeTransition', 'nativeActionCatalog',
  'nativeAvailabilityAdapterR385', 'nativeAvailabilityInstrumentationR386',
  'nativeCounterfactualAdapterResearch236', 'gameClientStateAdapterResearch244',
  'gameClientActionTransportResearch245', 'gameClientLogObservationResearch246',
  'liveCombatStatObservationResearch246', 'captureObservationAdapterResearch247',
  'captureTickReconcilerResearch430', 'turnCycleObservationResearch439',
  'liveDecisionObservationResearch248', 'gameClientObservationTransportResearch249',
  'nativeTurnPreparation', 'policyWinFeatures', 'terminalState'
];
const explicitExports = [
  'version', 'product', 'createVeyraHeadlessAutomator',
  'createVeyraNativeLegalActionProvider', 'createVeyraCurrentViewerNativeLegalActionProvider',
  'createVeyraOfflineSelfPlayNativeLegalActionProviderR501',
  'inspectVeyraOfflineSelfPlayActionDomainMatrixR509',
  'createVeyraOfflineSelfPlayDecisionRootReceiptR511',
  'createVeyraOfflineSelfPlaySyntheticRootClusterReceiptR512',
  'auditVeyraOfflineSelfPlayLegalActionSiblingsR514',
  'createVeyraOfflineSelfPlayNativeLegalActionProviderR503',
  'createVeyraOfflineSelfPlayNativeLegalActionProviderR504',
  'createVeyraOfflineSelfPlayTargetTypeManifestR501',
  'createVeyraCurrentViewerActionEnvelopeProviderR442',
  'createVeyraCurrentViewerActionEnvelopeProviderR443',
  'createVeyraCurrentViewerActionEnvelopeProviderR445',
  'createVeyraCurrentViewerActionEnvelopeProviderR447',
  'createVeyraCurrentViewerActionEnvelopeProviderR453',
  'inspectCurrentViewerActionEnvelopeCoverageR445',
  'inspectCurrentViewerActionEnvelopeCoverageR447',
  'inspectCurrentViewerActionEnvelopeCoverageR453',
  'createVeyraCurrentViewerStatusNativeLegalActionProvider',
  'createVeyraCurrentViewerStateClockNativeLegalActionProvider',
  'createVeyraCurrentViewerRuntimeStateNativeLegalActionProvider',
  'createVeyraCurrentViewerRuntimeHeadlessAutomator',
  'createVeyraRuntimeSkillInventoryProvider',
  'createGameClientActionTransport', 'createGameClientAutoPlayer',
  'runGameClientEngineTurnResearch245', 'productionSubmissionStatus',
  'createGameClientRuntimeSkillInventoryProvider', 'normalizeGameClientBattleState',
  'createVeyraCurrentViewerAvailabilityEvidenceProviderR385', 'defaults',
  'chooseStrategicMoveR455Runtime', 'assertR455ActorTokenKnownness',
  'r455RuntimeActionFeatures', 'getCompactPolicyInfo', 'buildInfo'
];
function assertExactOwnKeys(value, expected, message) {
  assert.deepEqual(Object.getOwnPropertySymbols(value), [], message + ' (no symbol-keyed exports)');
  assert.deepEqual(Object.getOwnPropertyNames(value).sort(), expected.slice().sort(), message);
}
assertExactOwnKeys(api, moduleNamespaces.concat(explicitExports),
  'headless runtime must expose exactly its documented own properties');
assert.equal(Object.isFrozen(api), true, 'headless runtime root export must remain frozen');
for (const name of moduleNamespaces) {
  assert.ok(api[name] && typeof api[name] === 'object' && !Array.isArray(api[name]),
    'headless component namespace must remain an object: ' + name);
}

const counterfactualNamespaceExports = [
  [api.strategicCounterfactualRunnerResearch173, 'runPairedCounterfactualSimulations'],
  [api.strategicCounterfactualRunnerResearch173, 'runCounterfactualActionComparison'],
  [api.strategicObservableCounterfactualResearch267, 'runActorObservableCounterfactualRobustness'],
  [api.nativeCounterfactualAdapterResearch236, 'createNativeCounterfactualLegalActionsProvider']
];
for (const [namespace, name] of counterfactualNamespaceExports) {
  assert.equal(typeof namespace?.[name], 'function',
    'counterfactual API map must resolve its documented namespace export: ' + name);
}

// Prevent caller-labelled opponent identities from falling back silently to
// the lexicographic action-ID selector during evidence generation. Supply every
// plausible identity/configuration field but omit the callback, reproducing the
// original false-attribution case rather than merely testing an empty request.
assert.throws(
  () => api.strategicCounterfactualRunnerResearch173.runPairedCounterfactualSimulations({
    scenarios: [{ scenarioId: 'caller-labelled-counterfactual' }],
    legalActionsProvider: () => [],
    opponentPolicy: null,
    opponentPolicyId: 'caller-labelled-opponent-policy',
    opponentPolicyVersion: 'v1',
    opponentPolicyConfigHash: 'a'.repeat(64),
    legalActionProviderId: 'caller-certified-legal-actions',
    legalActionProviderConfigHash: 'b'.repeat(64)
  }),
  /opponentPolicy is required; no hidden default continuation is selected/
);

const callableExports = [
  'createVeyraHeadlessAutomator', 'createVeyraNativeLegalActionProvider',
  'createVeyraCurrentViewerNativeLegalActionProvider',
  'createVeyraOfflineSelfPlayNativeLegalActionProviderR501',
  'inspectVeyraOfflineSelfPlayActionDomainMatrixR509',
  'createVeyraOfflineSelfPlayDecisionRootReceiptR511',
  'createVeyraOfflineSelfPlaySyntheticRootClusterReceiptR512',
  'auditVeyraOfflineSelfPlayLegalActionSiblingsR514',
  'createVeyraOfflineSelfPlayNativeLegalActionProviderR503',
  'createVeyraOfflineSelfPlayNativeLegalActionProviderR504',
  'createVeyraOfflineSelfPlayTargetTypeManifestR501',
  'createVeyraCurrentViewerActionEnvelopeProviderR442',
  'createVeyraCurrentViewerActionEnvelopeProviderR443',
  'createVeyraCurrentViewerActionEnvelopeProviderR445',
  'createVeyraCurrentViewerActionEnvelopeProviderR447',
  'createVeyraCurrentViewerActionEnvelopeProviderR453',
  'inspectCurrentViewerActionEnvelopeCoverageR445',
  'inspectCurrentViewerActionEnvelopeCoverageR447',
  'inspectCurrentViewerActionEnvelopeCoverageR453',
  'createVeyraCurrentViewerStatusNativeLegalActionProvider',
  'createVeyraCurrentViewerStateClockNativeLegalActionProvider',
  'createVeyraCurrentViewerRuntimeStateNativeLegalActionProvider',
  'createVeyraCurrentViewerRuntimeHeadlessAutomator',
  'createVeyraRuntimeSkillInventoryProvider',
  'createGameClientActionTransport', 'createGameClientAutoPlayer',
  'runGameClientEngineTurnResearch245', 'createGameClientRuntimeSkillInventoryProvider',
  'normalizeGameClientBattleState', 'createVeyraCurrentViewerAvailabilityEvidenceProviderR385',
  'chooseStrategicMoveR455Runtime', 'assertR455ActorTokenKnownness',
  'r455RuntimeActionFeatures', 'getCompactPolicyInfo'
];
for (const name of callableExports) {
  assert.equal(typeof api[name], 'function', 'documented headless export must be callable: ' + name);
}
assert.equal(api.version, '4.3.0-headless-automator');
assert.equal(api.product, 'headless_pvp_automator');
assertExactOwnKeys(api.defaults, ['journalLimit', 'pollIntervalMs'], 'headless defaults must expose exactly their documented fields');
assert.equal(Object.isFrozen(api.defaults), true);
assert.equal(api.defaults.pollIntervalMs, 650);
assert.equal(api.defaults.journalLimit, 2000);
assertExactOwnKeys(api.buildInfo, [
  'product', 'baseEngineVersion', 'compactModelVersion', 'embeddedTrainingReceipt',
  'embeddedWprQualificationReceipt', 'sourceModules', 'trainingPipelineIncluded',
  'offlineSelfPlayIncluded'
], 'headless build metadata must expose exactly its documented fields');
assert.equal(Object.isFrozen(api.buildInfo), true);
assert.equal(api.buildInfo.product, 'VEYRA modular headless runtime');
assert.equal(api.buildInfo.baseEngineVersion, 'R508');
assert.equal(api.buildInfo.compactModelVersion, 'R455');
assert.equal(api.buildInfo.embeddedTrainingReceipt, false);
assert.equal(api.buildInfo.embeddedWprQualificationReceipt, false);
assert.equal(api.buildInfo.sourceModules, true);
assert.equal(api.buildInfo.trainingPipelineIncluded, true);
assert.equal(api.buildInfo.offlineSelfPlayIncluded, true);
assertExactOwnKeys(api.productionSubmissionStatus, [
  'enabled', 'code', 'reason', 'sourceAdmissionRegistryEntries',
  'canonicalActionDomainTrusted', 'serverExportedLegalActionSetRequired',
  'acceptedActionEvidenceComplete', 'realMatchQualification', 'modelQualification',
  'reconciliationQualification'
], 'headless production lock must expose exactly its documented fields');
assert.equal(Object.isFrozen(api.productionSubmissionStatus), true);
assert.equal(api.productionSubmissionStatus.enabled, false);
assert.equal(api.productionSubmissionStatus.code, 'VEYRA_PRODUCTION_SUBMISSION_NOT_QUALIFIED');
assert.equal(api.productionSubmissionStatus.sourceAdmissionRegistryEntries, 0);
assert.equal(api.productionSubmissionStatus.canonicalActionDomainTrusted, true);
assert.equal(api.productionSubmissionStatus.serverExportedLegalActionSetRequired, false);
assert.equal(api.productionSubmissionStatus.acceptedActionEvidenceComplete, false);
assert.equal(api.productionSubmissionStatus.realMatchQualification, false);
assert.equal(api.productionSubmissionStatus.modelQualification, false);
assert.equal(api.productionSubmissionStatus.reconciliationQualification, false);
assert.equal(api.createVeyraOfflineSelfPlayNativeLegalActionProviderR503,
  api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501);
assert.equal(api.createVeyraOfflineSelfPlayNativeLegalActionProviderR504,
  api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501);
for (const name of [
  'createVeyraCurrentViewerActionEnvelopeProviderR445',
  'createVeyraCurrentViewerActionEnvelopeProviderR453'
]) assert.equal(api[name], api.createVeyraCurrentViewerActionEnvelopeProviderR447);
assert.equal(api.inspectCurrentViewerActionEnvelopeCoverageR447,
  api.inspectCurrentViewerActionEnvelopeCoverageR445);
assert.equal(api.inspectCurrentViewerActionEnvelopeCoverageR453,
  api.inspectCurrentViewerActionEnvelopeCoverageR445);
assert.equal(typeof api.createVeyraHeadlessAutomator, 'function');
assert.equal(typeof api.createVeyraCurrentViewerRuntimeHeadlessAutomator, 'function');
assert.equal(typeof api.strategicPolicy?.chooseStrategicMove, 'function');
assert.equal(api.productionSubmissionStatus?.enabled, false);
const info = api.getCompactPolicyInfo();
assertExactOwnKeys(info, [
  'id', 'version', 'modelSha256', 'featureCount', 'featureNames', 'status',
  'sourceDomainAuthenticated', 'productionSubmissionEligible',
  'productionSubmissionEnabled', 'activationAuthorized'
], 'R455 compact-policy metadata must expose exactly its documented fields');
assert.equal(Object.isFrozen(info), true);
assert.equal(info.status, 'frozen_synthetic_research_policy');
assert.equal(info.sourceDomainAuthenticated, false);
assert.equal(info.productionSubmissionEligible, false);
assert.equal(info.productionSubmissionEnabled, false);
assert.equal(info.activationAuthorized, false);
assert.equal(info.version, 'R455');
assert.equal(info.featureCount, 66);
assert.equal(info.featureNames.length, 66);
assert.equal(new Set(info.featureNames).size, 66);
assert.equal(info.productionSubmissionEligible, false);

const controllerEffects = {
  reads: 0, submits: 0, fetches: 0, timers: 0, clears: 0, observerCalls: 0
};
function headlessFactoryOptions(overrides = {}) {
  return {
    matchId: 42,
    pageUserId: 'viewer-42',
    myBattleSide: 'ally',
    engineInputProvider: () => ({ roster: [] }),
    legalActionsProvider: () => [],
    transport: {
      async readBattleState() { controllerEffects.reads += 1; return {}; },
      async submit() { controllerEffects.submits += 1; return { status: 'disabled' }; }
    },
    fetchImpl: async () => { controllerEffects.fetches += 1; throw new Error('unexpected fetch'); },
    setTimeoutImpl: () => { controllerEffects.timers += 1; return 1; },
    clearTimeoutImpl: () => { controllerEffects.clears += 1; },
    onTick: () => { controllerEffects.observerCalls += 1; },
    onAction: () => { controllerEffects.observerCalls += 1; },
    onError: () => { controllerEffects.observerCalls += 1; },
    onResult: () => { controllerEffects.observerCalls += 1; },
    initialSinceLogId: 7,
    journalLimit: 10,
    ...overrides
  };
}
const controller = api.createVeyraHeadlessAutomator(headlessFactoryOptions());
assertExactOwnKeys(controller, [
  'version', 'product', 'mode', 'start', 'stop', 'tickNow',
  'retryCurrentTurn', 'resetLogCursor', 'getStatus', 'getJournal', 'clearJournal'
], 'headless orchestrator controller must expose exactly its documented own properties');
assert.equal(Object.isFrozen(controller), true);
assert.equal(controller.version, '4.3.0-headless-automator');
assert.equal(controller.product, 'headless_pvp_automator');
assert.equal(controller.mode, 'live_action_transport');
for (const name of [
  'start', 'stop', 'tickNow', 'retryCurrentTurn', 'resetLogCursor',
  'getStatus', 'getJournal', 'clearJournal'
]) assert.equal(typeof controller[name], 'function', 'controller method must be callable: ' + name);
let controllerStatus = controller.getStatus();
assertExactOwnKeys(controllerStatus, [
  'version', 'product', 'mode', 'player', 'counters', 'lastObserved',
  'lastSubmission', 'lastDecision', 'lastError', 'journalEntries'
], 'headless controller status must expose exactly its documented fields');
assert.equal(Object.isFrozen(controllerStatus), true);
assertExactOwnKeys(controllerStatus.player, [
  'running', 'inFlight', 'matchId', 'lastLogId', 'blockedTurnNo',
  'lastResult', 'lastError'
], 'headless player status must expose exactly its documented fields');
assert.deepEqual(controllerStatus.player, {
  running: false, inFlight: false, matchId: '42', lastLogId: 7,
  blockedTurnNo: null, lastResult: null, lastError: null
});
assertExactOwnKeys(controllerStatus.counters, [
  'pollTicks', 'acceptedActions', 'actionAttempts', 'rejectedActions', 'ambiguousActions'
], 'headless controller counters must expose exactly their documented fields');
assert.equal(Object.isFrozen(controllerStatus.counters), true);
assert.deepEqual(controllerStatus.counters, {
  pollTicks: 0, acceptedActions: 0, actionAttempts: 0, rejectedActions: 0, ambiguousActions: 0
});
assert.equal(controllerStatus.lastObserved, null);
assert.equal(controllerStatus.lastSubmission, null);
assert.equal(controllerStatus.lastDecision, null);
assert.equal(controllerStatus.lastError, null);
assert.equal(controllerStatus.journalEntries, 0);
assert.equal(controller.stop(), false, 'a stopped, idle controller remains stopped');
assert.equal(controller.tickNow(), false, 'a stopped controller does not poll on tickNow');
assert.equal(controller.retryCurrentTurn(), false, 'a stopped controller cannot retry or poll');
assert.deepEqual(controller.resetLogCursor(0), { lastLogId: 0, fullHistoryReplayRequired: true });
const cursor = controller.resetLogCursor(23);
assert.deepEqual(cursor, { lastLogId: 23, fullHistoryReplayRequired: false });
assert.equal(Object.isFrozen(cursor), true);
assert.deepEqual(controller.getJournal(), []);
assert.equal(controller.clearJournal(), true);
controllerStatus = controller.getStatus();
assert.equal(controllerStatus.player.lastLogId, 23);
assert.equal(controllerStatus.journalEntries, 0);
assert.deepEqual(controllerEffects, {
  reads: 0, submits: 0, fetches: 0, timers: 0, clears: 0, observerCalls: 0
}, 'construction and passive controller methods must not poll, fetch, schedule or submit');

const currentViewerOptions = headlessFactoryOptions();
delete currentViewerOptions.legalActionsProvider;
const currentViewerFacade = api.createVeyraCurrentViewerRuntimeHeadlessAutomator({
  ...currentViewerOptions,
  nativeLegalActionOptions: {}
});
assertExactOwnKeys(currentViewerFacade, [
  'product', 'mode', 'provider', 'qualification', 'agent',
  'start', 'stop', 'tickNow', 'retryCurrentTurn', 'getStatus'
], 'current-viewer headless facade must expose exactly its documented own properties');
assert.equal(Object.isFrozen(currentViewerFacade), true);
assert.equal(currentViewerFacade.product, 'headless_pvp_automator');
assert.equal(currentViewerFacade.mode, 'r244_current_viewer_native_provider');
assertExactOwnKeys(currentViewerFacade.provider, [
  'id', 'runtimeStateFields', 'excludedFields', 'runtimeStateEvidence',
  'stateClockFields', 'stateClockEvidence'
], 'current-viewer provider descriptor must expose exactly its documented fields');
assert.equal(Object.isFrozen(currentViewerFacade.provider), true);
assert.equal(currentViewerFacade.provider.id, 'veyra-r345-current-viewer-runtime-decision-state-v1');
assert.deepEqual(currentViewerFacade.provider.runtimeStateFields, [
  'hp', 'maxHP', 'alive', 'role', 'advancedClassName',
  'tokens', 'resource', 'resourceMax', 'advancedResourceName'
]);
assert.deepEqual(currentViewerFacade.provider.excludedFields, [
  'aggregateShield', 'attackCore', 'attackEquipment', 'petAttackContribution',
  'defenseCore', 'defenseEquipment', 'petDefenseContribution', 'critChance',
  'retaliationCritChance', 'evadeChance'
]);
assert.deepEqual(currentViewerFacade.provider.stateClockFields, [
  'stunTurns', 'poisonTurns', 'oathShieldCooldown', 'tauntTurnsRemaining'
]);
assert.equal(Object.isFrozen(currentViewerFacade.provider.stateClockFields), true);
assertExactOwnKeys(currentViewerFacade.qualification, [
  'status', 'currentViewerStateBinding', 'ownSkillInventory', 'backendLegalActionParity',
  'opponentPrivateSkillInventory', 'combatStats', 'automaticRootConstruction', 'productionQualified'
], 'current-viewer qualification descriptor must expose exactly its documented fields');
assert.equal(Object.isFrozen(currentViewerFacade.qualification), true);
assert.deepEqual(currentViewerFacade.qualification, {
  status: 'research_candidate_only',
  currentViewerStateBinding: 'same_response_client_fields_strictly_checked',
  ownSkillInventory: 'current_viewer_me_skills_only',
  backendLegalActionParity: 'not_authenticated',
  opponentPrivateSkillInventory: 'not_available',
  combatStats: 'partial_unknown_fields_fail_closed',
  automaticRootConstruction: false,
  productionQualified: false
});
assertExactOwnKeys(currentViewerFacade.agent, [
  'version', 'product', 'mode', 'start', 'stop', 'tickNow',
  'retryCurrentTurn', 'resetLogCursor', 'getStatus', 'getJournal', 'clearJournal'
], 'current-viewer facade must contain the documented full headless controller');
for (const name of ['start', 'stop', 'tickNow', 'retryCurrentTurn', 'getStatus']) {
  assert.equal(typeof currentViewerFacade[name], 'function',
    'current-viewer facade method must be callable: ' + name);
}
assert.deepEqual(currentViewerFacade.getStatus(), currentViewerFacade.agent.getStatus());
assert.equal(currentViewerFacade.agent.getStatus().player.lastLogId, 7);
assert.throws(
  () => api.createVeyraCurrentViewerRuntimeHeadlessAutomator({
    ...headlessFactoryOptions(),
    nativeLegalActionOptions: {}
  }),
  error => error.code === 'VEYRA_CURRENT_VIEWER_AUTOMATOR_PROVIDER_OVERRIDE'
);
assert.throws(
  () => api.createVeyraCurrentViewerRuntimeHeadlessAutomator(currentViewerOptions),
  error => error instanceof TypeError && /nativeLegalActionOptions/.test(error.message)
);
assert.deepEqual(controllerEffects, {
  reads: 0, submits: 0, fetches: 0, timers: 0, clears: 0, observerCalls: 0
}, 'current-viewer facade construction must not poll, fetch, schedule, call observers or submit');

assert.throws(
  () => api.createVeyraHeadlessAutomator(headlessFactoryOptions({ matchId: 0 })),
  error => error.code === 'VEYRA_AUTOMATOR_MATCH_ID_INVALID'
);
assert.throws(
  () => api.createVeyraHeadlessAutomator(headlessFactoryOptions({ pageUserId: null })),
  error => error.code === 'VEYRA_AUTOMATOR_PAGE_USER_REQUIRED'
);
assert.throws(
  () => api.createVeyraHeadlessAutomator(headlessFactoryOptions({ myBattleSide: 'spectator' })),
  error => error.code === 'VEYRA_AUTOMATOR_SIDE_INVALID'
);
assert.throws(
  () => api.createVeyraHeadlessAutomator(headlessFactoryOptions({ engineInputProvider: null })),
  error => error.code === 'VEYRA_AUTOMATOR_CONFIG_INVALID' && error.field === 'engineInputProvider'
);
assert.throws(
  () => api.createVeyraHeadlessAutomator(headlessFactoryOptions({ journalLimit: 9 })),
  error => error.code === 'VEYRA_AUTOMATOR_JOURNAL_LIMIT_INVALID'
);
assert.throws(
  () => api.createVeyraHeadlessAutomator(headlessFactoryOptions({ transport: { readBattleState() {} } })),
  error => error.code === 'VEYRA_AUTOMATOR_TRANSPORT_INVALID'
);
assert.throws(
  () => api.createVeyraHeadlessAutomator(headlessFactoryOptions({ pollIntervalMs: 249 })),
  error => error instanceof RangeError
);
assert.throws(
  () => api.createVeyraHeadlessAutomator(headlessFactoryOptions({ setTimeoutImpl: null })),
  error => error instanceof TypeError
);

const observation = { perspective: { actorRef: 'self-1' }, units: [
  { ref: 'self-1', side: 'self', public: { class: 'Archer', alive: true, hp: 100, maxHP: 100, shield: 0, resource: 25, resourceMax: 100, tokens: 0, tokensMax: 100 } },
  { ref: 'opp-1', side: 'opponent', public: { alive: true, hp: 100, maxHP: 100 } }
] };
const features = api.r455RuntimeActionFeatures(observation, { kind: 'attack', skill: 'Slash', target: 'enemy:1' });
assert.equal(Object.keys(features).length, 66);
assert.equal(Object.values(features).every(Number.isFinite), true);
assert.doesNotThrow(() => api.assertR455ActorTokenKnownness({ actorId: 'actor', state: { combatants: [{ id: 'actor', tokens: 0, tokensMax: 100 }] } }));
for (const bad of [
  { id: 'actor', tokensMax: 100 },
  { id: 'actor', tokens: null, tokensMax: 100 },
  { id: 'actor', tokens: 1, tokensMax: null },
  { id: 'actor', tokens: -1, tokensMax: 100 },
  { id: 'actor', tokens: 101, tokensMax: 100 },
  { id: 'actor', tokens: 0, tokensMax: 0 }
]) assert.throws(() => api.assertR455ActorTokenKnownness({ actorId: 'actor', state: { combatants: [bad] } }), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE');
let caught = null;
try { api.chooseStrategicMoveR455Runtime({ actorId: 'actor', state: { combatants: [{ id: 'actor' }] } }); }
catch (error) { caught = error; }
assert.equal(caught?.code, 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE');

// Positive synthetic-only guard: a callable opponent policy must reach the
// enemy continuation path; this is plumbing coverage, not evidence or a gate.
function counterfactualSmokeCombatant(id, side) {
  return {
    id, side, class: 'Warrior',
    // Initial decision roots have not yet consumed the actor owner-start DOT phase.
    dotOwnerStartTicksApplied: false,
    maxHP: 100, hp: 100, alive: true, shield: 0, resource: 0, resourceMax: 100,
    chaosMarks: 0, attackCore: 1, attackEquipment: 0, petAttackContribution: 0,
    defenseCore: 0, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0,
    critChance: 0, critMultiplier: 1, retaliationCritChance: 0,
    retaliationCritMultiplier: 1, evadeChance: 0,
    poisonTurns: 0, bleedStacks: 0, bleedTurns: 0, burnTurns: 0, stunTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: false,
    tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false, tauntSource: null,
    witchHuntEnabled: false, witchMarks: 0,
    chaosRecoveryTurns: 0, chaosRecoveryChains: [], chaosRecoveryRate: null,
    miracleThreadHealCut: 0, oathShieldCooldown: 0, manaShieldTurns: 0,
    reviveShieldAmount: 0, reviveShieldTurns: 0,
    partyArmorPenTurns: 0, partyArmorPenBuff: 0, armorPenBuff: 0,
    partyArmorPenSkipNextOwnerEnd: false, partyArmorPenApplierId: null,
    effects: [], frostfireEffects: [], targetMarks: [], meteorQueue: [],
    blackSkyRainQueue: [], aegisProtections: [],
    oathShieldLayer: null, manaShieldLayer: null, divineBarrierLayer: null,
    runicMomentumLayer: null, runeboundSlashLayer: null, coGrantShieldBundle: null,
    radiantGuardShieldLayer: null, sacredOathShieldLayer: null,
    radiantGuardSacredOathBundle: null
  };
}
const counterfactualSmokeRoster = [
  counterfactualSmokeCombatant('smoke-ally', 'ally'),
  counterfactualSmokeCombatant('smoke-enemy', 'enemy')
];
counterfactualSmokeRoster[1].maxHP = 1000;
counterfactualSmokeRoster[1].hp = 1000;
counterfactualSmokeRoster[1].attackCore = 1000;
const counterfactualSmokeScenario = {
  scenarioId: 'explicit-opponent-policy-positive-smoke',
  sourceMatchId: 'synthetic-smoke-only',
  sourceMatchStartedAtMs: 1,
  sourceMatchFinalAtMs: 3,
  scenarioStartedAtMs: 2,
  randomSeed: 7,
  syntheticOnly: true,
  initialState: counterfactualSmokeRoster,
  initiativeOrder: ['smoke-ally', 'smoke-enemy'],
  initialActorId: 'smoke-ally'
};
const counterfactualSmokeDeclaredSkills = [
  'Ironclad Strike', 'Power Slash', 'Slash', 'Warrior Aura'
];
let counterfactualSmokeOpponentCalls = 0;
const counterfactualSmokeResult =
  api.strategicCounterfactualRunnerResearch173.runPairedCounterfactualSimulations({
    scenarios: [counterfactualSmokeScenario],
    legalActionsProvider(roster, actorId) {
      const actor = roster.find(unit => String(unit.id) === String(actorId));
      const targets = roster.filter(unit => unit.alive === true && unit.side !== actor.side);
      const targetIds = new Set(targets.map(unit => String(unit.id)));
      return {
        complete: true,
        evidence: 'synthetic-only positive callback smoke fixture; not source evidence',
        coverage: {
          evaluatedUnitIds: roster.map(unit => String(unit.id)),
          eligibleTargetIds: [...targetIds],
          excludedUnits: roster.filter(unit => !targetIds.has(String(unit.id))).map(unit => ({
            unitId: String(unit.id),
            reason: 'same_side',
            evidence: 'synthetic-only positive callback smoke fixture'
          })),
          declaredSkillNames: counterfactualSmokeDeclaredSkills,
          skillNames: ['Slash'],
          excludedSkills: counterfactualSmokeDeclaredSkills
            .filter(name => name !== 'Slash')
            .map(skillName => ({
              skillName,
              reason: 'not_in_minimal_positive_smoke_fixture',
              evidence: 'synthetic-only positive callback smoke fixture'
            })),
          nativeActionNames: [],
          excludedNativeActions: [],
          nativeActionTargetCoverage: []
        },
        actions: targets.map(target => ({
          actionId: String(actorId) + ':Slash:' + String(target.id),
          actorId: String(actorId),
          skill: 'Slash',
          targetId: String(target.id),
          turnBonus: 1,
          procConfig: []
        }))
      };
    },
    opponentPolicy(actions, context) {
      counterfactualSmokeOpponentCalls += 1;
      assert.equal(context.actorId, 'smoke-enemy');
      assert.equal(actions.length, 1);
      return actions[0];
    },
    opponentPolicyId: 'explicit-smoke-opponent',
    opponentPolicyVersion: '1',
    opponentPolicyConfigHash: '0'.repeat(64),
    legalActionProviderId: 'synthetic-smoke-legal-actions',
    legalActionProviderConfigHash: '1'.repeat(64),
    perspectiveSide: 'ally',
    searchPlies: 2,
    nodeBudget: 8,
    maxPlies: 2
  });
assert.ok(counterfactualSmokeOpponentCalls > 0,
  'explicit opponentPolicy callback must be invoked by paired simulation');
assert.deepEqual(counterfactualSmokeResult.metadata.opponentPolicy, {
  id: 'explicit-smoke-opponent',
  version: '1',
  configHash: '0'.repeat(64)
}, 'positive callback smoke must preserve the declared opponent-policy identity');
assert.ok(counterfactualSmokeResult.rows.length > 0,
  'positive callback smoke must complete a bounded synthetic paired run');
assert.ok(counterfactualSmokeResult.rows.every(row => row.sourceEvidenceRef === null
  && row.sourceEvidenceSha256 === null && row.initialStateEvidenceRef === null),
  'positive callback smoke must remain explicitly synthetic-only');

console.log('modular runtime smoke passed; production remains locked');
