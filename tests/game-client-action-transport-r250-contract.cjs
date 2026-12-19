'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repositoryRoot = path.resolve(__dirname, '..');
global.__require = id => require(path.join(repositoryRoot, id));
global.__nativeRequire = require;
global.nativeRequire = require;

const actionTransport = require('../runtime/adapters/game_client_action_transport.js');
const gameClientState = require('../runtime/adapters/game_client_state_adapter.js');
const SourceResponseIdentity = require('../runtime/adapters/source_response_identity.js');
const R385 = require('../src/actions/native_availability_evidence_adapter.js');
const R420 = require('../src/actions/current_viewer_skill_descriptor_metadata.js');
const R423 = require('../src/actions/current_viewer_target_provider.js');
const CurrentViewerActionProvider = require('../src/actions/current_viewer_native_legal_action_provider.js');
const StageDRunnerR489 = require('../scripts/run_stage_d_training.js');
const R459 = require('../runtime/safety/production_runtime_controls.js');
const R246 = require('../runtime/adapters/live_combat_stat_observation.js');
const LiveMechanicsHypothesisProvider = require('../src/strategy/live_mechanics_hypothesis_provider.js');
const LiveHypothesisDecision = require('../src/strategy/live_hypothesis_decision.js');
const R248 = require('../runtime/adapters/live_decision_observation.js');
const R249 = require('../runtime/adapters/game_client_observation_transport.js');
const NativeActionCatalog = require('../src/actions/native_action_catalog.js');
const ActionEnvelope = require('../src/actions/current_viewer_action_envelope_provider.js');
const { skillBook } = require('../src/core/skill_rules.js');
const NativeTransition = require('../src/core/native_transition.js');
const StrategicPolicyRuntime = require('../src/strategy/policy_runtime.js');

// Public event projections must never materialize accessor-backed skill labels.
// A data-backed nested skill is accepted, but a getter on either the event or
// the nested skill record is ignored without invocation, including behind a
// Proxy get trap.
const StrategicObservation = require('../src/strategy/strategic_observation.js');
let skillLabelGetterCalls = 0;
const accessorSkill = {};
Object.defineProperty(accessorSkill, 'name', {
  enumerable: true,
  get() {
    skillLabelGetterCalls += 1;
    return 'PRIVATE_ACCESSOR_SKILL';
  }
});
const proxiedAccessorSkill = new Proxy(accessorSkill, {
  get(target, property, receiver) {
    if (property === 'name') skillLabelGetterCalls += 1;
    return Reflect.get(target, property, receiver);
  }
});
const accessorEvent = { kind: 'attack' };
Object.defineProperty(accessorEvent, 'skillName', {
  enumerable: true,
  get() {
    skillLabelGetterCalls += 1;
    return 'PRIVATE_ACCESSOR_SKILL_LABEL';
  }
});
Object.defineProperty(accessorEvent, 'skill', {
  enumerable: true,
  get() {
    skillLabelGetterCalls += 1;
    return proxiedAccessorSkill;
  }
});
const proxyEvent = new Proxy({
  kind: 'attack',
  skill: proxiedAccessorSkill
}, {
  get(target, property, receiver) {
    if (property === 'skill' || property === 'skillName') skillLabelGetterCalls += 1;
    return Reflect.get(target, property, receiver);
  }
});
const descriptorProjection = StrategicObservation.projectVeyraDecisionObservation({
  roster: [
    { id: 'descriptor-actor', side: 'ally' },
    { id: 'descriptor-enemy', side: 'enemy' }
  ],
  actorId: 'descriptor-actor',
  publicHistory: [accessorEvent, proxyEvent]
});
assert.equal(skillLabelGetterCalls, 0,
  'event and nested skill accessors/get traps must not run during public projection');
assert.deepEqual(descriptorProjection.publicHistory, [],
  'accessor/proxy-only skill labels are omitted rather than materialized');
const ownDataSkillProjection = StrategicObservation.projectVeyraDecisionObservation({
  roster: [
    { id: 'descriptor-actor', side: 'ally' },
    { id: 'descriptor-enemy', side: 'enemy' }
  ],
  actorId: 'descriptor-actor',
  publicHistory: [{
    kind: 'attack',
    skill: { name: 'Slash' }
  }]
});
assert.equal(ownDataSkillProjection.publicHistory[0].skillName, 'Slash',
  'action skill labels remain available from own data descriptors');
const publicEffectSkillProjection = StrategicObservation.projectVeyraDecisionObservation({
  roster: [
    { id: 'descriptor-actor', side: 'ally' },
    { id: 'descriptor-enemy', side: 'enemy' }
  ],
  actorId: 'descriptor-actor',
  publicHistory: [{
    kind: 'status',
    skillName: 'source-backed-public-skill',
    skill: { name: 'PRIVATE_TAUNT_SKILL' }
  }]
});
assert.equal(publicEffectSkillProjection.publicHistory[0].skillName, 'source-backed-public-skill',
  'already-public own skillName survives passive/status projection');
assert.equal(JSON.stringify(publicEffectSkillProjection).includes('PRIVATE_TAUNT_SKILL'), false,
  'passive/status projection does not derive private skill attribution');


// Keep the existing R459 control self-test suite on the registered action-runtime
// path. The suite is an exported diagnostic, so without this call its readiness,
// irreversible kill-switch, rollback-manifest, response-classification and
// offline-health assertions can silently remain unexecuted.
const r459ControlSelfTest = R459.runControlSelfTestsR459();
assert.equal(r459ControlSelfTest.schema, 'veyra.r459_control_self_test.v1');
assert.equal(r459ControlSelfTest.passed, true,
  'R459 control self-tests must all pass: ' + JSON.stringify(r459ControlSelfTest.checks));
assert.equal(r459ControlSelfTest.checkCount, r459ControlSelfTest.passedCount);
assert.ok(r459ControlSelfTest.checkCount >= 10,
  'the full R459 control suite must exercise the staged-safe controls');
assert.equal(r459ControlSelfTest.productionSubmissionEnabled, false);
assert.equal(r459ControlSelfTest.modelAccepted, false);
assert.equal(Object.hasOwn(r459ControlSelfTest, 'activationAuthorized'), false,
  'the runtime self-test exposes model acceptance, not a second activation approval');

// The token-rule detector consumes canonical skill/rider metadata only.
// The two historical log fields are distinct: a boolean proc outcome is not a
// numeric chance path, and neither raw log marginal is passed as a rule here.
assert.equal(ActionEnvelope.hasTokenGainRule({ free_token_proc: false }, {}), true,
  'an explicit boolean free-token proc catalog field remains unintegrated even when false');
assert.equal(ActionEnvelope.hasTokenGainRule({}, { freeTokenProc: true }), true,
  'camel-case rider proc metadata is also recognized');
assert.equal(ActionEnvelope.hasTokenGainRule({}, { free_token_chance: 0 }), true,
  'numeric free-token chance metadata is detected independently from proc outcome');
assert.equal(ActionEnvelope.hasTokenGainRule({}, { free_token_chance: 0.25 }), true);
assert.equal(ActionEnvelope.hasTokenGainRule({ cost: 5 }, { rate: 0.5 }), false,
  'ordinary cost and non-token rate metadata do not create a token-gain rule');

function battlePayload(overrides = {}) {
  const payload = {
    ok: true,
    season_match: { id: 7001 },
    match_id: 7001,
    match: { match_id: 7001, turn_no: 4, ended: false },
    me: {
      user_id: 'u-1',
      in_match: true,
      alive: true,
      tokens: 10,
      advanced_resource: 0,
      advanced_resource_max: 100,
      skills: [{ id: 'live-skill-0', name: 'Slash', target: 'enemy', cost: 0, resource_cost: 0 }]
    },
    turn: { user_id: 'u-1', side: 'ally', key: 'ally:1' },
    teams: {
      ally: { players_by_num: { '1': { key: 'ally:1', user_id: 'u-1', alive: true, hp: 100, hp_max: 100, role: 'Warrior' } } },
      enemy: { players_by_num: { '1': { key: 'enemy:1', user_id: 'enemy-1', alive: true, hp: 100 } } }
    },
    last_log_id: 12,
    new_logs: []
  };
  return {
    ...payload,
    ...overrides,
    season_match: overrides.season_match === undefined ? payload.season_match : overrides.season_match,
    match: overrides.match === undefined ? payload.match : overrides.match,
    me: overrides.me === undefined ? payload.me : overrides.me,
    turn: overrides.turn === undefined ? payload.turn : overrides.turn,
    teams: overrides.teams === undefined ? payload.teams : overrides.teams
  };
}

function identityError(fn, code) {
  assert.throws(fn, error => error && error.code === code);
}

function createManualTimerHarness() {
  const scheduled = [];
  return {
    scheduled,
    setTimeout(callback, delay) {
      const handle = { callback, delay, cleared: false, fired: false };
      scheduled.push(handle);
      return handle;
    },
    clearTimeout(handle) {
      if (handle) handle.cleared = true;
    },
    fire(handle = scheduled[0]) {
      assert.ok(handle, 'expected a scheduled deadline timer');
      handle.fired = true;
      handle.callback();
    }
  };
}

class FakeAbortController {
  constructor() {
    const listeners = new Set();
    this.listeners = listeners;
    this.signal = {
      aborted: false,
      reason: undefined,
      addEventListener(type, listener) {
        if (type === 'abort' && typeof listener === 'function') listeners.add(listener);
      },
      removeEventListener(type, listener) {
        if (type === 'abort') listeners.delete(listener);
      }
    };
  }
  abort(reason) {
    if (this.signal.aborted) return;
    this.signal.aborted = true;
    this.signal.reason = reason;
    const event = { type: 'abort', target: this.signal };
    for (const listener of [...this.listeners]) listener.call(this.signal, event);
    this.listeners.clear();
  }
}

function buildRequest(payload = battlePayload(), matchId = 7001, nativeCost = 0,
  targetId = 'native-enemy', nativeIdToBattleKey = null) {
  return actionTransport.buildGameClientUseSkillRequest({
    payload,
    action: { actorId: 'native-ally', skill: { name: 'Slash', cost: nativeCost }, targetId },
    pageUserId: 'u-1',
    myBattleSide: 'ally',
    nativeActorId: 'native-ally',
    actorBattleKey: 'ally:1',
    nativeIdToBattleKey: nativeIdToBattleKey || { 'native-ally': 'ally:1', 'native-enemy': 'enemy:1' },
    matchId,
    lastLogId: 12
  });
}

// R250 independently revalidates the Native empty-world receipt rather
// than trusting the scorer's aggregate availability flags.
{
  const providerId = 'r250-empty-set-provider';
  const providerConfigSha256 = 'a'.repeat(64);
  const decisionKey = 'r250-empty-set-decision';
  const decisionStateSha256 = 'd'.repeat(64);
  const emptySet = {
    status: 'explicit_complete_native_empty_set',
    actorId: 'actor',
    decisionKey: 'r250-empty-set-absent-world-decision',
    decisionStateSha256: 'e'.repeat(64),
    invocation: 7,
    worldIndex: 0,
    scenarioId: 'r250-absent-world',
    providerId,
    providerConfigSha256,
    runtimeSkillCount: 2,
    dispositionCount: 2,
    excludedSkillNames: ['Slash', 'Power Slash'],
    excludedSkillDispositions: [
      { skillName: 'Slash', reasonCode: 'native_explicitly_excluded' },
      { skillName: 'Power Slash', reasonCode: 'native_explicitly_excluded' }
    ],
    unresolvedSkillCount: 0
  };
  const absentWorld = {
    worldIndex: 0,
    scenarioId: 'r250-absent-world',
    status: 'not_available',
    unresolvedInputs: [],
    candidateDisposition: {
      status: 'not_available',
      providerDispositionStatus: 'current_viewer_provider_excluded_or_unavailable'
    },
    nativeEmptySetDisposition: emptySet
  };
  const availableWorld = {
    worldIndex: 1,
    scenarioId: 'r250-present-world',
    status: 'available',
    unresolvedInputs: [],
    candidateDisposition: { status: 'available' },
    nativeEmptySetDisposition: null
  };
  const candidateRow = {
    availabilityByWorld: [absentWorld, availableWorld],
    availability: { absentWorldIndexes: [0] }
  };
  const selectedAction = {
    skill: { name: 'Slash' },
    legalityEvidence: {
      runtimeDecisionBinding: {
        decisionKey,
        decisionStateSha256,
        invocation: 1,
        providerId,
        providerConfigSha256
      }
    }
  };
  const validate = (row, action = selectedAction) => actionTransport.hasExplicitNativeEmptyWorldDispositions({
    candidateRow: row,
    actorId: 'actor',
    selectedAction: action,
    worldCount: 2
  });
  const nonExcludedAction = {
    ...selectedAction,
    skill: { name: 'Not in the Native exclusion receipt' }
  };
  assert.equal(validate(candidateRow), true,
    'a source/provider-bound fully excluded absent world passes R250 revalidation');
  const differentWorldDecisionReceipt = {
    ...candidateRow,
    availabilityByWorld: [{
      ...absentWorld,
      nativeEmptySetDisposition: {
        ...emptySet,
        decisionKey: 'r250-independent-world-decision',
        decisionStateSha256: 'f'.repeat(64),
        invocation: 8
      }
    }, availableWorld]
  };
  assert.equal(validate(differentWorldDecisionReceipt), true,
    'an absent mechanics world uses its own decision key/state digest/invocation but the same provider identity');

  const originalIncludesDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'includes');
  const originalEveryDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'every');
  const originalIteratorDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator);
  const originalArrayIsArrayDescriptor = Object.getOwnPropertyDescriptor(Array, 'isArray');
  const originalSafeIntegerDescriptor = Object.getOwnPropertyDescriptor(Number, 'isSafeInteger');
  const originalFiniteDescriptor = Object.getOwnPropertyDescriptor(Number, 'isFinite');
  let poisonedIntrinsicCalls = 0;
  let poisonedPathResult = false;
  let poisonedMismatchResult = false;
  const rejectPoison = () => {
    poisonedIntrinsicCalls += 1;
    throw new Error('R250 receipt validation must use captured proof primitives');
  };
  try {
    Object.defineProperty(Array.prototype, 'includes', {
      ...originalIncludesDescriptor,
      value() {
        poisonedIntrinsicCalls += 1;
        return true;
      }
    });
    Object.defineProperty(Array.prototype, 'every', {
      ...originalEveryDescriptor,
      value: rejectPoison
    });
    Object.defineProperty(Array.prototype, Symbol.iterator, {
      ...originalIteratorDescriptor,
      value: rejectPoison
    });
    Object.defineProperty(Array, 'isArray', {
      ...originalArrayIsArrayDescriptor,
      value: rejectPoison
    });
    Object.defineProperty(Number, 'isSafeInteger', {
      ...originalSafeIntegerDescriptor,
      value: rejectPoison
    });
    Object.defineProperty(Number, 'isFinite', {
      ...originalFiniteDescriptor,
      value: rejectPoison
    });
    poisonedPathResult = validate(candidateRow);
    poisonedMismatchResult = validate(candidateRow, nonExcludedAction);
  } finally {
    Object.defineProperty(Array.prototype, 'includes', originalIncludesDescriptor);
    Object.defineProperty(Array.prototype, 'every', originalEveryDescriptor);
    Object.defineProperty(Array.prototype, Symbol.iterator, originalIteratorDescriptor);
    Object.defineProperty(Array, 'isArray', originalArrayIsArrayDescriptor);
    Object.defineProperty(Number, 'isSafeInteger', originalSafeIntegerDescriptor);
    Object.defineProperty(Number, 'isFinite', originalFiniteDescriptor);
  }
  assert.equal(poisonedPathResult, true,
    'the captured R250 validation primitives still accept a valid source/provider-bound receipt');
  assert.equal(poisonedMismatchResult, false,
    'a poisoned includes=true must not admit a skill absent from the Native exclusion receipt');
  assert.equal(poisonedIntrinsicCalls, 0,
    'the R250 absent-world guard never dispatches through caller-poisoned Array/Number predicates');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'includes'),
    originalIncludesDescriptor, 'the exact Array.includes descriptor is restored');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'every'),
    originalEveryDescriptor, 'the exact Array.every descriptor is restored');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator),
    originalIteratorDescriptor, 'the exact Array iterator descriptor is restored');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array, 'isArray'),
    originalArrayIsArrayDescriptor, 'the exact Array.isArray descriptor is restored');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Number, 'isSafeInteger'),
    originalSafeIntegerDescriptor, 'the exact Number.isSafeInteger descriptor is restored');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Number, 'isFinite'),
    originalFiniteDescriptor, 'the exact Number.isFinite descriptor is restored');
  assert.equal(validate({
    ...candidateRow,
    availabilityByWorld: [{
      ...absentWorld,
      nativeEmptySetDisposition: null
    }, availableWorld]
  }), false,
  'a missing absent-world receipt is rejected even when aggregate candidate indexes look valid');
  assert.equal(validate({
    ...candidateRow,
    availabilityByWorld: [{
      ...absentWorld,
      nativeEmptySetDisposition: {
        ...emptySet,
        status: 'incomplete_native_empty_set'
      }
    }, availableWorld]
  }), false,
  'an unresolved/incomplete absent-world receipt is rejected at the transport boundary');
  assert.equal(validate({
    ...candidateRow,
    availabilityByWorld: [{
      ...absentWorld,
      unresolvedInputs: ['unknown_native_gate']
    }, availableWorld]
  }), false,
  'an absent world with unresolved inputs cannot satisfy the conditional own-action boundary');
  assert.equal(validate({
    ...candidateRow,
    availability: { absentWorldIndexes: [0, 0] }
  }), false,
  'duplicate absent-world indexes are rejected instead of being treated as complete evidence');
}

async function main() {
  const resolve = actionTransport.resolveGameClientResponseMatchIdentity;

  // R244 builds a stable Engine-local ID bridge from the complete same-response
  // roster. Unknown class/max-token/profile fields remain unknown; role follows
  // the exact class fallback already enforced by actionTransport.
  const normalizedSourceContract = gameClientState.normalizeGameClientBattleState(
    battlePayload(), { pageUserId: 'u-1', myBattleSide: 'ally' }
  ).sourceContract;
  assert.deepEqual(normalizedSourceContract.actionEndpoint, {
    presenceSignal: 'observed_boolean_signal_only',
    evidenceRef: 'docs/evidence/current-client/manual-devtools-2026-12-08.json#inlineScriptSignals.battle_page.actionEndpoint',
    path: null,
    pathStatus: 'not_observed'
  }, 'the accepted receipt establishes endpoint presence only, not its URL');
  assert.deepEqual(normalizedSourceContract.actionSubmission, {
    status: 'unverified',
    method: null,
    contentType: null,
    actionName: null,
    fields: null,
    csrf: 'not_retained',
    responseAcceptance: null,
    serverPermission: 'not_established',
    idempotency: 'not_established'
  }, 'no unretained POST schema or server authority may be represented as observed');
  const r245Source = fs.readFileSync(
    path.join(repositoryRoot, 'runtime/adapters/game_client_action_transport.js'), 'utf8'
  );
  assert.ok(
    r245Source.includes('implementation assumptions, not a corroborated')
      && r245Source.includes('page/server contract.'),
    'R245 describes its action write path as an unverified implementation assumption'
  );

  const bridged = gameClientState.buildGameClientNativeEngineInput({
    payload: battlePayload(), pageUserId: 'u-1', myBattleSide: 'ally'
  });
  assert.equal(bridged.roster.length, 2);
  assert.equal(bridged.actorBattleKey, 'ally:1');
  const bridgedActor = bridged.roster.find(unit => unit.id === bridged.actorId);
  assert.ok(bridgedActor);
  assert.equal(bridgedActor.side, 'ally');
  assert.equal(bridgedActor.position, 1,
    'numeric roster slots become explicit native side-local positions');
  assert.equal(bridgedActor.alive, true);
  assert.equal(bridgedActor.sourceFieldStates.alive, 'boolean_true',
    'R244 carries the raw alive flag representation into the native target contract');

  const bridgeTauntState = fields => {
    const payload = battlePayload();
    Object.assign(payload.teams.ally.players_by_num['1'], fields);
    return gameClientState.buildGameClientNativeEngineInput({
      payload, pageUserId: 'u-1', myBattleSide: 'ally'
    }).roster.find(unit => unit.id === 'game-client:ally:1');
  };
  const activeTaunt = bridgeTauntState({
    tauntTurnsRemaining: 1, tauntSkipNextOwnerEnd: false, tauntSource: 'Taunt'
  });
  assert.deepEqual([
    activeTaunt.tauntTurnsRemaining, activeTaunt.tauntSkipNextOwnerEnd, activeTaunt.tauntSource
  ], [1, false, 'Taunt'],
  'R244 must preserve a complete caster-owned Taunt tuple without rewriting its clock or latch');
  assert.deepEqual([
    activeTaunt.sourceFieldStates.tauntTurnsRemaining,
    activeTaunt.sourceFieldStates.tauntSkipNextOwnerEnd,
    activeTaunt.sourceFieldStates.tauntSource
  ], ['number_positive', 'boolean_false', 'nonempty_string']);
  const empoweredTaunt = bridgeTauntState({
    tauntTurnsRemaining: 2, tauntSkipNextOwnerEnd: true, tauntSource: 'Rampage Howl'
  });
  assert.deepEqual([
    empoweredTaunt.tauntTurnsRemaining, empoweredTaunt.tauntSkipNextOwnerEnd,
    empoweredTaunt.tauntSource
  ], [2, true, 'Rampage Howl'],
  'R244 must preserve the supported two-owner-action Rampage Howl Taunt state');
  const expiredTaunt = bridgeTauntState({
    tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false, tauntSource: null
  });
  assert.deepEqual([
    expiredTaunt.tauntTurnsRemaining, expiredTaunt.tauntSkipNextOwnerEnd, expiredTaunt.tauntSource
  ], [0, false, null],
  'R244 must preserve the explicit expired Taunt tuple, including its null source');
  const partialTaunt = bridgeTauntState({ tauntTurnsRemaining: 1 });
  assert.deepEqual([
    Object.hasOwn(partialTaunt, 'tauntTurnsRemaining'),
    Object.hasOwn(partialTaunt, 'tauntSkipNextOwnerEnd'),
    Object.hasOwn(partialTaunt, 'tauntSource')
  ], [false, false, false],
  'R244 must not complete a partial Taunt tuple from per-field Engine defaults');
  assert.deepEqual([
    partialTaunt.sourceFieldStates.tauntTurnsRemaining,
    partialTaunt.sourceFieldStates.tauntSkipNextOwnerEnd,
    partialTaunt.sourceFieldStates.tauntSource
  ], ['number_positive', 'absent', 'absent'],
  'R244 must retain exact partial source-field knowledge while withholding the atomic tuple');
  const malformedTaunt = bridgeTauntState({
    tauntTurnsRemaining: 3, tauntSkipNextOwnerEnd: 'false', tauntSource: 'Taunt'
  });
  assert.equal(Object.hasOwn(malformedTaunt, 'tauntTurnsRemaining'), false);
  assert.equal(Object.hasOwn(malformedTaunt, 'tauntSkipNextOwnerEnd'), false);
  assert.equal(Object.hasOwn(malformedTaunt, 'tauntSource'), false,
    'out-of-range clocks and malformed latch values must not enter the Engine tuple');
  const accessorTauntPayload = battlePayload();
  let tauntGetterCalls = 0;
  Object.defineProperty(accessorTauntPayload.teams.ally.players_by_num['1'], 'tauntSource', {
    enumerable: true, configurable: true,
    get() { tauntGetterCalls += 1; return 'Taunt'; }
  });
  const accessorTaunt = gameClientState.buildGameClientNativeEngineInput({
    payload: accessorTauntPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  }).roster.find(unit => unit.id === 'game-client:ally:1');
  assert.equal(tauntGetterCalls, 0,
    'R244 must never execute an accessor while inspecting the Taunt tuple');
  assert.equal(Object.hasOwn(accessorTaunt, 'tauntTurnsRemaining'), false);
  assert.equal(Object.hasOwn(accessorTaunt, 'tauntSkipNextOwnerEnd'), false);
  assert.equal(Object.hasOwn(accessorTaunt, 'tauntSource'), false);
  assert.equal(accessorTaunt.sourceFieldStates.tauntSource, 'accessor');

  // Party-wide permissions are separate from the owner's personal turn.
  // The approved GET-only current-client receipt does not establish a JSON
  // viewer object or values for these flags; only exact boolean fields in a
  // synthetic response may be surfaced as evidence, never inferred.
  const makePartyPayload = viewer => battlePayload({
    match: { ...battlePayload().match, auto_play: false },
    viewer,
    teams: {
      ally: { players_by_num: {
        '1': { key: 'ally:1', user_id: 'u-1', alive: true, hp: 100, hp_max: 100, role: 'Warrior' },
        '2': { key: 'ally:2', user_id: 'u-2', alive: true, hp: 100, hp_max: 100, role: 'Warrior' }
      } },
      enemy: { players_by_num: {
        '1': { key: 'enemy:1', user_id: 'enemy-1', alive: true, hp: 100, hp_max: 100, role: 'Warrior' },
        '2': { key: 'enemy:2', user_id: 'enemy-2', alive: true, hp: 100, hp_max: 100, role: 'Warrior' }
      } }
    }
  });
  const normalizeParty = viewer => gameClientState.normalizeGameClientBattleState(
    makePartyPayload(viewer), { pageUserId: 'u-1', myBattleSide: 'ally' }
  );

  const partyWithoutViewer = normalizeParty(undefined);
  assert.equal(partyWithoutViewer.decision.isPartyMatch, true);
  assert.equal(partyWithoutViewer.viewer.isPartyLeader, null,
    'an absent current-viewer leader flag remains unknown');
  assert.equal(partyWithoutViewer.viewer.canToggleAuto, null,
    'an absent team-control permission flag remains unknown');
  assert.equal(partyWithoutViewer.decision.partyLeadershipStatus, 'match_leader_status_unavailable');
  assert.equal(partyWithoutViewer.decision.partyLeaderEligible, false,
    'unknown party leadership never becomes positive authorization');
  assert.equal(partyWithoutViewer.decision.isViewerTurn, true,
    'same-response page account/turn/side identity remains independently observable');
  assert.equal(partyWithoutViewer.decision.canSubmitServerRequest, true,
    'owner turn proof is separate from unavailable team-wide permission');
  assert.equal(partyWithoutViewer.decision.canSubmitManualAction, false,
    'missing page can_act remains a separate client-action gate');

  const partyNonLeaderWithTogglePermission = normalizeParty({
    can_act: true,
    is_party_leader: false,
    can_toggle_auto: true
  });
  assert.equal(partyNonLeaderWithTogglePermission.viewer.isPartyLeader, false);
  assert.equal(partyNonLeaderWithTogglePermission.decision.partyLeadershipStatus, 'not_match_leader');
  assert.equal(partyNonLeaderWithTogglePermission.decision.partyLeaderEligible, false);
  assert.equal(partyNonLeaderWithTogglePermission.viewer.canToggleAuto, true,
    'the explicit team-control permission remains a separate fact from leadership');
  assert.equal(partyNonLeaderWithTogglePermission.decision.canSubmitServerRequest, true,
    'a non-leader may still own the explicitly identified personal turn');
  assert.equal(partyNonLeaderWithTogglePermission.decision.canSubmitManualAction, true,
    "team-wide flags neither authorize nor block the owner personal action domain");
  assert.equal(partyNonLeaderWithTogglePermission.clientActionCandidates.length, 2);
  assert.ok(partyNonLeaderWithTogglePermission.clientActionCandidates.every(candidate =>
    candidate.clientButtonEnabledAfterTargetSelection === true
  ), 'same-turn personal skill candidates remain independently evaluated');

  const partyLeaderWithoutTogglePermission = normalizeParty({
    can_act: true,
    is_party_leader: true,
    can_toggle_auto: false
  });
  assert.equal(partyLeaderWithoutTogglePermission.viewer.isPartyLeader, true);
  assert.equal(partyLeaderWithoutTogglePermission.decision.partyLeadershipStatus, 'verified_match_leader');
  assert.equal(partyLeaderWithoutTogglePermission.decision.partyLeaderEligible, true);
  assert.equal(partyLeaderWithoutTogglePermission.viewer.canToggleAuto, false,
    'leader evidence does not imply the distinct team-control permission');
  assert.equal(partyLeaderWithoutTogglePermission.decision.canSubmitManualAction, true,
    'the leader may act only through the separate current-owner turn');

  const malformedPartyPermissions = normalizeParty({
    can_act: true,
    is_party_leader: 'true',
    can_toggle_auto: 1
  });
  assert.equal(malformedPartyPermissions.viewer.isPartyLeader, null,
    'truthy strings are not boolean leader permission evidence');
  assert.equal(malformedPartyPermissions.viewer.canToggleAuto, null,
    'numeric truthy values are not boolean team-control permission evidence');
  assert.equal(malformedPartyPermissions.decision.partyLeadershipStatus, 'match_leader_status_unavailable');
  assert.equal(malformedPartyPermissions.decision.partyLeaderEligible, false);
  assert.equal(malformedPartyPermissions.decision.canSubmitManualAction, true,
    'malformed team flags remain isolated from the owner personal-turn gate');

  const soloWithoutPartyFlags = gameClientState.normalizeGameClientBattleState(
    battlePayload({ match: { ...battlePayload().match, auto_play: false }, viewer: {} }),
    { pageUserId: 'u-1', myBattleSide: 'ally' }
  );
  assert.equal(soloWithoutPartyFlags.decision.isPartyMatch, false);
  assert.equal(soloWithoutPartyFlags.decision.partyLeadershipStatus, 'not_required_1v1');
  assert.equal(soloWithoutPartyFlags.decision.partyLeaderEligible, true,
    '1v1 does not require team leadership evidence');


  const numericAliveZeroPayload = battlePayload();
  numericAliveZeroPayload.teams.enemy.players_by_num['1'].alive = 0;
  const numericAliveZeroBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: numericAliveZeroPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const numericAliveZeroEnemy = numericAliveZeroBridge.roster.find(unit => unit.side === 'enemy');
  assert.equal(numericAliveZeroEnemy.alive, false);
  assert.equal(numericAliveZeroEnemy.sourceFieldStates.alive, 'number_zero',
    'a numeric zero flag is preserved as the supported false alive encoding');

  const numericAliveOnePayload = battlePayload();
  numericAliveOnePayload.teams.enemy.players_by_num['1'].alive = 1;
  const numericAliveOneBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: numericAliveOnePayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const numericAliveOneEnemy = numericAliveOneBridge.roster.find(unit => unit.side === 'enemy');
  assert.equal(numericAliveOneEnemy.alive, true);
  assert.equal(numericAliveOneEnemy.sourceFieldStates.alive, 'number_one',
    'a numeric one flag is preserved as the supported true alive encoding');

  const stringAlivePayload = battlePayload();
  stringAlivePayload.teams.enemy.players_by_num['1'].alive = 'false';
  const stringAliveBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: stringAlivePayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const stringAliveEnemy = stringAliveBridge.roster.find(unit => unit.side === 'enemy');
  assert.equal(stringAliveEnemy.alive, true,
    'R244 retains the page-compatible truthiness projection for diagnostics');
  assert.equal(stringAliveEnemy.sourceFieldStates.alive, 'nonempty_string',
    'a truthy string cannot be promoted to a typed alive flag');

  const nonCanonicalNumericAlivePayload = battlePayload();
  nonCanonicalNumericAlivePayload.teams.enemy.players_by_num['1'].alive = 2;
  const nonCanonicalNumericAliveBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: nonCanonicalNumericAlivePayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  assert.equal(nonCanonicalNumericAliveBridge.roster.find(unit => unit.side === 'enemy').sourceFieldStates.alive, 'number_other',
    'numbers other than exactly zero or one are not canonical alive flags');

  assert.equal(bridgedActor.hp, 100);
  assert.equal(bridgedActor.sourceFieldStates.hp, 'number_positive',
    'R244 preserves the JSON-number type of HP instead of collapsing it to present');
  assert.equal(bridgedActor.sourceFieldStates.advanced_resource, 'absent',
    'the shared baseline payload has no current advanced-resource field');
  assert.equal(bridgedActor.sourceFieldStates.advanced_resource_max, 'absent',
    'the shared baseline payload has no advanced-resource maximum');
  assert.equal(bridgedActor.maxHP, 100);
  assert.equal(bridgedActor.sourceFieldStates.hp_max, 'number_positive',
    'R244 preserves the JSON-number type of Revive recipient maximum HP');
  assert.equal(bridgedActor.sourceFieldStates.shield, 'absent',
    'a missing aggregate shield value remains distinct from numeric zero');

  const typedResourcePayload = battlePayload();
  typedResourcePayload.teams.ally.players_by_num['1'].advanced_resource = 0;
  typedResourcePayload.teams.ally.players_by_num['1'].advanced_resource_max = 100;
  typedResourcePayload.me.advanced_resource = 0;
  typedResourcePayload.me.advanced_resource_max = 100;
  const typedResourceBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: typedResourcePayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const typedResourceActor = typedResourceBridge.roster.find(unit => unit.id === typedResourceBridge.actorId);
  assert.equal(typedResourceActor.sourceFieldStates.advanced_resource, 'number_zero',
    'R244 preserves an explicit JSON-number zero resource balance');
  assert.equal(typedResourceActor.sourceFieldStates.advanced_resource_max, 'number_positive',
    'R244 preserves an explicit JSON-number positive resource maximum');

  const typedRevivePayload = battlePayload();
  typedRevivePayload.teams.ally.players_by_num['2'] = {
    key: 'ally:2', alive: false, hp: 0, hp_max: '100', shield: false, role: 'Paladin'
  };
  const typedReviveBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: typedRevivePayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const typedReviveRecipient = typedReviveBridge.roster.find(unit => unit.position === 2);
  assert.equal(typedReviveRecipient.maxHP, 100,
    'R244 may retain the normalized compatibility projection for HP maximum');
  assert.equal(typedReviveRecipient.shield, 0,
    'R244 may retain the normalized compatibility projection for aggregate shield');
  assert.equal(typedReviveRecipient.sourceFieldStates.hp_max, 'nonempty_string',
    'a numeric-string maximum HP must not be mistaken for a JSON number');
  assert.equal(typedReviveRecipient.sourceFieldStates.shield, 'boolean_false',
    'a Boolean shield must not be mistaken for JSON-number zero');

  const numericStringHpPayload = battlePayload();
  numericStringHpPayload.teams.enemy.players_by_num['1'].hp = '100';
  const numericStringHpBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: numericStringHpPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const numericStringHpEnemy = numericStringHpBridge.roster.find(unit => unit.side === 'enemy');
  assert.equal(numericStringHpEnemy.hp, 100,
    'R244 may retain the normalized display value of a numeric-string HP observation');
  assert.equal(numericStringHpEnemy.sourceFieldStates.hp, 'nonempty_string',
    'the normalized value must not erase the original HP wire type');

  const booleanHpPayload = battlePayload();
  booleanHpPayload.teams.enemy.players_by_num['1'].hp = true;
  const booleanHpBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: booleanHpPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const booleanHpEnemy = booleanHpBridge.roster.find(unit => unit.side === 'enemy');
  assert.equal(booleanHpEnemy.hp, 1,
    'the legacy normalized projection remains available for diagnostic comparison');
  assert.equal(booleanHpEnemy.sourceFieldStates.hp, 'boolean_true',
    'a coercible boolean HP value must remain distinguishable from a JSON number');

  const emptyStringHpPayload = battlePayload();
  emptyStringHpPayload.teams.enemy.players_by_num['1'].hp = '';
  const emptyStringHpBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: emptyStringHpPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const emptyStringHpEnemy = emptyStringHpBridge.roster.find(unit => unit.side === 'enemy');
  assert.equal(emptyStringHpEnemy.hp, 0,
    'the legacy numeric projection may coerce an empty HP string to zero for diagnostics');
  assert.equal(emptyStringHpEnemy.sourceFieldStates.hp, 'empty_string',
    'an empty string must not be mistaken for a JSON-number zero');

  const emptyArrayHpPayload = battlePayload();
  emptyArrayHpPayload.teams.enemy.players_by_num['1'].hp = [];
  const emptyArrayHpBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: emptyArrayHpPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const emptyArrayHpEnemy = emptyArrayHpBridge.roster.find(unit => unit.side === 'enemy');
  assert.equal(emptyArrayHpEnemy.hp, 0,
    'the legacy numeric projection may coerce an empty HP array to zero for diagnostics');
  assert.equal(emptyArrayHpEnemy.sourceFieldStates.hp, 'empty_array',
    'an empty array must remain distinct from an empty string and a JSON-number zero');

  const arrayHpPayload = battlePayload();
  arrayHpPayload.teams.enemy.players_by_num['1'].hp = [100];
  const arrayHpBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: arrayHpPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const arrayHpEnemy = arrayHpBridge.roster.find(unit => unit.side === 'enemy');
  assert.equal(arrayHpEnemy.hp, 100,
    'the legacy normalized projection may coerce a singleton array to a number for diagnostics');
  assert.equal(arrayHpEnemy.sourceFieldStates.hp, 'nonempty_array',
    'an array containing a numeric string must not be mistaken for a JSON number');
  assert.equal(bridgedActor.class, 'Warrior');

  // The R244 inventory receipt is scoped to the state GET and actor binding.
  // It must never claim that the later action POST was submitted or accepted.
  const runtimeSkillInventoryProvider = gameClientState.createGameClientRuntimeSkillInventoryProvider();
  const runtimeSkillInventory = runtimeSkillInventoryProvider({
    actorId: bridged.actorId,
    context: {
      gameClientState: battlePayload(),
      gameClientActorId: bridged.actorId,
      gameClientActorUserId: 'u-1',
      gameClientActorBattleKey: bridged.actorBattleKey,
      gameClientBattleSide: 'ally',
      gameClientPageUserId: 'u-1'
    }
  });
  assert.equal(runtimeSkillInventory.complete, true,
    'R244 can bind the current viewer inventory from the exact state response');
  assert.deepEqual(runtimeSkillInventory.skillNames, ['Slash']);
  assert.match(runtimeSkillInventory.evidence, /pvp_battle_state\.php me\.skills/);
  assert.match(runtimeSkillInventory.evidence,
    /does not establish an action request or pvp_battle_action\.php acceptance/i,
    'the state/inventory read must explicitly disclaim action submission/acceptance');
  assert.doesNotMatch(runtimeSkillInventory.evidence,
    /response confirms request acceptance|accepted action/i,
    'a state/inventory read cannot claim a later action POST was accepted');

  // Source capture records me.skills[].id as a string. Missing or malformed
  // identities must fail before R244 can report a complete runtime inventory;
  // do not synthesize the string "0" as a placeholder skill identity.
  for (const [label, mutateId] of [
    ['missing', descriptor => { delete descriptor.id; }],
    ['inherited-only', descriptor => {
      delete descriptor.id;
      Object.setPrototypeOf(descriptor, { id: 'live-skill-0' });
    }],
    ['null', descriptor => { descriptor.id = null; }],
    ['empty', descriptor => { descriptor.id = ''; }],
    ['whitespace-only', descriptor => { descriptor.id = '  '; }],
    ['number', descriptor => { descriptor.id = 17; }],
    ['boolean', descriptor => { descriptor.id = true; }],
    ['object', descriptor => { descriptor.id = { value: 'live-skill-0' }; }]
  ]) {
    const malformedPayload = battlePayload();
    const malformedDescriptor = { ...malformedPayload.me.skills[0] };
    mutateId(malformedDescriptor);
    malformedPayload.me.skills = [malformedDescriptor];

    assert.throws(() => gameClientState.buildGameClientNativeEngineInput({
      payload: malformedPayload,
      pageUserId: 'u-1',
      myBattleSide: 'ally'
    }), error => error && error.code === 'GAME_CLIENT_SKILL_ID_INVALID',
    `${label}: R244 must reject malformed source skill identity before Engine-input construction`);

    assert.throws(() => runtimeSkillInventoryProvider({
      actorId: bridged.actorId,
      context: {
        gameClientState: malformedPayload,
        gameClientActorId: bridged.actorId,
        gameClientActorUserId: 'u-1',
        gameClientActorBattleKey: bridged.actorBattleKey,
        gameClientBattleSide: 'ally',
        gameClientPageUserId: 'u-1'
      }
    }), error => error && error.code === 'GAME_CLIENT_SKILL_ID_INVALID',
    `${label}: malformed source identity must not be admitted as complete runtime inventory`);
  }

  const hasSanitizedDescriptorError = (error, expectedCode, field) => {
    assert.equal(error.code, expectedCode);
    assert.equal(error.path, `me.skills[0].${field}`);
    assert.equal(typeof error.present, 'boolean');
    assert.equal(typeof error.valueType, 'string');
    const diagnostic = `${error.message} ${JSON.stringify(error)}`;
    assert.equal(diagnostic.includes('Slash'), false,
      'descriptor diagnostics must not echo raw skill names');
    assert.equal(diagnostic.includes('enemy'), false,
      'descriptor diagnostics must not echo raw target values');
    assert.equal(diagnostic.includes('[object Object]'), false,
      'descriptor diagnostics must not stringify raw object values');
    return true;
  };

  // Reject inherited accessors without evaluating them. Keep the canary on
  // the shared identity fields: each boundary must return its fixed error,
  // and the prototype getter must remain completely uncalled.
  for (const [field, expectedCode, expectedValueType] of [
    ['id', 'GAME_CLIENT_SKILL_ID_INVALID', 'inherited_or_absent'],
    ['name', 'GAME_CLIENT_SKILL_NAME_INVALID', 'inherited_or_absent'],
    ['target', 'GAME_CLIENT_SKILL_TARGET_INVALID', 'inherited']
  ]) {
    let getterCalls = 0;
    const inheritedPrototype = Object.create(Object.prototype);
    Object.defineProperty(inheritedPrototype, field, {
      configurable: true,
      enumerable: true,
      get() {
        getterCalls += 1;
        throw new Error(`${field} inherited getter must not execute`);
      }
    });

    const malformedPayload = battlePayload();
    const malformedDescriptor = { ...malformedPayload.me.skills[0] };
    delete malformedDescriptor[field];
    Object.setPrototypeOf(malformedDescriptor, inheritedPrototype);
    malformedPayload.me.skills = [malformedDescriptor];

    const assertFixedInheritedError = error => {
      hasSanitizedDescriptorError(error, expectedCode, field);
      assert.equal(error.present, false);
      assert.equal(error.valueType, expectedValueType);
      return true;
    };

    assert.throws(() => gameClientState.buildGameClientNativeEngineInput({
      payload: malformedPayload,
      pageUserId: 'u-1',
      myBattleSide: 'ally'
    }), assertFixedInheritedError,
    `${field}: inherited getter must not run during native Engine-input rejection`);
    assert.equal(getterCalls, 0,
      `${field}: native Engine-input rejection must not evaluate inherited getters`);

    assert.throws(() => runtimeSkillInventoryProvider({
      actorId: bridged.actorId,
      context: {
        gameClientState: malformedPayload,
        gameClientActorId: bridged.actorId,
        gameClientActorUserId: 'u-1',
        gameClientActorBattleKey: bridged.actorBattleKey,
        gameClientBattleSide: 'ally',
        gameClientPageUserId: 'u-1'
      }
    }), assertFixedInheritedError,
    `${field}: inherited getter must not run during runtime inventory rejection`);
    assert.equal(getterCalls, 0,
      `${field}: runtime inventory rejection must not evaluate inherited getters`);
  }

  // Own accessor properties are malformed too. Descriptor inspection must
  // identify the accessor without evaluating it, returning the same fixed
  // field diagnostic through both R244 boundaries.
  for (const [field, expectedCode] of [
    ['id', 'GAME_CLIENT_SKILL_ID_INVALID'],
    ['name', 'GAME_CLIENT_SKILL_NAME_INVALID'],
    ['target', 'GAME_CLIENT_SKILL_TARGET_INVALID']
  ]) {
    let getterCalls = 0;
    const malformedPayload = battlePayload();
    const malformedDescriptor = { ...malformedPayload.me.skills[0] };
    Object.defineProperty(malformedDescriptor, field, {
      configurable: true,
      enumerable: true,
      get() {
        getterCalls += 1;
        throw new Error(`${field} own getter must not execute`);
      }
    });
    malformedPayload.me.skills = [malformedDescriptor];

    const assertFixedAccessorError = error => {
      hasSanitizedDescriptorError(error, expectedCode, field);
      assert.equal(error.present, true);
      assert.equal(error.valueType, 'accessor');
      return true;
    };

    assert.throws(() => gameClientState.buildGameClientNativeEngineInput({
      payload: malformedPayload,
      pageUserId: 'u-1',
      myBattleSide: 'ally'
    }), assertFixedAccessorError,
    `${field}: own accessor must fail without getter execution during native Engine-input construction`);
    assert.equal(getterCalls, 0,
      `${field}: native Engine-input validation must not invoke the own accessor`);

    assert.throws(() => runtimeSkillInventoryProvider({
      actorId: bridged.actorId,
      context: {
        gameClientState: malformedPayload,
        gameClientActorId: bridged.actorId,
        gameClientActorUserId: 'u-1',
        gameClientActorBattleKey: bridged.actorBattleKey,
        gameClientBattleSide: 'ally',
        gameClientPageUserId: 'u-1'
      }
    }), assertFixedAccessorError,
    `${field}: own accessor must fail without getter execution during runtime inventory construction`);
    assert.equal(getterCalls, 0,
      `${field}: runtime inventory validation must not invoke the own accessor`);
  }

  // Cost and optional readiness descriptor fields must be own data
  // properties. A prototype value must not affect normalized costs/readiness
  // while sourceFieldsPresent reports the field absent.
  const hasSafeSkillFieldSourceError = (error, field, present, valueType) => {
    assert.equal(error.code, 'GAME_CLIENT_SKILL_DESCRIPTOR_FIELD_INVALID');
    assert.equal(error.path, `me.skills[0].${field}`);
    assert.equal(error.present, present);
    assert.equal(error.valueType, valueType);
    assert.equal(error.message.includes(String(field === 'cost' ? 7
      : field === 'resource_cost' ? 4
        : field === 'requires_full_resource' ? 1 : 88)), false,
    'source-field rejection must not echo the inherited value');
    return true;
  };

  for (const [field, inheritedValue] of [
    ['cost', 7],
    ['resource_cost', 4],
    ['requires_full_resource', 1],
    ['advanced_skill_id', 88]
  ]) {
    const malformedPayload = battlePayload();
    const malformedDescriptor = { ...malformedPayload.me.skills[0] };
    delete malformedDescriptor[field];
    Object.setPrototypeOf(malformedDescriptor, { [field]: inheritedValue });
    malformedPayload.me.skills = [malformedDescriptor];

    assert.throws(() => gameClientState.buildGameClientNativeEngineInput({
      payload: malformedPayload, pageUserId: 'u-1', myBattleSide: 'ally'
    }), error => hasSafeSkillFieldSourceError(error, field, false, 'inherited'),
    `${field}: inherited data must not influence Engine-input cost/readiness`);

    assert.throws(() => runtimeSkillInventoryProvider({
      actorId: bridged.actorId,
      context: {
        gameClientState: malformedPayload,
        gameClientActorId: bridged.actorId,
        gameClientActorUserId: 'u-1',
        gameClientActorBattleKey: bridged.actorBattleKey,
        gameClientBattleSide: 'ally',
        gameClientPageUserId: 'u-1'
      }
    }), error => hasSafeSkillFieldSourceError(error, field, false, 'inherited'),
    `${field}: inherited data must not create a complete runtime inventory`);
  }

  for (const field of ['cost', 'resource_cost', 'requires_full_resource', 'advanced_skill_id']) {
    let getterCalls = 0;
    const malformedPayload = battlePayload();
    const malformedDescriptor = { ...malformedPayload.me.skills[0] };
    const prototype = Object.create(Object.prototype);
    Object.defineProperty(prototype, field, {
      configurable: true,
      enumerable: true,
      get() {
        getterCalls += 1;
        throw new Error(`${field} inherited getter must not run`);
      }
    });
    delete malformedDescriptor[field];
    Object.setPrototypeOf(malformedDescriptor, prototype);
    malformedPayload.me.skills = [malformedDescriptor];

    assert.throws(() => gameClientState.buildGameClientNativeEngineInput({
      payload: malformedPayload, pageUserId: 'u-1', myBattleSide: 'ally'
    }), error => hasSafeSkillFieldSourceError(error, field, false, 'inherited'),
    `${field}: inherited getter must be rejected before Engine-input construction`);
    assert.equal(getterCalls, 0,
      `${field}: Engine-input construction must not invoke inherited getters`);

    assert.throws(() => runtimeSkillInventoryProvider({
      actorId: bridged.actorId,
      context: {
        gameClientState: malformedPayload,
        gameClientActorId: bridged.actorId,
        gameClientActorUserId: 'u-1',
        gameClientActorBattleKey: bridged.actorBattleKey,
        gameClientBattleSide: 'ally',
        gameClientPageUserId: 'u-1'
      }
    }), error => hasSafeSkillFieldSourceError(error, field, false, 'inherited'),
    `${field}: inherited getter must be rejected before runtime inventory construction`);
    assert.equal(getterCalls, 0,
      `${field}: runtime inventory construction must not invoke inherited getters`);
  }

  for (const field of ['cost', 'resource_cost', 'requires_full_resource', 'advanced_skill_id']) {
    let getterCalls = 0;
    const malformedPayload = battlePayload();
    const malformedDescriptor = { ...malformedPayload.me.skills[0] };
    Object.defineProperty(malformedDescriptor, field, {
      configurable: true,
      enumerable: true,
      get() {
        getterCalls += 1;
        throw new Error(`${field} getter must not execute`);
      }
    });
    malformedPayload.me.skills = [malformedDescriptor];

    assert.throws(() => gameClientState.buildGameClientNativeEngineInput({
      payload: malformedPayload, pageUserId: 'u-1', myBattleSide: 'ally'
    }), error => hasSafeSkillFieldSourceError(error, field, true, 'accessor'),
    `${field}: own accessor must be rejected during Engine-input construction`);
    assert.equal(getterCalls, 0,
      `${field}: Engine-input construction must not execute own descriptor getters`);

    assert.throws(() => runtimeSkillInventoryProvider({
      actorId: bridged.actorId,
      context: {
        gameClientState: malformedPayload,
        gameClientActorId: bridged.actorId,
        gameClientActorUserId: 'u-1',
        gameClientActorBattleKey: bridged.actorBattleKey,
        gameClientBattleSide: 'ally',
        gameClientPageUserId: 'u-1'
      }
    }), error => hasSafeSkillFieldSourceError(error, field, true, 'accessor'),
    `${field}: own accessor must be rejected during runtime inventory construction`);
    assert.equal(getterCalls, 0,
      `${field}: runtime inventory construction must not execute own descriptor getters`);
  }

  // R422 metadata observations are also own-data-only. Known metadata readers
  // and the raw descriptor snapshot must reject accessors without evaluating
  // them, including nested metadata values.
  for (const [field, attachGetter, expectedPresent = true, expectedValueType = 'accessor'] of [
    ['cost_base', descriptor => Object.defineProperty(descriptor, 'cost_base', {
      configurable: true, enumerable: true,
      get() { metadataGetterCalls += 1; throw new Error('cost_base getter must not run'); }
    })],
    ['opaque_metadata', descriptor => Object.defineProperty(descriptor, 'opaque_metadata', {
      configurable: true, enumerable: true,
      get() { metadataGetterCalls += 1; throw new Error('raw snapshot getter must not run'); }
    })],
    ['advanced_effect_json.nested', descriptor => {
      const nested = {};
      Object.defineProperty(nested, 'nested', {
        configurable: true, enumerable: true,
        get() { metadataGetterCalls += 1; throw new Error('nested metadata getter must not run'); }
      });
      descriptor.advanced_effect_json = nested;
    }],
    ['allowed_modes[0] own accessor', descriptor => {
      const modes = ['solo'];
      Object.defineProperty(modes, '0', {
        configurable: true, enumerable: true,
        get() { metadataGetterCalls += 1; throw new Error('allowed_modes own index getter must not run'); }
      });
      descriptor.allowed_modes = modes;
    }],
    ['allowed_modes[0] inherited sparse accessor', descriptor => {
      const modes = [];
      modes.length = 1;
      const prototype = Object.create(Array.prototype);
      Object.defineProperty(prototype, '0', {
        configurable: true, enumerable: true,
        get() { metadataGetterCalls += 1; throw new Error('allowed_modes inherited index getter must not run'); }
      });
      Object.setPrototypeOf(modes, prototype);
      descriptor.allowed_modes = modes;
    }, false, 'inherited']
  ]) {
    let metadataGetterCalls = 0;
    const malformedPayload = battlePayload();
    const malformedDescriptor = { ...malformedPayload.me.skills[0] };
    attachGetter(malformedDescriptor);
    malformedPayload.me.skills = [malformedDescriptor];

    assert.throws(() => gameClientState.buildGameClientNativeEngineInput({
      payload: malformedPayload, pageUserId: 'u-1', myBattleSide: 'ally'
    }), error => {
      assert.equal(error.code, 'R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID');
      assert.equal(typeof error.path, 'string');
      assert.match(error.path, /^me\.skills\[0\]\./);
      assert.equal(error.present, expectedPresent);
      assert.equal(error.valueType, expectedValueType);
      assert.equal(error.message.includes('getter'), false);
      return true;
    }, `${field}: R422 metadata getter must fail closed with fixed diagnostics`);
    assert.equal(metadataGetterCalls, 0,
      `${field}: R422 metadata normalization must never execute an accessor`);

    assert.throws(() => runtimeSkillInventoryProvider({
      actorId: bridged.actorId,
      context: {
        gameClientState: malformedPayload,
        gameClientActorId: bridged.actorId,
        gameClientActorUserId: 'u-1',
        gameClientActorBattleKey: bridged.actorBattleKey,
        gameClientBattleSide: 'ally',
        gameClientPageUserId: 'u-1'
      }
    }), error => error && error.code === 'R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
    `${field}: R422 metadata accessor must not be admitted by the runtime inventory provider`);
    assert.equal(metadataGetterCalls, 0,
      `${field}: runtime inventory validation must never execute metadata accessors`);
  }

  // The accepted current-viewer source shape records skill names and
  // populated targets as strings. Do not let String(array/object) coercion
  // silently bind malformed descriptors to real names or canonical targets.
  for (const [label, mutateName] of [
    ['missing', descriptor => { delete descriptor.name; }],
    ['inherited-only', descriptor => {
      delete descriptor.name;
      Object.setPrototypeOf(descriptor, { name: 'Slash' });
    }],
    ['null', descriptor => { descriptor.name = null; }],
    ['empty', descriptor => { descriptor.name = ''; }],
    ['whitespace-only', descriptor => { descriptor.name = '  '; }],
    ['array', descriptor => { descriptor.name = ['Slash']; }],
    ['object', descriptor => { descriptor.name = { value: 'Slash' }; }],
    ['number', descriptor => { descriptor.name = 17; }],
    ['boolean', descriptor => { descriptor.name = true; }]
  ]) {
    const malformedPayload = battlePayload();
    const malformedDescriptor = { ...malformedPayload.me.skills[0] };
    mutateName(malformedDescriptor);
    malformedPayload.me.skills = [malformedDescriptor];

    assert.throws(() => gameClientState.buildGameClientNativeEngineInput({
      payload: malformedPayload,
      pageUserId: 'u-1',
      myBattleSide: 'ally'
    }), error => hasSanitizedDescriptorError(error, 'GAME_CLIENT_SKILL_NAME_INVALID', 'name'),
    `${label}: R244 must reject malformed skill name before Engine-input construction`);

    assert.throws(() => runtimeSkillInventoryProvider({
      actorId: bridged.actorId,
      context: {
        gameClientState: malformedPayload,
        gameClientActorId: bridged.actorId,
        gameClientActorUserId: 'u-1',
        gameClientActorBattleKey: bridged.actorBattleKey,
        gameClientBattleSide: 'ally',
        gameClientPageUserId: 'u-1'
      }
    }), error => hasSanitizedDescriptorError(error, 'GAME_CLIENT_SKILL_NAME_INVALID', 'name'),
    `${label}: malformed skill name must not be admitted as complete runtime inventory`);
  }

  for (const [label, mutateTarget] of [
    ['array', descriptor => { descriptor.target = ['enemy']; }],
    ['empty-array', descriptor => { descriptor.target = []; }],
    ['object', descriptor => { descriptor.target = { value: 'enemy' }; }],
    ['number', descriptor => { descriptor.target = 17; }],
    ['boolean-true', descriptor => { descriptor.target = true; }],
    ['boolean-false', descriptor => { descriptor.target = false; }],
    ['zero', descriptor => { descriptor.target = 0; }],
    ['undefined', descriptor => { descriptor.target = undefined; }]
  ]) {
    const malformedPayload = battlePayload();
    const malformedDescriptor = { ...malformedPayload.me.skills[0] };
    mutateTarget(malformedDescriptor);
    malformedPayload.me.skills = [malformedDescriptor];

    assert.throws(() => gameClientState.buildGameClientNativeEngineInput({
      payload: malformedPayload,
      pageUserId: 'u-1',
      myBattleSide: 'ally'
    }), error => hasSanitizedDescriptorError(error, 'GAME_CLIENT_SKILL_TARGET_INVALID', 'target'),
    `${label}: populated non-string target must fail before Engine-input construction`);

    assert.throws(() => runtimeSkillInventoryProvider({
      actorId: bridged.actorId,
      context: {
        gameClientState: malformedPayload,
        gameClientActorId: bridged.actorId,
        gameClientActorUserId: 'u-1',
        gameClientActorBattleKey: bridged.actorBattleKey,
        gameClientBattleSide: 'ally',
        gameClientPageUserId: 'u-1'
      }
    }), error => hasSanitizedDescriptorError(error, 'GAME_CLIENT_SKILL_TARGET_INVALID', 'target'),
    `${label}: populated non-string target must not be admitted as complete runtime inventory`);
  }

  // An inherited target is not a documented absence fallback. Prototype
  // values must be rejected rather than silently replaced by the enemy default.
  for (const [label, inheritedTarget] of [
    ['inherited-string', 'ally_dead'],
    ['inherited-array', ['enemy']]
  ]) {
    const malformedPayload = battlePayload();
    const malformedDescriptor = { ...malformedPayload.me.skills[0] };
    delete malformedDescriptor.target;
    Object.setPrototypeOf(malformedDescriptor, { target: inheritedTarget });
    malformedPayload.me.skills = [malformedDescriptor];

    assert.throws(() => gameClientState.buildGameClientNativeEngineInput({
      payload: malformedPayload,
      pageUserId: 'u-1',
      myBattleSide: 'ally'
    }), error => hasSanitizedDescriptorError(error, 'GAME_CLIENT_SKILL_TARGET_INVALID', 'target'),
    `${label}: inherited targets must fail before Engine-input construction`);

    assert.throws(() => runtimeSkillInventoryProvider({
      actorId: bridged.actorId,
      context: {
        gameClientState: malformedPayload,
        gameClientActorId: bridged.actorId,
        gameClientActorUserId: 'u-1',
        gameClientActorBattleKey: bridged.actorBattleKey,
        gameClientBattleSide: 'ally',
        gameClientPageUserId: 'u-1'
      }
    }), error => hasSanitizedDescriptorError(error, 'GAME_CLIENT_SKILL_TARGET_INVALID', 'target'),
    `${label}: inherited target must not be admitted as complete runtime inventory`);
  }

  for (const [label, mutateTarget] of [
    ['missing', descriptor => { delete descriptor.target; }],
    ['null', descriptor => { descriptor.target = null; }],
    ['empty-string', descriptor => { descriptor.target = ''; }]
  ]) {
    const fallbackPayload = battlePayload();
    const fallbackDescriptor = { ...fallbackPayload.me.skills[0] };
    mutateTarget(fallbackDescriptor);
    fallbackPayload.me.skills = [fallbackDescriptor];

    const normalized = gameClientState.normalizeGameClientBattleState(fallbackPayload, {
      pageUserId: 'u-1',
      myBattleSide: 'ally'
    });
    assert.equal(normalized.me.skills[0].targetType, 'enemy',
      `${label}: page-documented absent/null/empty target fallback remains enemy`);
  }

  const validStringTargetPayload = battlePayload();
  validStringTargetPayload.me.skills[0].target = 'ally_dead';
  const validStringTarget = gameClientState.normalizeGameClientBattleState(validStringTargetPayload, {
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  assert.equal(validStringTarget.me.skills[0].targetType, 'ally_dead',
    'a valid source target string is preserved exactly rather than coerced');
  assert.equal(validStringTarget.me.skills[0].panel, 'reviveGrid',
    'valid source target strings retain their documented client panel mapping');

  // The historical raw inventory contains a numeric roster-object .slot leaf
  // separately from the parent players_by_num map key. R244 deliberately uses
  // the map key for native position/actor binding; neither a conflicting value
  // nor a malformed .slot member may be promoted into that identity boundary.
  for (const [label, rawSlot] of [
    ['conflicting numeric raw slot', 5],
    ['malformed object raw slot', { position: 5 }]
  ]) {
    const rawSlotPayload = battlePayload();
    rawSlotPayload.teams.ally.players_by_num['1'].slot = rawSlot;
    const rawSlotBridge = gameClientState.buildGameClientNativeEngineInput({
      payload: rawSlotPayload, pageUserId: 'u-1', myBattleSide: 'ally'
    });
    const rawSlotActor = rawSlotBridge.roster.find(unit => unit.id === rawSlotBridge.actorId);
    assert.equal(rawSlotBridge.actorBattleKey, 'ally:1',
      label + ' must not change turn-key actor resolution');
    assert.equal(rawSlotActor.position, 1,
      label + ' must not override native position from the parent map key');
    assert.equal(rawSlotBridge.nativeIdToBattleKey[rawSlotBridge.actorId], 'ally:1',
      label + ' must not change the native-ID-to-battle-key bridge');
    assert.equal(Object.hasOwn(rawSlotActor, 'slot'), false,
      label + ' must not be copied into native Engine identity');
  }

  const absentProfilePayload = battlePayload();
  delete absentProfilePayload.teams.ally.players_by_num['1'].hp_max;
  delete absentProfilePayload.teams.ally.players_by_num['1'].role;
  const absentProfile = gameClientState.buildGameClientNativeEngineInput({
    payload: absentProfilePayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const absentProfileActor = absentProfile.roster.find(unit => unit.id === absentProfile.actorId);
  assert.equal(absentProfileActor.sourceFieldStates.hp_max, 'absent');
  assert.equal(Object.hasOwn(absentProfileActor, 'maxHP'), false,
    'an absent HP maximum must remain unknown rather than being fabricated');
  assert.equal(Object.hasOwn(absentProfileActor, 'class'), false,
    'an absent advanced class and role must not produce a class label');
  assert.equal(bridged.nativeIdToBattleKey[bridged.actorId], 'ally:1');
  assert.equal(Object.getPrototypeOf(bridged.nativeIdToBattleKey), null);
  assert.equal(Object.hasOwn(bridgedActor, 'tokensMax'), false,
    'the bridge does not infer an unsupported token maximum');
  assert.equal(bridgedActor.sourceFieldStates.advanced_class_name, 'absent');
  assert.equal(bridgedActor.sourceFieldStates.advanced_resource_max, 'absent');
  assert.equal(Object.hasOwn(bridgedActor, 'username'), false,
    'account display names never enter the Engine roster');
  const provenancePayload = battlePayload();
  provenancePayload.me.tokens = 0;
  provenancePayload.teams.ally.players_by_num['1'].tokens = 0;
  provenancePayload.teams.ally.players_by_num['1'].shield = null;
  delete provenancePayload.teams.ally.players_by_num['1'].advanced_resource;
  const provenanceBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: provenancePayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const provenanceActor = provenanceBridge.roster.find(unit => unit.id === provenanceBridge.actorId);
  assert.equal(provenanceActor.tokens, 0,
    'explicit numeric zero remains a known source value');
  assert.equal(provenanceActor.sourceFieldStates.shield, 'null');
  assert.equal(provenanceActor.shield, null,
    'explicit null remains distinct from absent shield');
  assert.equal(provenanceActor.sourceFieldStates.advanced_resource, 'absent');
  assert.equal(Object.hasOwn(provenanceActor, 'resource'), false,
    'absent resource remains absent instead of becoming zero');
  const nonNumericSlotPayload = battlePayload({
    turn: { user_id: 'u-1', side: 'ally', key: 'ally:main' },
    teams: {
      ally: { players_by_num: { main: { key: 'ally:main', alive: true, hp: 100, hp_max: 100, role: 'Warrior' } } },
      enemy: battlePayload().teams.enemy
    }
  });
  identityError(() => gameClientState.buildGameClientNativeEngineInput({
    payload: nonNumericSlotPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  }), 'GAME_CLIENT_NATIVE_ENGINE_INPUT_SLOT_INVALID');
  const outOfRangeSlotPayload = battlePayload({
    turn: { user_id: 'u-1', side: 'ally', key: 'ally:6' },
    teams: {
      ally: { players_by_num: { '6': { key: 'ally:6', alive: true, hp: 100, hp_max: 100, role: 'Warrior' } } },
      enemy: battlePayload().teams.enemy
    }
  });
  identityError(() => gameClientState.buildGameClientNativeEngineInput({
    payload: outOfRangeSlotPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  }), 'GAME_CLIENT_NATIVE_ENGINE_INPUT_SLOT_INVALID');
  identityError(() => gameClientState.buildGameClientNativeEngineInput({
    payload: battlePayload(), pageUserId: 'other-user', myBattleSide: 'ally'
  }), 'GAME_CLIENT_NATIVE_ENGINE_INPUT_NOT_CURRENT_ACTOR');
  const opposingTurnKeyPayload = battlePayload({
    turn: { user_id: 'u-1', side: 'ally', key: 'enemy:1' }
  });
  identityError(() => gameClientState.buildGameClientNativeEngineInput({
    payload: opposingTurnKeyPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  }), 'GAME_CLIENT_TURN_KEY_NOT_IN_TEAM_ROSTER',
  'R244 rejects an opposing-side key before constructing a native actor');
  const duplicatedBattleKeyPayload = battlePayload({
    turn: { user_id: 'u-1', side: 'ally', key: 'shared:key' },
    teams: {
      ally: { players_by_num: { '1': { key: 'shared:key', alive: true, hp: 100 } } },
      enemy: { players_by_num: { '1': { key: 'shared:key', alive: true, hp: 100 } } }
    }
  });
  identityError(() => gameClientState.buildGameClientNativeEngineInput({
    payload: duplicatedBattleKeyPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  }), 'GAME_CLIENT_NATIVE_ENGINE_INPUT_BATTLE_KEY_DUPLICATE');

  // Any one supported identity field is sufficient, but every populated field
  // must be valid and all populated identities must agree.
  for (const payload of [
    { season_match: { id: 7001 } },
    { match_id: '7001' },
    { match: { match_id: 7001 } },
    { season_match: { id: 7001 }, match_id: '7001', match: { match_id: 7001 } },
    { season_match: { id: 7001 }, match_id: null, match: { match_id: 7001 } }
  ]) {
    const result = resolve(payload, 7001);
    assert.equal(result.matchId, 7001);
    assert.equal(result.matchIdString, '7001');
    assert.ok(result.sources.length >= 1);
  }

  identityError(() => resolve({ season_match: {}, match_id: null, match: {} }, 7001),
    'GAME_CLIENT_ACTION_MATCH_ID_MISSING');
  identityError(() => resolve({ season_match: { id: 7001 }, match_id: 7002 }, 7001),
    'GAME_CLIENT_ACTION_MATCH_ID_CONFLICT');
  identityError(() => resolve({ season_match: { id: 7002 } }, 7001),
    'GAME_CLIENT_ACTION_MATCH_ID_MISMATCH');
  identityError(() => resolve({ season_match: { id: 7001 }, match_id: true }, 7001),
    'GAME_CLIENT_ACTION_MATCH_ID_INVALID');
  identityError(() => resolve({ match_id: 7001 }, 0),
    'GAME_CLIENT_ACTION_MATCH_ID_EXPECTED_INVALID');

  for (const invalid of [0, -1, false, true, 1.5, '1x', '', Number.MAX_SAFE_INTEGER + 1]) {
    identityError(() => resolve({ match_id: invalid }, 7001), 'GAME_CLIENT_ACTION_MATCH_ID_INVALID');
  }

  // The actual request builder uses the validated response identity, not an
  // unrelated caller-provided value.
  const request = buildRequest();
  assert.equal(request.targetType, 'enemy',
    'the ordinary source descriptor retains the page-documented enemy target');

  // The page's only target fallback is missing, own-null or own-empty -> enemy.
  // R245 must use the same R244 typed parser rather than truthiness coercion.
  for (const [label, mutate] of [
    ['absent', descriptor => { delete descriptor.target; }],
    ['null', descriptor => { descriptor.target = null; }],
    ['empty string', descriptor => { descriptor.target = ''; }]
  ]) {
    const payload = battlePayload();
    mutate(payload.me.skills[0]);
    const fallback = buildRequest(payload);
    assert.equal(fallback.targetType, 'enemy',
      label + ': the narrowly documented client fallback remains available at the direct request boundary');
    assert.equal(fallback.targetKey, 'enemy:1');
  }

  // Populated falsey/malformed values must not be silently promoted to enemy.
  for (const [label, value] of [
    ['Boolean false', false],
    ['numeric zero', 0],
    ['positive number', 1],
    ['own undefined', undefined],
    ['object', {}]
  ]) {
    const payload = battlePayload();
    payload.me.skills[0].target = value;
    assert.throws(() => buildRequest(payload),
      error => error && error.code === 'GAME_CLIENT_SKILL_TARGET_INVALID',
      label + ': populated non-string target metadata must fail closed');
  }

  let accessorReads = 0;
  const accessorTargetPayload = battlePayload();
  Object.defineProperty(accessorTargetPayload.me.skills[0], 'target', {
    configurable: true,
    enumerable: true,
    get() {
      accessorReads += 1;
      return 'enemy';
    }
  });
  assert.throws(() => buildRequest(accessorTargetPayload),
    error => error && error.code === 'GAME_CLIENT_SKILL_TARGET_INVALID',
    'an accessor target must not be invoked or treated as an enemy target');
  assert.equal(accessorReads, 0, 'the request builder must inspect target descriptors without invoking getters');

  const inheritedTargetPayload = battlePayload();
  const inheritedTargetDescriptor = { ...inheritedTargetPayload.me.skills[0] };
  delete inheritedTargetDescriptor.target;
  Object.setPrototypeOf(inheritedTargetDescriptor, { target: 'enemy' });
  inheritedTargetPayload.me.skills = [inheritedTargetDescriptor];
  assert.throws(() => buildRequest(inheritedTargetPayload),
    error => error && error.code === 'GAME_CLIENT_SKILL_TARGET_INVALID',
    'an inherited target must not be treated as an observed client descriptor');

  const selfTargetPayload = battlePayload();
  selfTargetPayload.me.skills[0].target = 'self';
  const selfTargetRequest = buildRequest(selfTargetPayload);
  assert.equal(selfTargetRequest.targetType, 'self');
  assert.equal(selfTargetRequest.targetKey, '',
    'the supported self target retains the page empty-target-key representation');

  const allyAliveTargetPayload = battlePayload();
  allyAliveTargetPayload.me.skills[0].target = 'ally_alive';
  allyAliveTargetPayload.teams.ally.players_by_num['2'] = {
    key: 'ally:2', alive: true, hp: 100
  };
  allyAliveTargetPayload.teams.enemy.players_by_num['2'] = {
    key: 'enemy:2', alive: true, hp: 100
  };
  const allyAliveTargetRequest = buildRequest(
    allyAliveTargetPayload,
    7001,
    0,
    'native-ally-2',
    { 'native-ally': 'ally:1', 'native-enemy': 'enemy:1', 'native-ally-2': 'ally:2' }
  );
  assert.equal(allyAliveTargetRequest.targetType, 'ally_alive');
  assert.equal(allyAliveTargetRequest.targetKey, 'ally:2');

  const unsupportedTargetPayload = battlePayload();
  unsupportedTargetPayload.me.skills[0].target = 'future_target';
  assert.throws(() => buildRequest(unsupportedTargetPayload),
    error => error && error.code === 'GAME_CLIENT_ACTION_TARGET_TYPE_UNSUPPORTED',
    'a populated but unsupported target string must remain unsupported, not become enemy');

  const opposingSideActorPayload = battlePayload({
    turn: { user_id: 'u-1', side: 'ally', key: 'enemy:1' }
  });
  const opposingSideTurnAssessment = actionTransport.currentManualTurn(opposingSideActorPayload, {
    pageUserId: 'u-1', myBattleSide: 'ally', expectedMatchId: 7001
  });
  assert.equal(opposingSideTurnAssessment.eligible, false);
  assert.ok(opposingSideTurnAssessment.reasons.includes('turn_key_side_mismatch'),
    'shared R245 eligibility must reject a turn key mapped to the opposing side');
  identityError(() => actionTransport.buildGameClientUseSkillRequest({
    payload: opposingSideActorPayload,
    action: { actorId: 'native-ally', skill: { name: 'Slash', cost: 0 }, targetId: 'native-enemy' },
    pageUserId: 'u-1',
    myBattleSide: 'ally',
    nativeActorId: 'native-ally',
    actorBattleKey: 'enemy:1',
    nativeIdToBattleKey: { 'native-ally': 'enemy:1', 'native-enemy': 'ally:1' },
    matchId: 7001,
    lastLogId: 12
  }), 'GAME_CLIENT_ACTION_NOT_CURRENT_ACTOR_TURN');
  // The current-turn proof is a same-response identity chain, not a string-coerced
  // account comparison: page pin, me.user_id, turn.user_id and the unique
  // turn-key roster row must all name the same supported value and type.
  const numericIdentityPayload = battlePayload();
  numericIdentityPayload.me.user_id = 4401;
  numericIdentityPayload.turn.user_id = 4401;
  numericIdentityPayload.teams.ally.players_by_num['1'].user_id = 4401;
  assert.equal(actionTransport.currentManualTurn(numericIdentityPayload, {
    pageUserId: 4401, myBattleSide: 'ally', expectedMatchId: 7001
  }).eligible, true, 'matching JSON-number identity fields retain the eligible path');

  const mixedMeIdentityPayload = structuredClone(numericIdentityPayload);
  mixedMeIdentityPayload.me.user_id = '4401';
  const mixedMeIdentity = actionTransport.currentManualTurn(mixedMeIdentityPayload, {
    pageUserId: 4401, myBattleSide: 'ally', expectedMatchId: 7001
  });
  assert.equal(mixedMeIdentity.eligible, false,
    'a text-identical but differently typed me.user_id cannot pass the canonical R245 gate');
  assert.ok(mixedMeIdentity.reasons.includes('account_identity_mismatch'));

  const mismatchedRosterIdentityPayload = structuredClone(numericIdentityPayload);
  mismatchedRosterIdentityPayload.teams.ally.players_by_num['1'].user_id = 4402;
  const mismatchedRosterIdentity = actionTransport.currentManualTurn(mismatchedRosterIdentityPayload, {
    pageUserId: 4401, myBattleSide: 'ally', expectedMatchId: 7001
  });
  assert.equal(mismatchedRosterIdentity.eligible, false,
    'the row mapped by turn.key must also identify the pinned viewer');
  assert.ok(mismatchedRosterIdentity.reasons.includes('turn_roster_user_identity_mismatch'));

  const mixedRosterIdentityPayload = structuredClone(numericIdentityPayload);
  mixedRosterIdentityPayload.teams.ally.players_by_num['1'].user_id = '4401';
  const mixedRosterIdentity = actionTransport.currentManualTurn(mixedRosterIdentityPayload, {
    pageUserId: 4401, myBattleSide: 'ally', expectedMatchId: 7001
  });
  assert.equal(mixedRosterIdentity.eligible, false,
    'a text-identical but differently typed roster user_id cannot pass R245');

  const unsafeNumericIdentityPayload = structuredClone(numericIdentityPayload);
  const unsafeUserId = Number.MAX_SAFE_INTEGER + 1;
  unsafeNumericIdentityPayload.me.user_id = unsafeUserId;
  unsafeNumericIdentityPayload.turn.user_id = unsafeUserId;
  unsafeNumericIdentityPayload.teams.ally.players_by_num['1'].user_id = unsafeUserId;
  const unsafeNumericIdentity = actionTransport.currentManualTurn(unsafeNumericIdentityPayload, {
    pageUserId: unsafeUserId, myBattleSide: 'ally', expectedMatchId: 7001
  });
  assert.equal(unsafeNumericIdentity.eligible, false,
    'unsafe JavaScript integers cannot be used as current-viewer account identities');

  const missingRosterIdentityPayload = structuredClone(numericIdentityPayload);
  delete missingRosterIdentityPayload.teams.ally.players_by_num['1'].user_id;
  const missingRosterIdentity = actionTransport.currentManualTurn(missingRosterIdentityPayload, {
    pageUserId: 4401, myBattleSide: 'ally', expectedMatchId: 7001
  });
  assert.equal(missingRosterIdentity.eligible, false,
    'a missing mapped roster identity cannot complete the current-turn proof');

  // Accessor-backed values are not part of the JSON state contract. The R245
  // gate must reject them by descriptor inspection without invoking getters.
  function assertIdentityAccessorNotInvoked(label, configure, expectedCode = 'GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID') {
    const payload = battlePayload();
    let getterCalls = 0;
    configure(payload, () => { getterCalls += 1; });
    assert.throws(
      () => actionTransport.currentManualTurn(payload, {
        pageUserId: 'u-1', myBattleSide: 'ally', expectedMatchId: 7001
      }),
      error => error?.code === expectedCode,
      label + ': malformed accessor must fail through its fixed identity error'
    );
    assert.equal(getterCalls, 0, label + ': accessor getter must never execute');
  }

  assertIdentityAccessorNotInvoked('match.match_id', (payload, onRead) => {
    Object.defineProperty(payload.match, 'match_id', {
      configurable: true, enumerable: true, get: onRead
    });
  }, 'GAME_CLIENT_ACTION_MATCH_ID_INVALID');
  assertIdentityAccessorNotInvoked('top-level match record', (payload, onRead) => {
    Object.defineProperty(payload, 'match', {
      configurable: true, enumerable: true, get: onRead
    });
  }, 'GAME_CLIENT_ACTION_MATCH_ID_INVALID');
  assertIdentityAccessorNotInvoked('me.user_id', (payload, onRead) => {
    Object.defineProperty(payload.me, 'user_id', {
      configurable: true, enumerable: true, get: onRead
    });
  });
  assertIdentityAccessorNotInvoked('turn.key', (payload, onRead) => {
    Object.defineProperty(payload.turn, 'key', {
      configurable: true, enumerable: true, get: onRead
    });
  });
  assertIdentityAccessorNotInvoked('turn.side', (payload, onRead) => {
    Object.defineProperty(payload.turn, 'side', {
      configurable: true, enumerable: true, get: onRead
    });
  });
  assertIdentityAccessorNotInvoked('turn.user_id', (payload, onRead) => {
    Object.defineProperty(payload.turn, 'user_id', {
      configurable: true, enumerable: true, get: onRead
    });
  });
  assertIdentityAccessorNotInvoked('players_by_num slot', (payload, onRead) => {
    Object.defineProperty(payload.teams.ally.players_by_num, '1', {
      configurable: true, enumerable: true, get: onRead
    });
  });
  assertIdentityAccessorNotInvoked('mapped row key', (payload, onRead) => {
    Object.defineProperty(payload.teams.ally.players_by_num['1'], 'key', {
      configurable: true, enumerable: true, get: onRead
    });
  });
  assertIdentityAccessorNotInvoked('mapped row user_id', (payload, onRead) => {
    Object.defineProperty(payload.teams.ally.players_by_num['1'], 'user_id', {
      configurable: true, enumerable: true, get: onRead
    });
  });
  assertIdentityAccessorNotInvoked('viewer.is_party_leader', (payload, onRead) => {
    payload.viewer = {};
    Object.defineProperty(payload.viewer, 'is_party_leader', {
      configurable: true, enumerable: true, get: onRead
    });
  });

  // Inherited identity values are ignored rather than read through a prototype.
  const inheritedMeIdentityPayload = battlePayload();
  let inheritedGetterCalls = 0;
  delete inheritedMeIdentityPayload.me.user_id;
  const inheritedMePrototype = Object.create(Object.prototype);
  Object.defineProperty(inheritedMePrototype, 'user_id', {
    configurable: true,
    get() { inheritedGetterCalls += 1; return 'u-1'; }
  });
  Object.setPrototypeOf(inheritedMeIdentityPayload.me, inheritedMePrototype);
  const inheritedMeIdentity = actionTransport.currentManualTurn(inheritedMeIdentityPayload, {
    pageUserId: 'u-1', myBattleSide: 'ally', expectedMatchId: 7001
  });
  assert.equal(inheritedMeIdentity.eligible, false);
  assert.ok(inheritedMeIdentity.reasons.includes('account_identity_mismatch'));
  assert.equal(inheritedGetterCalls, 0,
    'an inherited identity getter must not execute during current-turn assessment');

  // The complete roster is projected again when constructing an action
  // request. That downstream consumer must obey the same own-data boundary
  // as currentManualTurn; a valid actor cannot make other roster rows trusted.
  function makeRosterCoercionSentinel(counter, label) {
    return {
      [Symbol.toPrimitive]() {
        counter.count += 1;
        throw new Error(label + ' coercion hook must not execute');
      },
      toString() {
        counter.count += 1;
        throw new Error(label + ' string hook must not execute');
      }
    };
  }

  {
    const payload = battlePayload();
    let getterCalls = 0;
    const nonActorRow = { user_id: 'u-2', alive: true, hp: 100 };
    const inherited = Object.create(Object.prototype);
    Object.defineProperty(inherited, 'key', {
      configurable: true,
      get() {
        getterCalls += 1;
        throw new Error('non-actor inherited battle key getter must not execute');
      }
    });
    Object.setPrototypeOf(nonActorRow, inherited);
    payload.teams.ally.players_by_num['2'] = nonActorRow;
    assert.throws(
      () => buildRequest(payload),
      error => error?.code === 'GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID'
        && error.path === 'teams.ally.players_by_num.2.key'
        && error.valueType === 'inherited',
      'current-turn roster identity must reject an inherited non-actor battle key before target projection'
    );
    assert.equal(getterCalls, 0,
      'target roster projection must not read an inherited key getter on a non-actor row');
  }

  {
    const payload = battlePayload();
    const coercions = { count: 0 };
    payload.turn.key = makeRosterCoercionSentinel(coercions, 'turn.key');
    assert.throws(
      () => buildRequest(payload),
      error => error?.code === 'GAME_CLIENT_ACTION_FIELD_TYPE_INVALID'
        && error.path === 'turn.key',
      'the own-data turn key must be a nonempty string, not a coercible object'
    );
    assert.equal(coercions.count, 0,
      'currentManualTurn must reject an object-valued turn key without coercion');
  }

  {
    const payload = battlePayload();
    const coercions = { count: 0 };
    payload.teams.enemy.players_by_num['1'].key =
      makeRosterCoercionSentinel(coercions, 'roster key');
    assert.throws(
      () => buildRequest(payload),
      error => error?.code === 'GAME_CLIENT_ACTION_FIELD_TYPE_INVALID'
        && error.path === 'teams.enemy.players_by_num.1.key',
      'the target roster key must be an own nonempty string'
    );
    assert.equal(coercions.count, 0,
      'targetLookupFromState must not stringify an object-valued battle key');
  }

  {
    const payload = battlePayload();
    const coercions = { count: 0 };
    payload.teams.enemy.players_by_num['1'].hp =
      makeRosterCoercionSentinel(coercions, 'roster hp');
    assert.throws(
      () => buildRequest(payload),
      error => error?.code === 'GAME_CLIENT_ACTION_FIELD_TYPE_INVALID'
        && error.path === 'teams.enemy.players_by_num.1.hp',
      'the target roster HP field must not invoke caller-controlled numeric coercion'
    );
    assert.equal(coercions.count, 0,
      'targetLookupFromState must reject object HP values before Number()');
  }

  // Genuinely absent life-state fields retain the existing fallback.
  // Keep the non-actor row out of target selection while proving the whole
  // roster projection can still complete when both fields are truly absent.
  {
    const payload = battlePayload();
    payload.teams.ally.players_by_num['2'] = {
      key: 'ally:2', user_id: 'u-2'
    };
    const request = buildRequest(payload);
    assert.equal(request.targetKey, 'enemy:1');
  }

  // An inherited alive value is not equivalent to an absent observation:
  // reject its descriptor without executing the getter or building a request.
  {
    const payload = battlePayload();
    let getterCalls = 0;
    const row = { key: 'ally:2', user_id: 'u-2', hp: 100 };
    const prototype = Object.create(Object.prototype);
    Object.defineProperty(prototype, 'alive', {
      configurable: true,
      get() { getterCalls += 1; return false; }
    });
    Object.setPrototypeOf(row, prototype);
    payload.teams.ally.players_by_num['2'] = row;
    assert.throws(
      () => buildRequest(payload),
      error => error?.code === 'GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID'
        && error.path === 'teams.ally.players_by_num.2.alive',
      'an inherited alive accessor must not be collapsed into the legacy absent-field fallback'
    );
    assert.equal(getterCalls, 0,
      'the inherited alive getter must not execute during target lookup');
  }

  // With an own live flag, an inherited hp value could otherwise be
  // collapsed to null and classify an actually-dead target as alive.
  {
    const payload = battlePayload();
    let getterCalls = 0;
    const row = { key: 'ally:2', user_id: 'u-2', alive: true };
    const prototype = Object.create(Object.prototype);
    Object.defineProperty(prototype, 'hp', {
      configurable: true,
      get() { getterCalls += 1; return 0; }
    });
    Object.setPrototypeOf(row, prototype);
    payload.teams.ally.players_by_num['2'] = row;
    assert.throws(
      () => buildRequest(payload),
      error => error?.code === 'GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID'
        && error.path === 'teams.ally.players_by_num.2.hp',
      'an inherited hp accessor must not be collapsed into an unknown-and-alive state'
    );
    assert.equal(getterCalls, 0,
      'the inherited hp getter must not execute during target lookup');
  }

  // Inherited-field inspection is cycle-safe and bounded. A legal Proxy can
  // return itself (or an abnormally deep chain) from getPrototypeOf(); neither
  // case may hang the request builder or degrade into an absent-field fallback.
  {
    const payload = battlePayload();
    const row = { key: 'ally:2', user_id: 'u-2', hp: 100 };
    let proxy;
    let prototypeCalls = 0;
    proxy = new Proxy(row, {
      getPrototypeOf() {
        prototypeCalls += 1;
        return proxy;
      }
    });
    payload.teams.ally.players_by_num['2'] = proxy;
    assert.throws(
      () => buildRequest(payload),
      error => error?.code === 'GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID'
        && error.path === 'teams.ally.players_by_num.2.alive'
        && error.valueType === 'prototype_cycle',
      'a self-returning roster Proxy prototype must fail closed at the inherited alive boundary'
    );
    assert.equal(prototypeCalls, 1,
      'a repeated Proxy prototype identity is rejected without an unbounded walk');
  }

  {
    const payload = battlePayload();
    const row = { key: 'ally:2', user_id: 'u-2', hp: 100 };
    let deepPrototype = Object.create(null);
    for (let index = 0; index < 130; index += 1) {
      deepPrototype = Object.create(deepPrototype);
    }
    let prototypeCalls = 0;
    const proxy = new Proxy(row, {
      getPrototypeOf() {
        prototypeCalls += 1;
        return deepPrototype;
      }
    });
    payload.teams.ally.players_by_num['2'] = proxy;
    assert.throws(
      () => buildRequest(payload),
      error => error?.code === 'GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID'
        && error.path === 'teams.ally.players_by_num.2.alive'
        && error.valueType === 'prototype_depth_limit',
      'an over-depth roster prototype chain must fail closed'
    );
    assert.equal(prototypeCalls, 1,
      'the Proxy boundary is inspected once before the bounded depth refusal');
  }

  {
    const payload = battlePayload();
    const row = { key: 'ally:2', user_id: 'u-2', hp: 100 };
    let thrownCodeGetterCalls = 0;
    const thrownValue = {};
    Object.defineProperty(thrownValue, 'code', {
      get() {
        thrownCodeGetterCalls += 1;
        return 'caller-controlled';
      }
    });
    const proxy = new Proxy(row, {
      getPrototypeOf() {
        throw thrownValue;
      }
    });
    payload.teams.ally.players_by_num['2'] = proxy;
    assert.throws(
      () => buildRequest(payload),
      error => error?.code === 'GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID'
        && error.path === 'teams.ally.players_by_num.2.alive'
        && error.valueType === 'reflection_error',
      'a thrown prototype reflection value must become a fixed own-data diagnostic'
    );
    assert.equal(thrownCodeGetterCalls, 0,
      'reflection-thrown values are never inspected during R245 error normalization');
  }

  {
    const payload = battlePayload();
    const row = { key: 'ally:2', user_id: 'u-2', hp: 100 };
    let thrownCodeGetterCalls = 0;
    const thrownValue = {};
    Object.defineProperty(thrownValue, 'code', {
      get() {
        thrownCodeGetterCalls += 1;
        return 'caller-controlled';
      }
    });
    const proxy = new Proxy(row, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'alive') throw thrownValue;
        return Reflect.getOwnPropertyDescriptor(target, key);
      }
    });
    payload.teams.ally.players_by_num['2'] = proxy;
    assert.throws(
      () => buildRequest(payload),
      error => error?.code === 'GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID'
        && error.path === 'teams.ally.players_by_num.2.alive'
        && error.valueType === 'reflection_error',
      'a thrown own-descriptor reflection value must become a fixed own-data diagnostic'
    );
    assert.equal(thrownCodeGetterCalls, 0,
      'own-descriptor reflection exceptions are never inspected');
  }

  // Valid own-data rosters still materialize the exact existing request.
  assert.equal(buildRequest().action, 'use_skill');

  const missingTurnKeyPayload = battlePayload({
    turn: { user_id: 'u-1', side: 'ally', key: 'missing:1' }
  });
  const missingTurnKeyAssessment = actionTransport.currentManualTurn(missingTurnKeyPayload, {
    pageUserId: 'u-1', myBattleSide: 'ally', expectedMatchId: 7001
  });
  assert.equal(missingTurnKeyAssessment.eligible, false);
  assert.ok(missingTurnKeyAssessment.reasons.includes('turn_key_roster_membership_missing_or_ambiguous'),
    'a turn key absent from the full response roster is not an eligible actor');

  // A GET can return rows after its request cursor. Preserve the original GET
  // cursor for reconciliation while retaining the newest log ID for the POST.
  // Both R245 eligibility and the R245→R246 cursor receipt must reject
  // turn values that Number() would coerce into a safe integer.
  const strictTurnValid = battlePayload({
    match: { match_id: 7001, turn_no: 5, ended: false }
  });
  assert.equal(actionTransport.currentManualTurn(strictTurnValid, {
    pageUserId: 'u-1', myBattleSide: 'ally', expectedMatchId: 7001
  }).turnNo, 5);
  assert.equal(actionTransport.requireContiguousResponseLogCursor(
    strictTurnValid, { matchId: 7001, sinceLogId: 12 }
  ).turnNo, 5);
  for (const invalidTurnNo of [
    true, false, null, undefined, '', ' ', '5', ' 5', '5.0', 5.5,
    [], {}, NaN, Infinity, -1
  ]) {
    const malformedTurnPayload = battlePayload({
      match: { match_id: 7001, turn_no: invalidTurnNo, ended: false }
    });
    assert.throws(
      () => actionTransport.currentManualTurn(malformedTurnPayload, {
        pageUserId: 'u-1', myBattleSide: 'ally', expectedMatchId: 7001
      }),
      error => error?.code === 'GAME_CLIENT_ACTION_INTEGER_INVALID',
      `R245 current-turn assessment rejects: ${String(invalidTurnNo)}`
    );
    assert.throws(
      () => actionTransport.requireContiguousResponseLogCursor(
        malformedTurnPayload, { matchId: 7001, sinceLogId: 12 }
      ),
      error => error?.code === 'R246_INTEGER_INVALID',
      `R245 cursor evidence rejects malformed source turn: ${String(invalidTurnNo)}`
    );
  }

  const responseWithNewLogs = battlePayload({
    match: { match_id: 7001, turn_no: 5, ended: false },
    last_log_id: 14,
    new_logs: [{ id: 13 }, { id: 14 }]
  });
  const cursorPair = actionTransport.resolveSubmissionCursorPair({
    payload: responseWithNewLogs,
    sinceLogId: 12
  });
  assert.deepEqual(cursorPair, { sinceLogId: 12, lastLogId: 14 });
  const responseBatchEvidence = actionTransport.requireContiguousResponseLogCursor(
    responseWithNewLogs, { matchId: 7001, sinceLogId: cursorPair.sinceLogId }
  );
  assert.equal(responseBatchEvidence.cursor.sinceLogId, 12);
  assert.equal(responseBatchEvidence.cursor.status, 'contiguous_response_batch_only');
  // A response-end cursor cannot stand in for the original GET request
  // cursor. Missing, blank, malformed, negative and fractional cursors fail
  // closed; zero is a valid explicit first-page cursor.
  for (const missingCursor of [undefined, null, '', ' ', '12x', -1, 1.5, NaN, Infinity]) {
    assert.throws(() => actionTransport.resolveSubmissionCursorPair({
      payload: responseWithNewLogs,
      sinceLogId: missingCursor
    }), error => error && error.code === 'GAME_CLIENT_ACTION_LOG_CURSOR_REQUIRED');
  }
  for (const invalidCursor of [undefined, null, '', ' ', '12x', -1, 1.5, NaN, Infinity]) {
    assert.throws(() => actionTransport.requireContiguousResponseLogCursor(
      responseWithNewLogs, { matchId: 7001, sinceLogId: invalidCursor }
    ), error => error && error.code === 'GAME_CLIENT_ACTION_LOG_CURSOR_REQUIRED');
  }
  assert.deepEqual(actionTransport.resolveSubmissionCursorPair({
    payload: responseWithNewLogs,
    sinceLogId: 0
  }), { sinceLogId: 0, lastLogId: 14 });
  assert.deepEqual(actionTransport.resolveSubmissionCursorPair({
    payload: responseWithNewLogs,
    sinceLogId: '12',
    lastLogId: 15
  }), { sinceLogId: 12, lastLogId: 15 });

  // Verify that the runner itself uses the cursor-pair helper and forwards both
  // values to submit. The production lock intentionally prevents executing
  // transport.submit in this test; do not bypass it just to capture arguments.
  const runnerSource = actionTransport.runGameClientEngineTurn.toString();
  assert.ok(runnerSource.includes('resolveSubmissionCursorPair({'),
    'the one-turn runner must use the tested cursor-pair resolver');
  assert.ok(runnerSource.includes('payload, sinceLogId, lastLogId'),
    'the runner must resolve the original GET cursor alongside the POST cursor');
  assert.ok(runnerSource.includes('sinceLogId: submissionCursors.sinceLogId'),
    'the original GET cursor must be forwarded to the transport boundary');
  assert.ok(runnerSource.includes('lastLogId: submissionCursors.lastLogId'),
    'the POST cursor must remain distinct and unchanged');
  assert.ok(
    runnerSource.indexOf('if (!PRODUCTION_SUBMISSION_RELEASE_LOCK.enabled)')
      < runnerSource.indexOf('transport.submit({'),
    'the hard release lock must remain ahead of any transport submission');

  // Inspect the public direct-submit closure without opening the production
  // release lock or executing an action request. The request cursor must be
  // passed explicitly into the shared validator before the first POST.
  const directTransport = actionTransport.createGameClientActionTransport({
    fetchImpl: async () => { throw new Error('unexpected network request in contract test'); }
  });
  const directSubmitSource = directTransport.submit.toString();
  assert.ok(directSubmitSource.includes('sinceLogId = null'),
    'direct submit must expose the original GET cursor as an explicit argument');
  const directCursorResolverOffset = directSubmitSource.indexOf(
    'resolveSubmissionCursorPair({ payload, sinceLogId, lastLogId })'
  );
  const directActionRequestOffset = directSubmitSource.indexOf('fetchNoRedirect(api.action,');
  assert.ok(directCursorResolverOffset >= 0,
    'direct submit must pass its sinceLogId argument to the shared cursor-pair validator');
  assert.ok(directActionRequestOffset > directCursorResolverOffset,
    'direct submit must validate request-cursor provenance before any action POST');
  const actionDeadlineOffset = directSubmitSource.indexOf(
    "runWithRequestDeadline('action_post'"
  );
  const actionSentOffset = directSubmitSource.indexOf('sent = true;', actionDeadlineOffset);
  const actionFetchOffset = directSubmitSource.indexOf('fetchNoRedirect(api.action,', actionDeadlineOffset);
  assert.ok(actionDeadlineOffset > directCursorResolverOffset,
    'the action POST must be wrapped by the request-deadline boundary');
  assert.ok(actionSentOffset > actionDeadlineOffset && actionFetchOffset > actionSentOffset,
    'the sent marker must be set inside the bounded POST operation immediately before fetch');
  assert.ok(directSubmitSource.includes('requestSent: () => sent'),
    'the deadline error must distinguish an action request that may have been sent');
  assert.ok(directSubmitSource.includes('submissionLedger.markUnknown(matchKey, turn.turnNo, request.sinceLogId)'),
    'a transport timeout after send must preserve the unknown-outcome ledger boundary');
  assert.ok(directSubmitSource.includes("error.code !== 'GAME_CLIENT_ACTION_RESPONSE_UNREADABLE'"),
    'the existing unreadable-response and timeout paths must not double-mark the ledger');
  assert.equal((directSubmitSource.match(/projectActionResponseOutcome\(/g) || []).length, 4,
    'rejected, generic ambiguous, identity-unverified and accepted submit outcomes must all use the bounded projector');
  assert.equal(/response\s*:\s*data|state\s*:\s*data|responseIdentityError\s*:/.test(directSubmitSource), false,
    'the direct submit closure must not return raw parsed response or identity-error fields');
  assert.equal(/error\s*:\s*String\(data\.error\)|matchIdentity\s*:\s*request\.matchIdentity|request\s*:\s*request/.test(directSubmitSource), false,
    'the direct submit closure must not return raw server error text, source identity or the internal request object');


  // The ledger is the final retry guard as well as an adapter consumer.
  // Malformed caller turn/cursor primitives must not be coerced into proof.
  for (const invalidLedgerTurn of [true, false, null, undefined, '', '5', 5.5, -1, [], {}, NaN, Infinity]) {
    const invalidTurnLedger = R459.createSubmissionLedgerR459();
    invalidTurnLedger.markUnknown('7001', 4, '12');
    const validEvidence = {
      matchId: '7001',
      turnNo: 5,
      cursor: responseBatchEvidence.cursor
    };
    assert.throws(
      () => invalidTurnLedger.blockStatus('7001', invalidLedgerTurn, validEvidence),
      error => error?.code === 'R459_RECONCILIATION_INPUT_INVALID',
      `R459 blockStatus rejects malformed turn: ${String(invalidLedgerTurn)}`
    );
    assert.throws(
      () => invalidTurnLedger.reconcileFreshState('7001', invalidLedgerTurn, validEvidence),
      error => error?.code === 'R459_RECONCILIATION_INPUT_INVALID',
      `R459 reconcileFreshState rejects malformed turn: ${String(invalidLedgerTurn)}`
    );
  }

  for (const invalidEvidenceCursor of [true, false, null, undefined, '', '12', 12.5, -1, [], {}, NaN, Infinity]) {
    const invalidCursorLedger = R459.createSubmissionLedgerR459();
    invalidCursorLedger.markUnknown('7001', 4, '12');
    const malformedEvidence = {
      matchId: '7001',
      turnNo: 5,
      cursor: { ...responseBatchEvidence.cursor, sinceLogId: invalidEvidenceCursor }
    };
    assert.equal(
      invalidCursorLedger.blockStatus('7001', 5, malformedEvidence),
      'reconciliation_blocked',
      `R459 evidence requires a numeric cursor: ${String(invalidEvidenceCursor)}`
    );
  }

  // The evidence-side turn is a separate untrusted field at the
  // ledger boundary. It must be an exact JSON-number safe integer and must
  // equal currentTurnNo; no caller/coercion convention may turn an invalid
  // source value into evidence that clears the pending outcome.
  for (const invalidEvidenceTurn of [true, false, null, undefined, '', '5', 5.5, -1, [], {}, NaN, Infinity]) {
    const invalidEvidenceTurnLedger = R459.createSubmissionLedgerR459();
    invalidEvidenceTurnLedger.markUnknown('7001', 4, '12');
    const malformedEvidence = {
      matchId: '7001',
      turnNo: invalidEvidenceTurn,
      cursor: responseBatchEvidence.cursor
    };
    assert.equal(
      invalidEvidenceTurnLedger.blockStatus('7001', 5, malformedEvidence),
      'reconciliation_blocked',
      `R459 evidence turn must be an exact numeric response value: ${String(invalidEvidenceTurn)}`
    );
    assert.equal(
      invalidEvidenceTurnLedger.reconcileFreshState('7001', 5, malformedEvidence).reconciliationBlocked,
      true,
      `R459 direct reconciliation rejects malformed evidence turn: ${String(invalidEvidenceTurn)}`
    );
  }

  const coercedMatchEvidenceLedger = R459.createSubmissionLedgerR459();
  coercedMatchEvidenceLedger.markUnknown('7001', 4, '12');
  assert.equal(coercedMatchEvidenceLedger.blockStatus('7001', 5, {
    matchId: 7001,
    turnNo: 5,
    cursor: responseBatchEvidence.cursor
  }), 'reconciliation_blocked', 'R459 evidence must carry the normalized match ID string');

  for (const invalidRecordedCursor of [true, false, null, undefined, '', ' ', '012', '12x', 12.5, -1, [], {}, NaN, Infinity]) {
    const missingOriginalCursorLedger = R459.createSubmissionLedgerR459();
    missingOriginalCursorLedger.markUnknown('7001', 4, invalidRecordedCursor);
    assert.equal(missingOriginalCursorLedger.blockStatus('7001', 5, {
      matchId: '7001',
      turnNo: 5,
      cursor: { ...responseBatchEvidence.cursor, sinceLogId: 0 }
    }), 'reconciliation_blocked',
    `R459 cannot reconcile when the original request cursor is malformed: ${String(invalidRecordedCursor)}`);
  }

  const canonicalRequestCursorLedger = R459.createSubmissionLedgerR459();
  canonicalRequestCursorLedger.markUnknown('7001', 4, '12');
  assert.equal(canonicalRequestCursorLedger.blockStatus('7001', 5, {
    matchId: '7001',
    turnNo: 5,
    cursor: responseBatchEvidence.cursor
  }), null, 'the canonical numeric request-cursor string is retained as the exact original cursor');

  const cursorOnlyLedger = R459.createSubmissionLedgerR459();
  cursorOnlyLedger.markUnknown('7001', 4, 12);
  assert.equal(cursorOnlyLedger.blockStatus('7001', 5, {
    matchId: '7001', cursor: responseBatchEvidence.cursor
  }), 'reconciliation_blocked', 'cursor-only evidence cannot be separated from its response turn');
  const cursorBoundLedger = R459.createSubmissionLedgerR459();
  cursorBoundLedger.markUnknown('7001', 4, 12);
  assert.equal(cursorBoundLedger.blockStatus('7001', 5, {
    matchId: '7001', turnNo: responseBatchEvidence.turnNo, cursor: responseBatchEvidence.cursor
  }), null, 'the original GET cursor plus its same-response advanced turn can reconcile the previously ambiguous outcome');
  assert.throws(() => actionTransport.requireContiguousResponseLogCursor(
    responseWithNewLogs, { matchId: 7001, sinceLogId: 14 }
  ), error => error && error.code === 'R246_LOG_ORDER_INVALID',
  'the response-end cursor cannot reclassify already-returned rows as a fresh batch');
  const wrongResponseEndCursor = {
    ...responseBatchEvidence.cursor,
    sinceLogId: 14,
    expectedLogCount: 0
  };
  const wrongCursorLedger = R459.createSubmissionLedgerR459();
  wrongCursorLedger.markUnknown('7001', 4, 12);
  assert.equal(wrongCursorLedger.blockStatus('7001', 5, {
    matchId: '7001', turnNo: responseBatchEvidence.turnNo, cursor: wrongResponseEndCursor
  }), 'reconciliation_blocked',
  'even a zero-length response-end cursor cannot masquerade as proof from the original GET cursor');

  assert.equal(request.matchId, '7001');
  assert.equal(request.skillId, 'live-skill-0');
  assert.equal(request.targetKey, 'enemy:1');
  identityError(() => buildRequest(battlePayload({ match_id: 7002 })),
    'GAME_CLIENT_ACTION_MATCH_ID_CONFLICT');
  identityError(() => buildRequest(battlePayload({ season_match: { id: 7002 }, match_id: 7002,
    match: { match_id: 7002, turn_no: 4, ended: false } }), 7001), 'GAME_CLIENT_ACTION_MATCH_ID_MISMATCH');

  // Every actor-eligibility boolean is an exact state fact. String/numeric
  // lookalikes and missing values cannot pass R244 normalization or R245 gating.
  const actorOptions = { pageUserId: 'u-1', myBattleSide: 'ally' };
  const assessActor = payload => actionTransport.currentManualTurn(payload, actorOptions);
  assert.equal(assessActor(battlePayload()).eligible, true);

  for (const invalid of [null, '', 0, 1, 'false', 'true']) {
    const endedState = battlePayload();
    endedState.match.ended = invalid;
    const endedAssessment = assessActor(endedState);
    assert.equal(endedAssessment.eligible, false);
    assert.ok(endedAssessment.reasons.includes('match_end_state_unavailable'));

    const membershipState = battlePayload();
    membershipState.me.in_match = invalid;
    const membershipAssessment = assessActor(membershipState);
    assert.equal(membershipAssessment.eligible, false);
    assert.ok(membershipAssessment.reasons.includes('viewer_match_membership_state_unavailable'));

    const aliveState = battlePayload();
    aliveState.me.alive = invalid;
    const aliveAssessment = assessActor(aliveState);
    assert.equal(aliveAssessment.eligible, false);
    assert.ok(aliveAssessment.reasons.includes('viewer_alive_state_unavailable'));
  }

  for (const [parent, field, expectedReason] of [
    ['match', 'ended', 'match_end_state_unavailable'],
    ['me', 'in_match', 'viewer_match_membership_state_unavailable'],
    ['me', 'alive', 'viewer_alive_state_unavailable']
  ]) {
    const missingState = battlePayload();
    delete missingState[parent][field];
    const assessment = assessActor(missingState);
    assert.equal(assessment.eligible, false);
    assert.ok(assessment.reasons.includes(expectedReason));
  }

  const teamRoster = {
    ally: { players_by_num: {
      '1': { key: 'ally:1', user_id: 'u-1', alive: true, hp: 100 },
      '2': { key: 'ally:2', user_id: 'u-2', alive: true, hp: 100 }
    } },
    enemy: { players_by_num: {
      '1': { key: 'enemy:1', alive: true, hp: 100 }
    } }
  };
  const teamPayload = leader => battlePayload({
    teams: teamRoster,
    viewer: leader === 'absent' ? {} : { is_party_leader: leader }
  });
  const leaderAssessment = assessActor(teamPayload(true));
  assert.equal(leaderAssessment.eligible, true);
  assert.equal(leaderAssessment.isPartyLeader, true);
  const nonLeaderAssessment = assessActor(teamPayload(false));
  assert.equal(nonLeaderAssessment.eligible, true,
    'an owner on their own fresh turn can act in a team match without being party leader');
  assert.equal(nonLeaderAssessment.isPartyLeader, false,
    'party-leader state remains available as a distinct diagnostic');
  assert.equal(nonLeaderAssessment.reasons.includes('not_match_leader'), false);
  for (const ambiguousLeader of [null, 0, 1, '0', '1', 'false', 'true']) {
    const assessment = assessActor(teamPayload(ambiguousLeader));
    assert.equal(assessment.eligible, true,
      'unknown party leadership does not block a personal own-turn action');
    assert.equal(assessment.isPartyLeader, null);
    assert.equal(assessment.reasons.includes('match_leader_status_unavailable'), false);
  }
  const absentLeaderAssessment = assessActor(teamPayload('absent'));
  assert.equal(absentLeaderAssessment.eligible, true,
    'a missing party-leader diagnostic does not block the verified personal turn');
  assert.equal(absentLeaderAssessment.isPartyLeader, null);

  const wrongTeamTurn = teamPayload(false);
  wrongTeamTurn.turn.user_id = 'another-account';
  const wrongTeamTurnAssessment = assessActor(wrongTeamTurn);
  assert.equal(wrongTeamTurnAssessment.eligible, false);
  assert.ok(wrongTeamTurnAssessment.reasons.includes('not_viewer_user_turn_strict_identity'));
  const deadTeamActor = teamPayload(false);
  deadTeamActor.me.alive = false;
  const deadTeamActorAssessment = assessActor(deadTeamActor);
  assert.equal(deadTeamActorAssessment.eligible, false);
  assert.ok(deadTeamActorAssessment.reasons.includes('viewer_not_alive'));

  const normalizeState = payload => gameClientState.normalizeGameClientBattleState(payload, actorOptions);
  const normalizedActor = normalizeState(battlePayload());
  assert.equal(normalizedActor.decision.canSubmitServerRequest, true);
  assert.equal(normalizedActor.decision.isViewerTurn, true);
  assert.equal(normalizedActor.decision.meUserIdMatchesPageUserId, true);
  assert.equal(normalizedActor.me.inMatch, true);
  assert.equal(normalizedActor.me.alive, true);
  assert.equal(normalizedActor.match.ended, false);
  assert.equal(normalizedActor.viewer.isPartyLeader, null);

  // The page turn-owner identity alone is insufficient: R244 must also bind
  // the same response's `me.user_id` to the page-injected USER_ID, matching
  // the downstream R245 currentManualTurn guard.
  const mismatchedMeIdentity = battlePayload();
  mismatchedMeIdentity.me.user_id = 'other-account';
  const mismatchedMeAssessment = assessActor(mismatchedMeIdentity);
  assert.equal(mismatchedMeAssessment.eligible, false);
  assert.ok(mismatchedMeAssessment.reasons.includes('account_identity_mismatch'));
  const normalizedMismatchedMe = normalizeState(mismatchedMeIdentity);
  assert.equal(normalizedMismatchedMe.decision.userIdStrictlyMatches, true,
    'turn.user_id still preserves the page’s strict JS identity comparison');
  assert.equal(normalizedMismatchedMe.decision.meUserIdMatchesPageUserId, false);
  assert.equal(normalizedMismatchedMe.decision.isViewerTurn, false);
  assert.equal(normalizedMismatchedMe.decision.canUseTurn, false);
  assert.equal(normalizedMismatchedMe.decision.canSubmitServerRequest, false);
  assert.equal(normalizedMismatchedMe.decision.requestBlockReason, 'account_identity_mismatch');
  assert.match(normalizedMismatchedMe.decision.requestBlockMessage, /does not match the page account/);
  // R244 must preserve identity types at both edges of the same-response
  // viewer binding. The existing string/string fixture above is the textual
  // positive control; verify the JSON-number pair and mixed-type rejection.
  const normalizedNumericIdentityPayload = battlePayload();
  normalizedNumericIdentityPayload.me.user_id = 4401;
  normalizedNumericIdentityPayload.turn.user_id = 4401;
  normalizedNumericIdentityPayload.teams.ally.players_by_num['1'].user_id = 4401;
  const normalizeNumericIdentityState = payload =>
    gameClientState.normalizeGameClientBattleState(payload, { ...actorOptions, pageUserId: 4401 });
  const normalizedNumericIdentity = normalizeNumericIdentityState(normalizedNumericIdentityPayload);
  assert.equal(normalizedNumericIdentity.decision.meUserIdMatchesPageUserId, true);
  assert.equal(normalizedNumericIdentity.decision.isViewerTurn, true);
  assert.equal(normalizedNumericIdentity.decision.canSubmitServerRequest, true);

  const mixedTypeMeIdentityPayload = structuredClone(normalizedNumericIdentityPayload);
  mixedTypeMeIdentityPayload.me.user_id = '4401';
  const normalizedMixedTypeMeIdentity = normalizeNumericIdentityState(mixedTypeMeIdentityPayload);
  assert.equal(normalizedMixedTypeMeIdentity.decision.userIdStrictlyMatches, true,
    'the numeric turn owner still exactly matches the numeric page identity');
  assert.equal(normalizedMixedTypeMeIdentity.me.userId, '4401',
    'the normalized string ID remains available for non-authoritative metadata');
  assert.equal(normalizedMixedTypeMeIdentity.decision.meUserIdMatchesPageUserId, false,
    'a text-identical string me.user_id must not bind to a numeric page identity');
  assert.equal(normalizedMixedTypeMeIdentity.decision.isViewerTurn, false);
  assert.equal(normalizedMixedTypeMeIdentity.decision.canSubmitServerRequest, false);
  assert.equal(normalizedMixedTypeMeIdentity.decision.requestBlockReason, 'account_identity_mismatch');
  const reversedMixedTypeMeIdentityPayload = battlePayload();
  reversedMixedTypeMeIdentityPayload.me.user_id = 4401;
  reversedMixedTypeMeIdentityPayload.turn.user_id = '4401';
  reversedMixedTypeMeIdentityPayload.teams.ally.players_by_num['1'].user_id = '4401';
  const normalizedReversedMixedTypeMeIdentity =
    gameClientState.normalizeGameClientBattleState(reversedMixedTypeMeIdentityPayload,
      { ...actorOptions, pageUserId: '4401' });
  assert.equal(normalizedReversedMixedTypeMeIdentity.decision.userIdStrictlyMatches, true);
  assert.equal(normalizedReversedMixedTypeMeIdentity.me.userId, '4401',
    'numeric source IDs continue to normalize for display/metadata');
  assert.equal(normalizedReversedMixedTypeMeIdentity.decision.meUserIdMatchesPageUserId, false,
    'the inverse number/string mismatch is rejected by the raw identity binding');
  assert.equal(normalizedReversedMixedTypeMeIdentity.decision.isViewerTurn, false);
  assert.equal(normalizedReversedMixedTypeMeIdentity.decision.canSubmitServerRequest, false);
  assert.equal(normalizedReversedMixedTypeMeIdentity.decision.requestBlockReason, 'account_identity_mismatch');
  for (const [parent, field] of [
    ['match', 'ended'], ['me', 'in_match'], ['me', 'alive']
  ]) {
    for (const invalid of [null, '', 0, 1, 'false', 'true']) {
      const malformed = battlePayload();
      malformed[parent][field] = invalid;
      assert.throws(() => normalizeState(malformed), error =>
        error && error.code === 'GAME_CLIENT_STATE_BOOLEAN_INVALID'
          && error.path === `${parent}.${field}`);
    }
    const missing = battlePayload();
    delete missing[parent][field];
    assert.throws(() => normalizeState(missing));
  }
  const normalizedNonLeader = normalizeState(teamPayload(false));
  assert.equal(normalizedNonLeader.viewer.isPartyLeader, false);
  assert.equal(normalizedNonLeader.decision.partyLeaderEligible, false);
  assert.equal(normalizedNonLeader.decision.canSubmitServerRequest, true,
    'R244 must keep personal own-turn eligibility separate from party-leader diagnostics');
  const ambiguousNormalizedLeader = normalizeState(teamPayload('true'));
  assert.equal(ambiguousNormalizedLeader.viewer.isPartyLeader, null);
  assert.equal(ambiguousNormalizedLeader.decision.partyLeaderEligible, false);
  assert.equal(ambiguousNormalizedLeader.decision.canSubmitServerRequest, true);
  assert.equal(normalizeState(teamPayload('absent')).decision.canSubmitServerRequest, true);
  assert.equal(normalizeState(teamPayload(true)).decision.canSubmitServerRequest, true);

  const nonLeaderBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: teamPayload(false), pageUserId: 'u-1', myBattleSide: 'ally'
  });
  assert.equal(nonLeaderBridge.actorBattleKey, 'ally:1',
    'the native bridge must bind a verified own-turn actor without requiring party leadership');

  // Optional viewer permission indicators preserve malformed values as unknown
  // instead of promoting truthy strings into positive diagnostics.
  const malformedViewer = normalizeState(battlePayload({
    viewer: { can_act: 'false', is_spectator: 'false', can_toggle_auto: 'true' }
  }));
  assert.equal(malformedViewer.viewer.canAct, null);
  assert.equal(malformedViewer.viewer.isSpectator, null);
  assert.equal(malformedViewer.viewer.canToggleAuto, null);

  // A fallback-derived zero is never allowed to authorize a selected skill request.
  for (const field of ['cost', 'resource_cost']) {
    for (const disposition of ['absent', 'null', 'empty', 'false']) {
    const payload = battlePayload();
    if (disposition === 'absent') {
      delete payload.me.skills[0].cost;
      delete payload.me.skills[0].resource_cost;
    } else if (disposition === 'null') {
      payload.me.skills[0].cost = null;
      payload.me.skills[0].resource_cost = null;
    } else if (disposition === 'empty') {
      payload.me.skills[0].cost = '';
      payload.me.skills[0].resource_cost = '';
    } else {
      payload.me.skills[0].cost = false;
      payload.me.skills[0].resource_cost = false;
    }
    assert.throws(() => buildRequest(payload), error => {
      assert.equal(error.code, 'GAME_CLIENT_ACTION_SKILL_COST_UNVERIFIED');
      const evidence = error[field === 'cost' ? 'tokenCost' : 'resourceCost'];
      assert.equal(evidence.fallbackApplied, true);
      assert.equal(evidence.observedValue, null);
      assert.equal(evidence.effectiveValue, 0);
      assert.equal(evidence.effectiveValueSource, 'modeled_client_zero_fallback_not_live_verified');
      assert.equal(evidence.rawType, disposition === 'absent' ? 'absent'
        : disposition === 'null' ? 'null' : disposition === 'empty' ? 'string' : 'boolean');
      return true;
    });
    }
  }
  const explicitZeroRequest = buildRequest(battlePayload(), 7001, 0);
  assert.equal(explicitZeroRequest.skillId, 'live-skill-0');
  assert.equal(explicitZeroRequest.costEvidence.tokenCost.fallbackApplied, false);
  assert.equal(explicitZeroRequest.costEvidence.tokenCost.observedValue, 0);
  assert.equal(explicitZeroRequest.costEvidence.tokenCost.rawType, 'number');
  assert.equal(explicitZeroRequest.costEvidence.resourceCost.fallbackApplied, false);
  assert.equal(explicitZeroRequest.costEvidence.resourceCost.observedValue, 0);
  const stringZero = battlePayload();
  stringZero.me.skills[0].cost = '0';
  const stringZeroRequest = buildRequest(stringZero, 7001, 0);
  assert.equal(stringZeroRequest.skillId, 'live-skill-0');
  assert.equal(stringZeroRequest.costEvidence.tokenCost.fallbackApplied, false);
  assert.equal(stringZeroRequest.costEvidence.tokenCost.rawType, 'string');
  assert.equal(stringZeroRequest.costEvidence.tokenCost.observedValue, 0);
  assert.throws(() => buildRequest(battlePayload(), 7001, 1),
    error => error && error.code === 'GAME_CLIENT_ACTION_SKILL_COST_MISMATCH');
  for (const invalidCost of [true, 'not-a-number']) {
    const payload = battlePayload();
    payload.me.skills[0].cost = invalidCost;
    assert.throws(() => buildRequest(payload), error =>
      error && error.code === 'GAME_CLIENT_SKILL_NUMBER_INVALID');
  }
  for (const pageParsedCost of ['0.5', '0x0']) {
    const payload = battlePayload();
    payload.me.skills[0].cost = pageParsedCost;
    const request = buildRequest(payload, 7001, 0);
    assert.equal(request.costEvidence.tokenCost.effectiveValue, 0);
    assert.equal(request.costEvidence.tokenCost.rawValue, pageParsedCost);
  }
  for (const mismatchCost of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    const payload = battlePayload();
    payload.me.skills[0].cost = mismatchCost;
    assert.throws(() => buildRequest(payload), error =>
      error && error.code === 'GAME_CLIENT_ACTION_SKILL_COST_MISMATCH');
  }
  assert.throws(() => buildRequest(battlePayload(), 7001, null), error =>
    error && error.code === 'GAME_CLIENT_ACTION_SKILL_COST_UNVERIFIED');

  const duplicateSkillId = battlePayload();
  duplicateSkillId.me.skills.push({ id: 'live-skill-0', name: 'Other', target: 'enemy', cost: 0 });
  assert.throws(() => buildRequest(duplicateSkillId), error =>
    error && error.code === 'GAME_CLIENT_ACTION_SKILL_ID_DUPLICATE');

  const targetSideMismatch = battlePayload();
  assert.throws(() => actionTransport.buildGameClientUseSkillRequest({
    payload: targetSideMismatch,
    action: { actorId: 'native-ally', skill: { name: 'Slash', cost: 0 }, targetId: 'native-ally' },
    pageUserId: 'u-1', myBattleSide: 'ally', nativeActorId: 'native-ally', actorBattleKey: 'ally:1',
    nativeIdToBattleKey: { 'native-ally': 'ally:1', 'native-enemy': 'enemy:1' }, matchId: 7001, lastLogId: 12
  }), error => error && error.code === 'GAME_CLIENT_ACTION_TARGET_SIDE_MISMATCH');

  const targetLifeMismatch = battlePayload();
  targetLifeMismatch.teams.enemy.players_by_num['1'].alive = false;
  targetLifeMismatch.teams.enemy.players_by_num['1'].hp = 0;
  assert.throws(() => buildRequest(targetLifeMismatch), error =>
    error && error.code === 'GAME_CLIENT_ACTION_TARGET_LIFE_STATE_MISMATCH');
  const duplicateSkillName = battlePayload();
  duplicateSkillName.me.skills.push({ id: 'live-skill-1', name: 'Slash', target: 'enemy', cost: 0 });
  assert.throws(() => buildRequest(duplicateSkillName), error =>
    error && error.code === 'GAME_CLIENT_ACTION_SKILL_ID_AMBIGUOUS');

  // The match interlock runs before the engine-input callback or policy path.
  let engineInputProviderCalls = 0;
  await assert.rejects(() => actionTransport.runGameClientEngineTurn({
    payload: battlePayload({ season_match: { id: 7001 }, match_id: 7002 }),
    matchId: 7001,
    pageUserId: 'u-1',
    myBattleSide: 'ally',
    engineInputProvider() { engineInputProviderCalls += 1; return {}; },
    legalActionsProvider() { return []; },
    transport: { submit() { throw new Error('must not be reached'); } }
  }), error => error && error.code === 'GAME_CLIENT_ACTION_MATCH_ID_CONFLICT');
  assert.equal(engineInputProviderCalls, 0);

  let changedTurnProviderCalls = 0;
  const changedTurnResult = await actionTransport.runGameClientEngineTurn({
    payload: battlePayload({ last_log_id: 10, new_logs: [] }), matchId: 7001, sinceLogId: 10, expectedTurnNo: 3,
    pageUserId: 'u-1', myBattleSide: 'ally',
    engineInputProvider() { changedTurnProviderCalls += 1; return {}; },
    legalActionsProvider() { return []; },
    transport: { submit() { throw new Error('must not be reached'); } }
  });
  assert.equal(changedTurnResult.status, 'not_ready');
  assert.equal(changedTurnProviderCalls, 0);

  let wrongSideEngineProviderCalls = 0;
  const wrongSideTurnResult = await actionTransport.runGameClientEngineTurn({
    payload: battlePayload({
      last_log_id: 12,
      new_logs: [],
      turn: { user_id: 'u-1', side: 'ally', key: 'enemy:1' }
    }),
    matchId: 7001,
    sinceLogId: 12,
    pageUserId: 'u-1',
    myBattleSide: 'ally',
    engineInputProvider() { wrongSideEngineProviderCalls += 1; return {}; },
    legalActionsProvider() { return []; },
    transport: { submit() { throw new Error('must not be reached for a contradictory turn key'); } }
  });
  assert.equal(wrongSideTurnResult.status, 'not_ready');
  assert.ok(wrongSideTurnResult.reasons.includes('turn_key_side_mismatch'));
  assert.equal(wrongSideEngineProviderCalls, 0,
    'the shared turn gate rejects an opposing-side turn key before custom Engine providers run');

  let gapEngineProviderCalls = 0;
  await assert.rejects(() => actionTransport.runGameClientEngineTurn({
    payload: battlePayload({ last_log_id: 13, new_logs: [{ id: 13 }] }),
    matchId: 7001, sinceLogId: 10,
    pageUserId: 'u-1', myBattleSide: 'ally',
    engineInputProvider() { gapEngineProviderCalls += 1; return {}; },
    legalActionsProvider() { return []; },
    transport: { submit() { throw new Error('must not be reached'); } }
  }), error => error && error.code === 'GAME_CLIENT_ACTION_LOG_CURSOR_GAP');
  assert.equal(gapEngineProviderCalls, 0);

  assert.throws(() => actionTransport.createGameClientAutoPlayer({
    matchId: 7001,
    transport: {
      async readBattleState() { return battlePayload(); },
      async submit() { throw new Error('must not be reached'); }
    }
  }), /reconcileFreshState/,
  'the polling shell must reject transports without a fresh-state reconciliation contract');

  const autoPlayerSource = actionTransport.createGameClientAutoPlayer.toString();

  assert.equal(actionTransport.resolveGameClientAutoPlayerCursor({
    requestedSinceLogId: 10,
    currentLastLogId: 12,
    submissionLastLogId: 14,
    status: 'accepted'
  }), 10,
  'an accepted response may carry a later last_log_id, but reconciliation must poll from the originating GET cursor');
  assert.equal(actionTransport.resolveGameClientAutoPlayerCursor({
    requestedSinceLogId: 10,
    currentLastLogId: 12,
    submissionLastLogId: 14,
    status: 'ambiguous'
  }), 10,
  'an ambiguous response retains the original GET cursor for reconciliation');
  assert.equal(actionTransport.resolveGameClientAutoPlayerCursor({
    requestedSinceLogId: 10,
    currentLastLogId: 12,
    status: 'reconciliation_blocked',
    reconciliation: { expectedSinceLogId: 9 }
  }), 9,
  'ledger-bound cursor evidence takes precedence while reconciliation is blocked');
  assert.equal(actionTransport.resolveGameClientAutoPlayerCursor({
    requestedSinceLogId: 10,
    currentLastLogId: 12,
    submissionLastLogId: 14,
    status: 'shadow_only'
  }), 14,
  'a shadow-only result without a submitted outcome can advance to the observed response cursor');

  assert.ok(autoPlayerSource.includes('resolveGameClientAutoPlayerCursor'),
    'the polling shell must use the cursor policy helper for submitted outcomes and ledger reconciliation');

  const autoPlayerErrors = [];
  const autoPlayer = actionTransport.createGameClientAutoPlayer({
    matchId: 7001, pageUserId: 'u-1', myBattleSide: 'ally', initialSinceLogId: 10,
    engineInputProvider() { throw new Error('must not run on a cursor gap'); },
    legalActionsProvider() { return []; },
    transport: {
      async readBattleState() { return battlePayload({ last_log_id: 13, new_logs: [{ id: 13 }] }); },
      reconcileFreshState() { return { reconciliationBlocked: false }; },
      async submit() { throw new Error('must not be reached'); }
    },
    onError(error) { autoPlayerErrors.push(error); },
    setTimeoutImpl() { return 1; }, clearTimeoutImpl() {}
  });
  assert.equal(autoPlayer.start(), true);
  await new Promise(resolve => setImmediate(resolve));
  autoPlayer.stop();
  assert.equal(autoPlayer.getStatus().lastLogId, 10);
  assert.equal(autoPlayerErrors[0]?.code, 'GAME_CLIENT_ACTION_LOG_CURSOR_GAP');

  const reconciliationBlockedResults = [];
  let reconciliationBlockedEngineCalls = 0;
  const unresolvedSameTurnPoller = actionTransport.createGameClientAutoPlayer({
    matchId: 7001, pageUserId: 'u-1', myBattleSide: 'ally', initialSinceLogId: 12,
    engineInputProvider() { reconciliationBlockedEngineCalls += 1; return {}; },
    legalActionsProvider() { return []; },
    transport: {
      async readBattleState() { return battlePayload({ last_log_id: 12, new_logs: [] }); },
      reconcileFreshState() {
        return {
          reconciliationBlocked: false,
          unknownOutcomeTurnNo: 4,
          acceptedTurnNo: null,
          rejectedTurnNo: null,
          expectedSinceLogId: 12
        };
      },
      async submit() { throw new Error('unresolved same-turn outcome must not be submitted again'); }
    },
    onResult(result) { reconciliationBlockedResults.push(result); },
    setTimeoutImpl() { return 2; }, clearTimeoutImpl() {}
  });
  unresolvedSameTurnPoller.start();
  await new Promise(resolve => setImmediate(resolve));
  unresolvedSameTurnPoller.stop();
  assert.equal(reconciliationBlockedEngineCalls, 0,
    'an unresolved same-turn outcome must stop before Engine input evaluation');
  assert.equal(reconciliationBlockedResults[0]?.status, 'outcome_unknown_requires_fresh_state');
  assert.equal(unresolvedSameTurnPoller.getStatus().blockedTurnNo, 4);

  const advancedTurnBlockedResults = [];
  let advancedTurnEngineCalls = 0;
  const advancedTurnBlockedPoller = actionTransport.createGameClientAutoPlayer({
    matchId: 7001, pageUserId: 'u-1', myBattleSide: 'ally', initialSinceLogId: 10,
    engineInputProvider() { advancedTurnEngineCalls += 1; return {}; },
    legalActionsProvider() { return []; },
    transport: {
      async readBattleState() {
        return battlePayload({
          match: { match_id: 7001, turn_no: 5, ended: false },
          last_log_id: 12,
          new_logs: [{ id: 11 }, { id: 12 }]
        });
      },
      reconcileFreshState() {
        return {
          reconciliationBlocked: true,
          reconciliationBlockReason: 'fresh_contiguous_match_bound_cursor_evidence_required',
          unknownOutcomeTurnNo: 4,
          acceptedTurnNo: null,
          rejectedTurnNo: null,
          expectedSinceLogId: 10
        };
      },
      async submit() { throw new Error('unreconciled prior outcome must not be submitted again'); }
    },
    onResult(result) { advancedTurnBlockedResults.push(result); },
    setTimeoutImpl() { return 3; }, clearTimeoutImpl() {}
  });
  advancedTurnBlockedPoller.start();
  await new Promise(resolve => setImmediate(resolve));
  advancedTurnBlockedPoller.stop();
  assert.equal(advancedTurnEngineCalls, 0,
    'turn advancement without the exact required cursor evidence must stop before Engine evaluation');
  assert.equal(advancedTurnBlockedResults[0]?.status, 'reconciliation_blocked');
  assert.equal(advancedTurnBlockedPoller.getStatus().blockedTurnNo, 5);
  assert.equal(advancedTurnBlockedPoller.getStatus().lastLogId, 10,
    'an unresolved reconciliation must preserve the original request cursor for the next fresh poll');

  const mismatchFetchCalls = [];
  const readTransport = actionTransport.createGameClientActionTransport({
    fetchImpl: async (url, options) => {
      mismatchFetchCalls.push({ url, options });
      return { ok: true, status: 200, json: async () => battlePayload({ season_match: { id: 7001 }, match_id: 7002 }) };
    },
    URLSearchParamsCtor: URLSearchParams
  });
  await assert.rejects(() => readTransport.readBattleState(7001, 12), error =>
    error && error.code === 'GAME_CLIENT_ACTION_MATCH_ID_CONFLICT');
  assert.equal(mismatchFetchCalls.length, 1);
  assert.equal(mismatchFetchCalls[0].options.method, 'GET');

  // State-response diagnostics must not copy untrusted parser text or a
  // server-provided error field into enumerable transport errors / poller
  // status. Both can contain private response-body values.
  {
    const rawBodyMarker = 'PRIVATE_STATE_RESPONSE_BODY_SENTINEL_7f3b';
    const malformedJsonTransport = actionTransport.createGameClientActionTransport({
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError('Unexpected token <, "<html>' + rawBodyMarker + '" is not valid JSON');
        }
      })
    });
    await assert.rejects(() => malformedJsonTransport.readBattleState(7001, 12), error => {
      assert.equal(error?.code, 'GAME_CLIENT_ACTION_STATE_RESPONSE_UNREADABLE');
      assert.equal(error?.message, 'battle-state response was not valid JSON');
      assert.equal(Object.prototype.hasOwnProperty.call(error, 'cause'), false,
        'the raw parser message is not attached as a cause');
      assert.equal(JSON.stringify(error).includes(rawBodyMarker), false,
        'the malformed response body fragment never enters the public error object');
      return true;
    });

    const serverErrorMarker = 'PRIVATE_SERVER_ERROR_BODY_SENTINEL_91ac';
    const notOkTransport = actionTransport.createGameClientActionTransport({
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ ok: false, match: null, error: serverErrorMarker })
      })
    });
    await assert.rejects(() => notOkTransport.readBattleState(7001, 12), error => {
      assert.equal(error?.code, 'GAME_CLIENT_ACTION_STATE_NOT_OK');
      assert.equal(error?.message, 'battle-state response did not contain ok:true and match');
      assert.equal(Object.prototype.hasOwnProperty.call(error, 'error'), false,
        'the arbitrary server error field is not attached to the public error');
      assert.equal(JSON.stringify(error).includes(serverErrorMarker), false,
        'the server response string never enters the public error object');
      return true;
    });
  }

  // Future action responses are untrusted too. Verify every public disposition
  // is a bounded projection and never returns the parsed body or server text.
  {
    const project = actionTransport.projectActionResponseOutcome;
    assert.equal(typeof project, 'function');
    const privateRequestMarker = 'PRIVATE_ACTION_REQUEST_DETAIL_SENTINEL_0c61';
    const request = {
      matchId: '7001',
      sinceLogId: 12,
      matchIdentity: {
        matchId: 7001,
        matchIdString: '7001',
        sources: [{ field: 'match_id', value: privateRequestMarker }]
      },
      actorNativeId: privateRequestMarker,
      targetNativeId: privateRequestMarker,
      costEvidence: { tokenCost: { rawValue: privateRequestMarker } }
    };
    const privateResponseMarker = 'PRIVATE_ACTION_RESPONSE_BODY_SENTINEL_a827';
    const privateErrorMarker = 'PRIVATE_ACTION_SERVER_ERROR_SENTINEL_b194';

    function assertNoRawActionResponse(result) {
      assert.equal(result.responseBodyExposed, false);
      for (const field of ['request', 'matchIdentity', 'response', 'state', 'error', 'responseIdentityError']) {
        assert.equal(Object.prototype.hasOwnProperty.call(result, field), false,
          'public action result must not expose raw response field ' + field);
      }
      const serialized = JSON.stringify(result);
      assert.equal(serialized.includes(privateResponseMarker), false);
      assert.equal(serialized.includes(privateErrorMarker), false);
    }

    const rejected = project({
      classification: 'rejected',
      data: {
        ok: false,
        error: 'CSRF token rejected: ' + privateErrorMarker,
        privateBody: privateResponseMarker,
        nested: { csrf_token: 'PRIVATE_CSRF_VALUE' }
      },
      matchId: '7001', turnNo: 4, httpOk: true, requestId: 'request-r250-rejected', request
    });
    assert.equal(rejected.invalidateCsrfToken, true,
      'string-only CSRF/token signal must preserve the existing cache invalidation decision');
    assert.equal(rejected.result.status, 'rejected');
    assert.equal(rejected.result.errorCode, 'GAME_CLIENT_ACTION_CSRF_REJECTED');
    assert.equal(rejected.result.reason, 'server_rejected_action');
    assertNoRawActionResponse(rejected.result);

    const genericRejection = project({
      classification: 'rejected',
      data: {
        ok: false,
        error: 'Rejected: ' + privateErrorMarker,
        privateBody: privateResponseMarker
      },
      matchId: '7001', turnNo: 4, httpOk: true, requestId: 'request-r250-generic', request
    });
    assert.equal(genericRejection.invalidateCsrfToken, false);
    assert.equal(genericRejection.result.errorCode, 'GAME_CLIENT_ACTION_SERVER_REJECTED');
    assertNoRawActionResponse(genericRejection.result);

    for (const [label, errorValue] of [
      ['null', null],
      ['false', false],
      ['zero', 0],
      ['array', ['csrf token']],
      ['object', { message: 'CSRF token rejected' }]
    ]) {
      const nonString = project({
        classification: 'rejected',
        data: { error: errorValue, privateBody: privateResponseMarker },
        matchId: '7001', turnNo: 4, httpOk: true, requestId: 'request-r250-' + label, request
      });
      assert.equal(nonString.invalidateCsrfToken, false,
        'non-string server error values must not be coerced into CSRF/token signals');
      assert.equal(nonString.result.errorCode, 'GAME_CLIENT_ACTION_SERVER_REJECTED');
      assertNoRawActionResponse(nonString.result);
    }
    let errorGetterCalled = false;
    const accessorErrorData = {};
    Object.defineProperty(accessorErrorData, 'error', {
      enumerable: true,
      get() {
        errorGetterCalled = true;
        throw new Error(privateErrorMarker);
      }
    });
    const accessorRejection = project({
      classification: 'rejected',
      data: accessorErrorData,
      matchId: '7001', turnNo: 4, httpOk: true, requestId: 'request-r250-accessor', request
    });
    assert.equal(errorGetterCalled, false,
      'the public error projection must not execute an accessor on untrusted response data');
    assert.equal(accessorRejection.invalidateCsrfToken, false);
    assertNoRawActionResponse(accessorRejection.result);

    const ambiguous = project({
      classification: 'ambiguous',
      data: {
        error: privateErrorMarker,
        privateBody: privateResponseMarker,
        nested: { user_id: 'PRIVATE_ACCOUNT_VALUE', csrf_token: 'PRIVATE_CSRF_VALUE' }
      },
      matchId: '7001', turnNo: 4, httpOk: false, requestId: 'request-r250-ambiguous', request
    });
    assert.equal(ambiguous.invalidateCsrfToken, false);
    assert.equal(ambiguous.result.status, 'ambiguous');
    assert.equal(ambiguous.result.errorCode, 'GAME_CLIENT_ACTION_OUTCOME_UNKNOWN');
    assert.equal(ambiguous.result.reason, 'fresh_state_reconciliation_required');
    assertNoRawActionResponse(ambiguous.result);

    const identityUnverified = project({
      classification: 'ambiguous',
      identityUnverified: true,
      data: {
        error: privateErrorMarker,
        privateBody: privateResponseMarker,
        match: { match_id: 'PRIVATE_RESPONSE_MATCH_ID' }
      },
      matchId: '7001', turnNo: 4, httpOk: true, requestId: 'request-r250-identity', request
    });
    assert.equal(identityUnverified.result.errorCode,
      'GAME_CLIENT_ACTION_RESPONSE_IDENTITY_UNVERIFIED');
    assert.equal(identityUnverified.result.reason,
      'accepted_response_match_identity_unverified_requires_fresh_state');
    assertNoRawActionResponse(identityUnverified.result);

    const accepted = project({
      classification: 'accepted',
      data: {
        ok: true,
        error: privateErrorMarker,
        privateBody: privateResponseMarker,
        match: { match_id: 7001, private_field: 'PRIVATE_VALUE' }
      },
      responseMatchIdentityVerified: true,
      matchId: '7001', turnNo: 4, httpOk: true, requestId: 'request-r250-accepted', request
    });
    assert.equal(accepted.invalidateCsrfToken, false);
    assert.equal(accepted.result.status, 'accepted');
    assert.equal(accepted.result.responseMatchIdentityStatus, 'verified_against_request');
    assertNoRawActionResponse(accepted.result);

    assert.throws(() => project({
      classification: 'unrecognized',
      matchId: '7001', turnNo: 4, httpOk: false, requestId: 'request-r250-invalid', request
    }), error => error?.code === 'GAME_CLIENT_ACTION_RESPONSE_CLASSIFICATION_INVALID');
  }

  assert.throws(() => readTransport.reconcileFreshState(
    battlePayload({ season_match: { id: 7001 }, match_id: 7002 }),
    { pageUserId: 'u-1', myBattleSide: 'ally', matchId: 7001 }
  ), error => error && error.code === 'GAME_CLIENT_ACTION_MATCH_ID_CONFLICT');

  assert.throws(() => R248.buildLiveDecisionObservationResearch248(
    battlePayload({ season_match: { id: 7001 }, match_id: 7002 }),
    { myBattleSide: 'ally', pageUserId: 'u-1', sinceLogId: 12, expectedMatchId: 7001 }
  ), error => error && error.code === 'R248_MATCH_ID_CONFLICT');

  const gapBatch = R246.extractLiveCombatStatObservationsResearch246(battlePayload(), { sinceLogId: 10 });
  assert.equal(gapBatch.cursor.status, 'response_batch_has_cursor_gaps');
  assert.deepEqual(gapBatch.cursor.missingLogIds, [11, 12]);
  const gapFrame = R248.buildLiveDecisionObservationResearch248(battlePayload(), {
    myBattleSide: 'ally', pageUserId: 'u-1', sinceLogId: 10, expectedMatchId: 7001
  });
  assert.equal(gapFrame.qualification.responseBatchContiguous, false);
  assert.ok(gapFrame.qualification.blockers.includes('current_response_log_batch_has_cursor_gaps'));

  const conflictPayload = battlePayload({ season_match: { id: 7001 }, match_id: 7002 });
  const observationErrors = [];
  const observedTransport = R249.createGameClientObservationTransportResearch249({
    transport: {
      async readBattleState() { return conflictPayload; },
      async submit() { throw new Error('read-only observer test must not submit'); }
    },
    matchId: 7001, pageUserId: 'u-1', myBattleSide: 'ally',
    onObservationError(details) { observationErrors.push(details); }
  });
  const observedPayload = await observedTransport.readBattleState(7001, 12);
  assert.equal(observedPayload, conflictPayload);
  assert.ok(observationErrors.some(row => row.error.code === 'R248_MATCH_ID_CONFLICT'));
  assert.equal(observedTransport.getObservationStatus().lastPoll.responseMatchId, null);
  assert.equal(observedTransport.getObservationStatus().lastPoll.responseMatchIdentityError.code,
    'GAME_CLIENT_MATCH_IDENTITY_CONFLICT');

  // R244 retains raw descriptor presence and explicitly labels fallback use for
  // token/resource costs. Explicit numeric zero is not a fallback.
  function normalizeCostPair(tokenCost, resourceCost, omitToken = false, omitResource = false) {
    const payload = battlePayload();
    const skill = payload.me.skills[0];
    if (omitToken) delete skill.cost;
    else skill.cost = tokenCost;
    if (omitResource) delete skill.resource_cost;
    else skill.resource_cost = resourceCost;
    return gameClientState.normalizeGameClientBattleState(payload, {
      myBattleSide: 'ally',
      pageUserId: 'u-1'
    }).me.skills[0];
  }

  const explicitZero = normalizeCostPair(0, 0);
  assert.equal(explicitZero.tokenCost, 0);
  assert.equal(explicitZero.tokenCostFallbackApplied, false);
  assert.equal(explicitZero.resourceCost, 0);
  assert.equal(explicitZero.resourceCostFallbackApplied, false);
  assert.equal(explicitZero.sourceFieldsPresent.cost, true);
  assert.equal(explicitZero.sourceFieldsPresent.resource_cost, true);
  assert.equal(explicitZero.costEvidence.tokenCost.rawType, 'number');
  assert.equal(explicitZero.costEvidence.resourceCost.rawType, 'number');

  const omitted = normalizeCostPair(undefined, undefined, true, true);
  assert.equal(omitted.tokenCostFallbackApplied, true);
  assert.equal(omitted.resourceCostFallbackApplied, true);
  assert.equal(omitted.sourceFieldsPresent.cost, false);
  assert.equal(omitted.sourceFieldsPresent.resource_cost, false);
  assert.equal(omitted.costEvidence.tokenCost.rawType, 'absent');
  assert.equal(omitted.costEvidence.tokenCost.fallbackApplied, true);
  assert.equal(omitted.costEvidence.resourceCost.rawType, 'absent');
  assert.equal(omitted.costEvidence.resourceCost.fallbackApplied, true);

  for (const raw of [null, '', false]) {
    const normalized = normalizeCostPair(raw, raw);
    assert.equal(normalized.tokenCost, 0);
    assert.equal(normalized.resourceCost, 0);
    assert.equal(normalized.tokenCostFallbackApplied, true);
    assert.equal(normalized.resourceCostFallbackApplied, true);
    assert.equal(normalized.sourceFieldsPresent.cost, true);
    assert.equal(normalized.sourceFieldsPresent.resource_cost, true);
    assert.equal(normalized.descriptorMetadata.rawDescriptor.cost, raw);
    assert.equal(normalized.descriptorMetadata.rawDescriptor.resource_cost, raw);
    const expectedRawType = raw === null ? 'null' : raw === '' ? 'string' : 'boolean';
    assert.equal(normalized.costEvidence.tokenCost.rawType, expectedRawType);
    assert.equal(normalized.costEvidence.resourceCost.rawType, expectedRawType);
    assert.equal(normalized.costEvidence.tokenCost.fallbackApplied, true);
    assert.equal(normalized.costEvidence.resourceCost.fallbackApplied, true);
  }

  // The production POST path remains fail-closed; its guard runs before fetch.
  let postFetchCalls = 0;
  const lockedTransport = actionTransport.createGameClientActionTransport({
    fetchImpl: async () => { postFetchCalls += 1; throw new Error('unexpected network access'); },
    URLSearchParamsCtor: URLSearchParams
  });
  await assert.rejects(() => lockedTransport.submit({
    payload: battlePayload(),
    action: { actorId: 'native-ally', skill: { name: 'Slash', cost: 0 }, targetId: 'native-enemy' },
    pageUserId: 'u-1', myBattleSide: 'ally', nativeActorId: 'native-ally',
    actorBattleKey: 'ally:1',
    nativeIdToBattleKey: { 'native-ally': 'ally:1', 'native-enemy': 'enemy:1' },
    matchId: 7001, lastLogId: 12
  }), error => error && error.code === 'VEYRA_PRODUCTION_SUBMISSION_NOT_QUALIFIED'
    && error.requestSent === false);
  assert.equal(postFetchCalls, 0);

  // Per-match in-flight admission is the local at-most-one-attempt boundary.
  // It must block a duplicate submit while the first call is awaiting CSRF/POST,
  // without blocking a separate match or leaving the match blocked after finish.
  const inFlightLedger = R459.createSubmissionLedgerR459();
  assert.equal(inFlightLedger.blockStatus('7001', 4), null,
    'a fresh match/turn is initially eligible for one local submission attempt');
  inFlightLedger.begin('7001');
  assert.equal(inFlightLedger.blockStatus('7001', 4), 'already_pending',
    'a second submit for the same match is blocked while the first is in flight');
  assert.equal(inFlightLedger.blockStatus('7001', 5), 'already_pending',
    'a turn-number change cannot bypass an in-flight request for the same match');
  assert.equal(inFlightLedger.blockStatus('7002', 4), null,
    'an unrelated match has an independent in-flight admission slot');
  inFlightLedger.begin('7002');
  assert.equal(inFlightLedger.blockStatus('7002', 4), 'already_pending',
    'the second match independently rejects its own concurrent duplicate');
  inFlightLedger.finish('7001');
  assert.equal(inFlightLedger.blockStatus('7001', 4), null,
    'finishing a request releases only its own match admission slot');
  assert.equal(inFlightLedger.blockStatus('7002', 4), 'already_pending',
    'finishing one match does not release another match pending request');
  inFlightLedger.finish('7002');
  assert.equal(inFlightLedger.blockStatus('7002', 4), null,
    'the second match becomes eligible only after its own request finishes');


  // Classification and turn reconciliation remain separate from identity proof.
  assert.equal(R459.classifyActionResponseR459({ httpOk: true, data: { ok: true, match: {} } }), 'accepted');
  assert.equal(R459.classifyActionResponseR459({ httpOk: false, data: { ok: false } }), 'rejected');
  assert.equal(R459.classifyActionResponseR459({ httpOk: false, data: { ok: true } }), 'ambiguous');
  const ledger = R459.createSubmissionLedgerR459();
  ledger.markUnknown('7001', 4, 12);
  assert.equal(ledger.blockStatus('7001', 4), 'outcome_unknown_requires_fresh_state');
  assert.equal(ledger.reconcileFreshState('7001', 4).clearedUnknownOutcome, false);
  const staleReconciliationState = battlePayload({ match: { match_id: 7001, turn_no: 4, ended: false }, last_log_id: 12, new_logs: [] });
  const staleReconciliationEvidence = actionTransport.requireContiguousResponseLogCursor(
    staleReconciliationState, { matchId: 7001, sinceLogId: 12 }
  );
  const completeReconciliationState = battlePayload({ match: { match_id: 7001, turn_no: 5, ended: false }, last_log_id: 12, new_logs: [] });
  const completeReconciliationEvidence = actionTransport.requireContiguousResponseLogCursor(
    completeReconciliationState, { matchId: 7001, sinceLogId: 12 }
  );
  assert.equal(completeReconciliationEvidence.cursor.status, 'contiguous_response_batch_only');
  assert.equal(completeReconciliationEvidence.turnNo, 5,
    'the cursor receipt retains the turn observed in the same battle-state response');
  assert.equal(ledger.reconcileFreshState('7001', 5).clearedUnknownOutcome, false,
    'turn advancement alone cannot clear an ambiguous outcome');
  const staleTurnReconciliation = ledger.reconcileFreshState('7001', 5, staleReconciliationEvidence);
  assert.equal(staleTurnReconciliation.reconciliationBlocked, true,
    'a contiguous cursor receipt from the prior turn cannot be relabeled as fresh advanced-turn evidence');
  assert.equal(staleTurnReconciliation.unknownOutcomeTurnNo, 4,
    'stale-turn evidence must retain the original ambiguous outcome');
  assert.equal(ledger.reconcileFreshState('7001', 5, {
    ...completeReconciliationEvidence, matchId: '7002'
  }).clearedUnknownOutcome, false, 'cross-match cursor evidence cannot clear an ambiguous outcome');
  assert.equal(ledger.reconcileFreshState('7001', 5, {
    ...completeReconciliationEvidence, cursor: { ...completeReconciliationEvidence.cursor, sinceLogId: 11 }
  }).clearedUnknownOutcome, false, 'cursor evidence from a different poll cannot clear an ambiguous outcome');
  assert.equal(ledger.reconcileFreshState('7001', 5, {
    ...completeReconciliationEvidence, cursor: { ...completeReconciliationEvidence.cursor, status: 'response_batch_has_cursor_gaps' }
  }).clearedUnknownOutcome, false, 'gapped cursor evidence cannot clear an ambiguous outcome');
  const unknownClear = ledger.reconcileFreshState('7001', 5, completeReconciliationEvidence);
  assert.equal(unknownClear.clearedUnknownOutcome, true, 'matching contiguous cursor evidence plus a new turn clears ambiguity');
  assert.equal(unknownClear.reconciliationBlocked, false);
  assert.equal(ledger.blockStatus('7001', 5), null);

  // The exported transport can be called without the polling shell. Its
  // duplicate gate must therefore reconcile earlier outcomes itself rather
  // than treating a different turn number as sufficient evidence.
  const directSubmissionLedger = R459.createSubmissionLedgerR459();
  directSubmissionLedger.markUnknown('7001', 4, 12);
  assert.equal(directSubmissionLedger.blockStatus('7001', 5), 'reconciliation_blocked',
    'turn advancement without exact reconciliation evidence must not permit a direct submit');
  assert.equal(directSubmissionLedger.blockStatus('7001', 5, {
    ...completeReconciliationEvidence, matchId: '7002'
  }), 'reconciliation_blocked', 'cross-match state cannot clear a previous outcome');
  assert.equal(directSubmissionLedger.blockStatus('7001', 5, {
    ...completeReconciliationEvidence, cursor: { ...completeReconciliationEvidence.cursor, sinceLogId: 11 }
  }), 'reconciliation_blocked', 'a different response cursor cannot clear a previous outcome');
  assert.equal(directSubmissionLedger.blockStatus('7001', 5, {
    ...completeReconciliationEvidence, cursor: { ...completeReconciliationEvidence.cursor, status: 'response_batch_has_cursor_gaps' }
  }), 'reconciliation_blocked', 'gapped response logs cannot clear a previous outcome');
  assert.equal(directSubmissionLedger.blockStatus('7001', 5, completeReconciliationEvidence), null,
    'the exact same-match contiguous response cursor is required to unlock a later turn');

  const staleTurnLedger = R459.createSubmissionLedgerR459();
  staleTurnLedger.markUnknown('7001', 5, 12);
  assert.equal(staleTurnLedger.blockStatus('7001', 4, completeReconciliationEvidence), 'reconciliation_blocked',
    'an older turn snapshot cannot be mistaken for a turn advance');

  const unknownCursorLedger = R459.createSubmissionLedgerR459();
  unknownCursorLedger.markUnknown('7001', 4);
  assert.equal(unknownCursorLedger.blockStatus('7001', 5, completeReconciliationEvidence), 'reconciliation_blocked',
    'a missing original cursor cannot be replaced by a later arbitrary cursor');

  ledger.markRejected('7001', 5, 13);
  assert.equal(ledger.blockStatus('7001', 5), 'server_rejected_this_turn');
  const rejectedEvidence = actionTransport.requireContiguousResponseLogCursor(
    battlePayload({ match: { match_id: 7001, turn_no: 6, ended: false }, last_log_id: 13, new_logs: [] }), { matchId: 7001, sinceLogId: 13 }
  );
  assert.equal(ledger.reconcileFreshState('7001', 6).reconciliationBlocked, true);
  assert.equal(ledger.reconcileFreshState('7001', 6, rejectedEvidence).rejectedTurnNo, null);
  assert.equal(ledger.blockStatus('7001', 6), null);

  ledger.markAccepted('7001', 6, 14);
  assert.equal(ledger.blockStatus('7001', 6), 'already_accepted_this_turn');
  const acceptedEvidence = actionTransport.requireContiguousResponseLogCursor(
    battlePayload({ match: { match_id: 7001, turn_no: 7, ended: false }, last_log_id: 14, new_logs: [] }), { matchId: 7001, sinceLogId: 14 }
  );
  assert.equal(ledger.reconcileFreshState('7001', 7, acceptedEvidence).acceptedTurnNo, null);
  assert.equal(ledger.blockStatus('7001', 7), null);

  // Direct strict helpers also keep zero distinct from missing/fallback.
  assert.equal(actionTransport.strictObservedNonNegativeInteger(0, 'cost'), 0);
  assert.equal(actionTransport.strictObservedNonNegativeInteger('0', 'cost'), 0);
  assert.throws(() => actionTransport.strictObservedNonNegativeInteger(false, 'cost'),
    error => error && error.code === 'GAME_CLIENT_ACTION_SKILL_COST_UNVERIFIED');

  // The maintained R245 runner owns the current-viewer root and R420
  // descriptor binding. A page adapter may provide roster context, but cannot
  // substitute stale/mismatched root identity or skill metadata.
  let observedProviderContext = null;
  // These are the 21 leaf members observed under d.state.me.skills[] in
  // accepted raw artifact 16198699041. The fixture values are synthetic and
  // used only to assert R244/R420 field preservation, not source semantics.
  const observedRawViewerSkillMembers = [
    'advanced_class_id', 'advanced_effect_json', 'advanced_effect_key',
    'advanced_skill_id', 'cost', 'cost_base', 'cost_multiplier', 'cost_scaled',
    'damage_mult', 'effect_id', 'flat_bonus', 'free_token_chance', 'icon',
    'id', 'name', 'rate', 'requires_full_resource', 'resource_cost',
    'skill_numeric_id', 'target', 'type'
  ].sort();
  const richViewerSkill = {
    id: 'live-skill-0',
    name: 'Slash',
    target: 'enemy',
    cost: 4,
    resource_cost: 0,
    requires_full_resource: 0,
    advanced_skill_id: 8,
    advanced_class_id: 7,
    advanced_effect_json: '{"fixture":"synthetic-only"}',
    advanced_effect_key: 'fixture-effect-key',
    cost_base: 4,
    cost_multiplier: 1,
    cost_scaled: 4,
    damage_mult: 2,
    effect_id: 0,
    flat_bonus: 0,
    free_token_chance: 0,
    icon: 'fixture-icon',
    rate: 0,
    skill_numeric_id: -1,
    type: 'atk'
  };
  assert.deepEqual(Object.keys(richViewerSkill).sort(), observedRawViewerSkillMembers,
    'the fixture accounts for each of the 21 observed viewer-skill members exactly once');
  const positiveContextState = battlePayload({ last_log_id: 12, new_logs: [] });
  positiveContextState.me.skills = [richViewerSkill];
  await assert.rejects(() => actionTransport.runGameClientEngineTurn({
    payload: positiveContextState,
    pageUserId: 'u-1',
    myBattleSide: 'ally',
    matchId: 7001,
    lastLogId: 12,
    sinceLogId: 12,
    expectedTurnNo: 4,
    engineInputProvider: ({ payload, pageUserId, myBattleSide }) => ({
      ...gameClientState.buildGameClientNativeEngineInput({ payload, pageUserId, myBattleSide }),
      context: {
        rootConstruction: { matchId: 'stale-page-value' },
        currentViewerSkillDescriptorBinding: { schema: 'stale-page-value' },
        gameClientNativeIdToBattleKey: { 'page-supplied-id': 'ally:1' }
      }
    }),
    legalActionsProvider(_roster, _actorId, context) {
      observedProviderContext = context;
      const error = new Error('stop after checking the Engine-created R420 binding');
      error.code = 'TEST_R420_CONTEXT_CAPTURED';
      throw error;
    },
    chooseMove() {
      throw new Error('the context contract fixture stops before move selection');
    },
    transport: { submit: async () => { throw new Error('shadow test must never submit'); } }
  }), error => error && error.code === 'TEST_R420_CONTEXT_CAPTURED');
  assert.ok(observedProviderContext);
  assert.ok(observedProviderContext.gameClientNormalizedState,
    'the transport passes the exact pre-callback R244 normalized state into Native consumers');
  assert.equal(Object.isFrozen(observedProviderContext.gameClientNormalizedState), true,
    'the R244 state snapshot is recursively frozen before the page adapter callback');
  assert.equal(observedProviderContext.rootConstruction.matchId, '7001');
  assert.equal(observedProviderContext.rootConstruction.lastLogId, 12);
  assert.equal(observedProviderContext.rootConstruction.turnNo, 4);
  assert.equal(observedProviderContext.rootConstruction.actorBattleKey, 'ally:1');
  assert.equal(observedProviderContext.rootConstruction.viewerUserId, 'u-1');
  assert.equal(observedProviderContext.rootConstruction.viewerSide, 'ally');
  assert.equal(observedProviderContext.rootConstruction.pageUserIdType, 'string');
  const resolvedDescriptor = R420.resolveCurrentViewerSkillDescriptorBinding(
    observedProviderContext,
    observedProviderContext.gameClientActorId,
    'Slash'
  );
  assert.equal(resolvedDescriptor.descriptor.id, 'live-skill-0');
  assert.equal(resolvedDescriptor.descriptor.targetType, 'enemy');
  assert.equal(resolvedDescriptor.descriptor.descriptorMetadata.rawDescriptor.name, 'Slash');
  const boundSkill = resolvedDescriptor.descriptor;
  const boundMetadata = boundSkill.descriptorMetadata;
  assert.deepEqual(boundMetadata.sourceFieldsPresent, observedRawViewerSkillMembers,
    'R420 records the complete set of observed descriptor members without silently dropping keys');
  assert.deepEqual(boundMetadata.rawDescriptor, richViewerSkill,
    'the current-viewer binding retains the exact rich descriptor JSON');
  assert.equal(boundSkill.targetType, 'enemy');
  assert.equal(boundSkill.tokenCost, 4);
  assert.equal(boundSkill.resourceCost, 0);
  assert.equal(boundSkill.requiresFullResource, false);
  assert.equal(boundMetadata.skillNumericId, -1);
  assert.equal(boundMetadata.descriptorType, 'atk');
  assert.equal(boundMetadata.effectId, 0);
  assert.equal(boundMetadata.rate, 0);
  assert.equal(boundMetadata.flatBonus, 0);
  assert.equal(boundMetadata.costBase, 4);
  assert.equal(boundMetadata.costScaled, 4);
  assert.equal(boundMetadata.costMultiplier, 1);
  assert.equal(boundMetadata.freeTokenChance, 0);
  assert.equal(boundMetadata.advancedSkillId, 8);
  assert.equal(boundMetadata.advancedClassId, 7);
  assert.equal(boundMetadata.advancedEffectKey, 'fixture-effect-key');
  assert.equal(boundMetadata.advancedEffectJson, richViewerSkill.advanced_effect_json);
  assert.equal(boundMetadata.damageMultiplier, 2);
  assert.equal(boundMetadata.icon, 'fixture-icon');
  // Metadata-only fields remain observations: this contract test does not use
  // any of them to change resource gates, costs, target rules or action legality.
  assert.equal(observedProviderContext.currentViewerSkillDescriptorBinding.identity.lastLogId, 12);
  assert.notEqual(observedProviderContext.currentViewerSkillDescriptorBinding.schema, 'stale-page-value',
    'page-supplied descriptor bindings are replaced by the exact current-response binding');
  // R420 skill identity matching is own-data-only at both binding boundaries.
  // Own and inherited getters must fail before any getter body is invoked.
  for (const field of ['id', 'name']) {
    for (const kind of ['own', 'inherited']) {
      for (const entryPoint of ['create', 'resolve']) {
        let getterCalls = 0;
        const malformedSkill = { ...richViewerSkill };
        const getter = () => {
          getterCalls += 1;
          throw new Error('private skill identity getter must not run');
        };
        if (kind === 'own') {
          Object.defineProperty(malformedSkill, field, {
            configurable: true, enumerable: true, get: getter
          });
        } else {
          delete malformedSkill[field];
          const prototype = Object.create(Object.prototype);
          Object.defineProperty(prototype, field, {
            configurable: true, enumerable: true, get: getter
          });
          Object.setPrototypeOf(malformedSkill, prototype);
        }

        const expectedPresent = kind === 'own';
        const expectedType = kind === 'own' ? 'accessor' : 'inherited';
        if (entryPoint === 'create') {
          assert.throws(() => R420.createCurrentViewerSkillDescriptorBinding({
            ...observedProviderContext.currentViewerSkillDescriptorBinding.identity,
            skills: [malformedSkill]
          }), error => {
            assert.equal(error.code, 'R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID');
            assert.equal(error.path, `me.skills[0].${field}`);
            assert.equal(error.present, expectedPresent);
            assert.equal(error.valueType, expectedType);
            assert.equal(error.message.includes('private'), false);
            return true;
          }, `R420 create binding rejects ${kind} ${field} before reading it`);
        } else {
          const malformedState = {
            ...observedProviderContext.gameClientState,
            me: {
              ...observedProviderContext.gameClientState.me,
              skills: [malformedSkill]
            }
          };
          const malformedContext = {
            ...observedProviderContext,
            gameClientState: malformedState
          };
          const sealedResolution = R420.resolveCurrentViewerSkillDescriptorBinding(
            malformedContext,
            observedProviderContext.gameClientActorId,
            'Slash'
          );
          assert.equal(sealedResolution.descriptor.id, 'live-skill-0',
            'R420 resolve uses the pre-callback normalized skill row, not the later raw response replacement');
        }
        assert.equal(getterCalls, 0,
          `R420 ${entryPoint} must never invoke the ${kind} ${field} getter`);
      }
    }
  }

  assert.deepEqual(
    { ...observedProviderContext.gameClientNativeIdToBattleKey },
    Object.fromEntries(Object.entries(bridged.nativeIdToBattleKey)),
    'R245 supplies the complete validated native-ID to source-key map to providers'
  );
  assert.equal(Object.isFrozen(observedProviderContext.gameClientNativeIdToBattleKey), true);
  assert.equal(Object.hasOwn(observedProviderContext.gameClientNativeIdToBattleKey, 'page-supplied-id'), false,
    'page adapter context cannot replace the Engine-owned roster bridge');

  // R423 must validate and enumerate by source battle keys while retaining
  // Engine-local IDs for native candidates. A valid complete bridge is accepted;
  // a missing/incorrect mapping fails closed before returning any target set.
  const targetProvider = R423.createCurrentViewerR244TargetProviderR423({
    normalizeGameClientBattleState: gameClientState.normalizeGameClientBattleState,
    readNormalizedSourceFieldState: gameClientState.readNormalizedR244SourceFieldState,
    resolveCurrentViewerSkillDescriptorBinding(context, actorId, skillName) {
      assert.equal(actorId, observedProviderContext.gameClientActorId);
      assert.equal(skillName, 'Slash');
      return {
        descriptor: R420.resolveCurrentViewerSkillDescriptorBinding(context, actorId, skillName).descriptor
      };
    }
  });
  const targetContext = {
    ...observedProviderContext,
    runtimeProviderCallbackBinding: { callbackKind: 'targetProvider' }
  };
  const mappedTargetResult = targetProvider({
    roster: bridged.roster,
    actor: bridgedActor,
    skill: { name: 'Slash', kind: 'atk' },
    context: targetContext
  });
  assert.equal(mappedTargetResult.complete, true);
  assert.deepEqual(mappedTargetResult.targets, [{ targetId: 'game-client:enemy:1' }],
    'target candidates retain native IDs after validation through source battle keys');

  const contextWithoutNativeBridge = { ...targetContext };
  delete contextWithoutNativeBridge.gameClientNativeIdToBattleKey;
  assert.throws(() => targetProvider({
    roster: bridged.roster,
    actor: bridgedActor,
    skill: { name: 'Slash', kind: 'atk' },
    context: contextWithoutNativeBridge
  }), error => error && error.code === 'R423_NATIVE_ID_BRIDGE_MISSING',
  'an entirely absent Engine-owned native-ID bridge fails closed before target enumeration');

  let mismappedTargetError;
  assert.throws(() => targetProvider({
    roster: bridged.roster,
    actor: bridgedActor,
    skill: { name: 'Slash', kind: 'atk' },
    context: {
      ...targetContext,
      gameClientNativeIdToBattleKey: {
        ...targetContext.gameClientNativeIdToBattleKey,
        'game-client:enemy:1': 'ally:1'
      }
    }
  }), error => {
    mismappedTargetError = error;
    return error && error.code === 'R423_TARGET_NATIVE_ROSTER_MISMATCH';
  }, 'a wrong native-to-source mapping cannot be used to enumerate targets');
  assert.equal(mismappedTargetError.message,
    'R423 native/source roster identity mapping is inconsistent');
  assert.equal(Object.hasOwn(mismappedTargetError, 'unitId'), false,
    'the integrity diagnostic must not attach the raw Engine-local target ID');
  for (const rawIdentifier of ['game-client:enemy:1', 'enemy:1', 'ally:1']) {
    assert.equal(mismappedTargetError.message.includes(rawIdentifier), false,
      'the integrity error message must not disclose roster identifiers: ' + rawIdentifier);
  }
  assert.deepEqual(Object.keys(mismappedTargetError), ['code'],
    'the integrity error exposes only its fixed symbolic code as enumerable data');

  const duplicateRosterKeyTargetProvider = R423.createCurrentViewerR244TargetProviderR423({
    normalizeGameClientBattleState(payload, options) {
      const normalized = structuredClone(gameClientState.normalizeGameClientBattleState(payload, options));
      normalized.teams.enemy[0].key = normalized.teams.ally[0].key;
      return normalized;
    },
    readNormalizedSourceFieldState: gameClientState.readNormalizedR244SourceFieldState,
    resolveCurrentViewerSkillDescriptorBinding: R420.resolveCurrentViewerSkillDescriptorBinding
  });
  const duplicateRosterKeyContext = { ...targetContext };
  delete duplicateRosterKeyContext.gameClientNormalizedState;
  let duplicateRosterKeyError;
  assert.throws(() => duplicateRosterKeyTargetProvider({
    roster: bridged.roster,
    actor: bridgedActor,
    skill: { name: 'Slash', kind: 'atk' },
    context: duplicateRosterKeyContext
  }), error => {
    duplicateRosterKeyError = error;
    return error && error.code === 'R423_TARGET_CLIENT_ROSTER_DUPLICATE';
  }, 'duplicate same-response roster keys fail closed');
  assert.equal(duplicateRosterKeyError.message, 'R423 source roster contains duplicate keys');
  assert.deepEqual(Object.keys(duplicateRosterKeyError), ['code'],
    'duplicate-key diagnostics expose only their fixed symbolic code');


  // Unknown source HP is neither a numeric zero nor an ordinary exclusion.
  // R423 must keep the native/source roster mapping intact while quarantining
  // only candidate domains whose full same-response life state is unresolved.
  function makeTargetDomainFixture({
    enemyHpState = 'number_positive', enemyHp = 100, enemyAlive = true, enemyAliveSourceState = null,
    allyExtraHpState = null, allyExtraHp = 100, allyExtraAlive = true, allyExtraAliveSourceState = null,
    allyExtraReviveAmountState = 'absent', allyExtraReviveTurnsState = 'absent',
    actorHpState = 'number_positive', actorHp = 100, actorAliveSourceState = 'boolean_true',
    skillKind = 'atk', skillName: requestedSkillName = null, targetTypeOverride
  } = {}) {
    const normalizedSourceStates = new WeakMap();
    const sourceUnit = (id, side, key, hpState, hp, alive = true, aliveSourceState = null) => {
      const effectiveAliveSourceState = aliveSourceState || (alive ? 'boolean_true' : 'boolean_false');
      const unit = {
        id, side, alive,
        sourceFieldStates: {
          hp: hpState,
          alive: effectiveAliveSourceState
        }
      };
      if (hpState !== 'absent') {
        unit.hp = hpState === 'null' ? null : hpState === 'undefined' ? undefined : hp;
      }
      const liveHp = ['absent', 'null', 'undefined'].includes(hpState) ? null : hp;
      // This fixture's normalizer stub returns response-derived rows directly.
      // Model R244's private provenance sidecar by exact row identity; the
      // Engine roster's copied sourceFieldStates map is never authoritative.
      const trustedStates = Object.freeze(Object.assign(Object.create(null), {
        hp: hpState,
        alive: effectiveAliveSourceState,
        hp_max: 'number_positive',
        shield: 'number_zero',
        reviveShieldAmount: id === 'native-ally-two' ? allyExtraReviveAmountState : 'absent',
        reviveShieldTurns: id === 'native-ally-two' ? allyExtraReviveTurnsState : 'absent'
      }));
      const live = { key, side, alive, hp: liveHp };
      normalizedSourceStates.set(live, trustedStates);
      return { native: unit, live };
    };
    const targetType = targetTypeOverride !== undefined ? targetTypeOverride
      : skillKind === 'heal' ? 'self' : skillKind === 'revive' ? 'ally_dead' : 'enemy';
    const defaultSkill = skillKind === 'heal' ? { name: 'Heal', kind: 'heal' }
      : skillKind === 'revive' ? { name: 'Revive', kind: 'revive' }
        : { name: 'Slash', kind: skillKind };
    const skill = requestedSkillName ? { ...defaultSkill, name: requestedSkillName } : defaultSkill;
    const rows = [
      sourceUnit('native-ally', 'ally', 'ally:1', actorHpState, actorHp, true, actorAliveSourceState)
    ];
    if (allyExtraHpState) {
      rows.push(sourceUnit(
        'native-ally-two', 'ally', 'ally:2', allyExtraHpState, allyExtraHp,
        allyExtraAlive, allyExtraAliveSourceState
      ));
    }
    rows.push(sourceUnit(
      'native-enemy', 'enemy', 'enemy:1', enemyHpState, enemyHp,
      enemyAlive, enemyAliveSourceState
    ));
    const roster = rows.map(row => row.native);
    const teams = {
      ally: rows.filter(row => row.live.side === 'ally').map(row => row.live),
      enemy: rows.filter(row => row.live.side === 'enemy').map(row => row.live)
    };
    const nativeIdToBattleKey = Object.fromEntries(rows.map(row => [row.native.id, row.live.key]));
    const context = {
      gameClientState: { fixture: 'same-response-roster' },
      gameClientBattleSide: 'ally',
      gameClientPageUserId: 'u-1',
      gameClientActorId: 'native-ally',
      gameClientActorBattleKey: 'ally:1',
      gameClientNativeIdToBattleKey: nativeIdToBattleKey,
      runtimeProviderCallbackBinding: { callbackKind: 'targetProvider' }
    };
    const provider = R423.createCurrentViewerR244TargetProviderR423({
      normalizeGameClientBattleState() {
        return {
          decision: { canSubmitServerRequest: true },
          me: {
            alive: true,
            skills: [{ id: 'live-skill-0', name: skill.name, targetType }]
          },
          turn: { key: 'ally:1' },
          teams
        };
      },
      readNormalizedSourceFieldState(unit, field) {
        const states = normalizedSourceStates.get(unit);
        return states && Object.prototype.hasOwnProperty.call(states, field)
          ? states[field] : 'uninspectable';
      },
      resolveCurrentViewerSkillDescriptorBinding() {
        return { descriptor: { id: 'live-skill-0', targetType } };
      }
    });
    const result = provider({
      roster,
      actor: roster[0],
      skill,
      context
    });
    return { result, roster };
  }

  // Unsupported current-viewer families must remain explicit unresolved
  // evidence, not complete-but-empty candidate sets. These descriptors are
  // synthetic fixtures with a missing target type; they do not claim that the
  // live page exposes a particular Support or Aegis target mapping.
  const unsupportedSupport = makeTargetDomainFixture({
    skillKind: 'support',
    skillName: 'Sanctified Breach',
    targetTypeOverride: null
  });
  assert.notEqual(unsupportedSupport.result.complete, true,
    'Support must not become a complete current-viewer target domain without a same-response party target descriptor');
  assert.equal(unsupportedSupport.result.status, 'unresolved');
  assert.deepEqual(unsupportedSupport.result.unresolvedInputs, [
    'me.skills.target=null', 'nativeSkillKindToRuntimeTargetMapping'
  ]);
  assert.equal(Object.hasOwn(unsupportedSupport.result, 'targets'), false,
    'a Support descriptor without the exact party target type must not be represented as a complete target list');

  const unsupportedAegis = makeTargetDomainFixture({
    skillKind: 'atk',
    skillName: 'Aegis Intervention',
    targetTypeOverride: null
  });
  assert.notEqual(unsupportedAegis.result.complete, true,
    'Aegis must not become a complete current-viewer target domain without a recipient ledger');
  assert.equal(unsupportedAegis.result.status, 'unresolved');
  assert.deepEqual(unsupportedAegis.result.unresolvedInputs, ['aegisRecipientSet', 'targetTransport']);
  assert.equal(Object.hasOwn(unsupportedAegis.result, 'targets'), false,
    'Aegis must not be represented as an empty complete target list without recipient linkage');

  for (const unknownState of ['null', 'absent', 'undefined']) {
    const unknownTarget = makeTargetDomainFixture({ enemyHpState: unknownState });
    assert.equal(unknownTarget.result.status, 'unresolved',
      unknownState + ' target HP must not be converted into a complete empty target set');
    assert.deepEqual(unknownTarget.result.unresolvedInputs, ['targetSideLifeState']);
  }
  for (const [wireState, normalizedHp, alive] of [
    ['nonempty_string', 100, true],
    ['boolean_true', 1, true],
    ['empty_string', 0, false],
    ['empty_array', 0, false],
    ['nonempty_array', 100, true],
    ['number_negative', -1, false],
    ['present', 100, true]
  ]) {
    const coercedTargetHp = makeTargetDomainFixture({
      enemyHpState: wireState,
      enemyHp: normalizedHp,
      enemyAlive: alive
    });
    assert.equal(coercedTargetHp.result.status, 'unresolved',
      wireState + ' HP may be retained as a normalized display value but cannot complete a target set');
    assert.deepEqual(coercedTargetHp.result.unresolvedInputs, ['targetSideLifeState']);
  }
  for (const [aliveSourceState, label] of [
    ['nonempty_string', 'truthy string alive flag'],
    ['number_other', 'numeric alive flag other than zero or one'],
    ['absent', 'absent alive flag'],
    ['null', 'null alive flag']
  ]) {
    const malformedAliveTarget = makeTargetDomainFixture({
      enemyHpState: 'number_positive',
      enemyHp: 100,
      enemyAlive: true,
      enemyAliveSourceState: aliveSourceState
    });
    assert.equal(malformedAliveTarget.result.status, 'unresolved',
      label + ' cannot establish a complete target-side domain');
    assert.deepEqual(malformedAliveTarget.result.unresolvedInputs, ['targetSideLifeState']);
  }
  const numericOneAliveTarget = makeTargetDomainFixture({
    enemyAlive: true, enemyAliveSourceState: 'number_one'
  });
  assert.equal(numericOneAliveTarget.result.complete, true,
    'an exact JSON-number one alive flag remains a supported positive representation');
  const reviveWithObservedZeroPriorState = makeTargetDomainFixture({
    allyExtraHpState: 'number_zero',
    allyExtraHp: 0,
    allyExtraAlive: false,
    allyExtraAliveSourceState: 'boolean_false',
    allyExtraReviveAmountState: 'number_zero',
    allyExtraReviveTurnsState: 'number_zero',
    skillKind: 'revive'
  });
  assert.equal(reviveWithObservedZeroPriorState.result.complete, true,
    'a defeated ally with explicit same-response zero Revive shield amount and clock completes the Revive target set');
  assert.deepEqual(reviveWithObservedZeroPriorState.result.targets, [{ targetId: 'native-ally-two' }]);

  const numericZeroAliveRevive = makeTargetDomainFixture({
    allyExtraHpState: 'number_zero',
    allyExtraHp: 0,
    allyExtraAlive: false,
    allyExtraAliveSourceState: 'number_zero',
    allyExtraReviveAmountState: 'number_zero',
    allyExtraReviveTurnsState: 'number_zero',
    skillKind: 'revive'
  });
  assert.equal(numericZeroAliveRevive.result.complete, true,
    'an exact JSON-number zero alive flag is supported when prior Revive amount and clock are observed');
  assert.deepEqual(numericZeroAliveRevive.result.targets, [{ targetId: 'native-ally-two' }]);
  const attackWithUnobservedReviveClock = makeTargetDomainFixture({
    enemyHpState: 'number_positive', enemyHp: 100, skillKind: 'atk'
  });
  assert.equal(attackWithUnobservedReviveClock.result.complete, true,
    'the Revive-only clock gap does not block an independently complete attack target domain');
  assert.deepEqual(attackWithUnobservedReviveClock.result.targets, [{ targetId: 'native-enemy' }]);

  const selfHealWithBooleanActorHp = makeTargetDomainFixture({
    actorHpState: 'boolean_true', actorHp: 1, skillKind: 'heal'
  });
  assert.equal(selfHealWithBooleanActorHp.result.status, 'unresolved',
    'a coercible non-number HP value on the self-heal actor cannot establish its target state');
  assert.deepEqual(selfHealWithBooleanActorHp.result.unresolvedInputs, ['targetSideLifeState']);
  for (const unknownState of ['absent', 'undefined']) {
    const irrelevantUnknownAlly = makeTargetDomainFixture({ allyExtraHpState: unknownState });
    assert.equal(irrelevantUnknownAlly.result.complete, true,
      'unknown HP outside an attack target-side partition does not block the attack candidate set');
    assert.deepEqual(irrelevantUnknownAlly.result.targets, [{ targetId: 'native-enemy' }]);
  }
  const selfHealWithLivingAlly = makeTargetDomainFixture({
    allyExtraHpState: 'number_positive', skillKind: 'heal'
  });
  assert.equal(selfHealWithLivingAlly.result.complete, true);
  assert.deepEqual(selfHealWithLivingAlly.result.targets, [{ targetId: 'native-ally' }]);
  assert.equal(
    selfHealWithLivingAlly.result.coverage.excludedUnits.find(unit => unit.unitId === 'native-ally-two')?.reason,
    'not_self_target',
    'living same-side allies excluded by self-heal must not be mislabeled as not living'
  );
  const reviveWithNumericZeroHp = makeTargetDomainFixture({
    allyExtraHpState: 'number_zero', allyExtraHp: 0, allyExtraAlive: false, skillKind: 'revive'
  });
  assert.equal(reviveWithNumericZeroHp.result.status, 'unresolved',
    'a JSON-number zero HP observation cannot establish the prior Revive clock');
  assert.equal(reviveWithNumericZeroHp.result.reasonCode, 'target_set_input_unknown');
  assert.deepEqual(reviveWithNumericZeroHp.result.unresolvedInputs, [
    'sameSideRoster.reviveShieldAmount', 'sameSideRoster.reviveShieldTurns'
  ]);
  const reviveWithBooleanZeroHp = makeTargetDomainFixture({
    allyExtraHpState: 'boolean_false', allyExtraHp: 0, allyExtraAlive: false, skillKind: 'revive'
  });
  assert.equal(reviveWithBooleanZeroHp.result.status, 'unresolved',
    'a false boolean coerced to zero cannot establish a defeated Revive target');
  assert.deepEqual(reviveWithBooleanZeroHp.result.unresolvedInputs, ['targetSideLifeState']);
  const selfHealWithUnknownUnrelatedAlly = makeTargetDomainFixture({
    allyExtraHpState: 'undefined', skillKind: 'heal'
  });
  assert.equal(selfHealWithUnknownUnrelatedAlly.result.complete, true,
    'unknown HP on an unrelated ally does not block a self-heal whose only target is the actor');
  assert.deepEqual(selfHealWithUnknownUnrelatedAlly.result.targets, [{ targetId: 'native-ally' }]);
  assert.equal(
    selfHealWithUnknownUnrelatedAlly.result.coverage.excludedUnits
      .find(unit => unit.unitId === 'native-ally-two')?.reason,
    'not_self_target'
  );

  // Native Revive state uncertainty is a per-skill disposition, not a thrown
  // provider error that discards independently validated attack siblings.
  const syntheticCatalog = structuredClone(skillBook());
  syntheticCatalog.kits.Synthetic = ['Revive', 'Slash'];
  const availabilityGates = [
    'cooldown', 'charges', 'ultimateReadiness', 'resourceReadiness',
    'statusRestrictions', 'modeRestrictions', 'skillSpecificRestrictions'
  ];
  const makeNativeProvider = () => NativeActionCatalog.createNativeLegalActionProvider({
    catalog: syntheticCatalog,
    availabilityProvider({ skill }) {
      return {
        status: 'available',
        evidence: 'synthetic R250 sibling-preservation availability fixture',
        gates: Object.fromEntries(availabilityGates.map(name => [name, {
          status: 'not_applicable',
          evidence: 'synthetic fixture does not assert this independent eligibility gate'
        }]))
      };
    },
    targetProvider({ roster, skill }) {
      const isRevive = skill.name === 'Revive';
      if (!isRevive) {
        assert.equal(skill.name, 'Slash', 'only independently valid Slash siblings may reach this path in incomplete Revive fixtures');
      }
      const eligibleUnitIds = isRevive ? ['ally-2'] : ['enemy-1'];
      const evidence = isRevive
        ? 'synthetic complete defeated same-side partition for the exact-number Revive positive control'
        : 'synthetic complete opponent partition for the Slash sibling regression';
      return {
        complete: true,
        evidence,
        targets: [{ targetId: eligibleUnitIds[0] }],
        coverage: {
          evaluatedUnitIds: roster.map(unit => String(unit.id)),
          eligibleUnitIds,
          excludedUnits: roster.filter(unit => !eligibleUnitIds.includes(String(unit.id))).map(unit => ({
            unitId: String(unit.id),
            reason: isRevive
              ? 'not the explicit defeated same-side Revive candidate'
              : 'not the explicit living opponent candidate',
            evidence
          }))
        }
      };
    },
    actionEnvelopeProvider({ actor, skill }) {
      return {
        turnBonus: 1,
        resourceTransition: null,
        tokenTransition: {
          cost: skill.cost,
          gain: 0,
          max: actor.tokensMax,
          costPhase: 'before_action',
          gainPhase: 'after_action',
          gainOnlyIfActorAlive: true
        },
        ...(skill.name === 'Revive' ? { expiryClock: 'recipient_owner_turn' } : {}),
        procConfig: [],
        ...(skill.kind === 'atk' ? { procCatalogComplete: true } : {}),
        evidence: {
          turnBonus: 'synthetic owner-turn cadence fixture',
          resourceTransition: 'synthetic no advanced-resource transition fixture',
          tokenTransition: 'canonical skill-book cost with synthetic actor ledger fixture',
          ...(skill.name === 'Revive'
            ? { expiryClock: 'synthetic R517 recipient-owner-turn expiry contract' } : {})
        }
      };
    }
  });
  function reviveRoster(overrides = {}) {
    return [
      {
        id: 'ally-1', side: 'ally', class: 'Synthetic', alive: true, hp: 100,
        maxHP: 100, shield: 0, tokens: 100, tokensMax: 100, stunTurns: 0
      },
      {
        id: 'ally-2', side: 'ally', class: 'Paladin', alive: false, hp: 0,
        maxHP: 100, shield: 0, tokens: 100, tokensMax: 100, stunTurns: 0,
        ...overrides
      },
      {
        id: 'enemy-1', side: 'enemy', class: 'Warrior', alive: true, hp: 100,
        maxHP: 100, shield: 0, tokens: 100, tokensMax: 100, stunTurns: 0
      }
    ];
  }
  for (const [label, overrides, expectedInputs] of [
    ['unknown HP', { hp: null }, ['sameSideRoster.alive', 'sameSideRoster.hp']],
    ['missing maximum HP', { maxHP: undefined }, ['sameSideRoster.maxHP']],
    ['missing shield', { shield: undefined }, ['sameSideRoster.shield']],
    ['numeric-string maximum HP', {
      sourceFieldStates: { hp: 'number_zero', hp_max: 'nonempty_string', shield: 'number_zero' }
    }, ['sameSideRoster.maxHP']],
    ['Boolean maximum HP', {
      sourceFieldStates: { hp: 'number_zero', hp_max: 'boolean_true', shield: 'number_zero' }
    }, ['sameSideRoster.maxHP']],
    ['numeric-string shield', {
      sourceFieldStates: { hp: 'number_zero', hp_max: 'number_positive', shield: 'nonempty_string' }
    }, ['sameSideRoster.shield']],
    ['empty-array shield', {
      sourceFieldStates: { hp: 'number_zero', hp_max: 'number_positive', shield: 'empty_array' }
    }, ['sameSideRoster.shield']]
  ]) {
    const roster = reviveRoster(overrides);
    if (Object.hasOwn(overrides, 'maxHP') && overrides.maxHP === undefined) delete roster[1].maxHP;
    if (Object.hasOwn(overrides, 'shield') && overrides.shield === undefined) delete roster[1].shield;
    const legal = makeNativeProvider()(roster, 'ally-1');
    assert.deepEqual(legal.map(action => action.skill.name), ['Slash'],
      label + ' must retain the independently validated Slash sibling');
    const revive = legal._nativeDecisionMetadata.skillDispositionReport.find(row => row.skillName === 'Revive');
    assert.equal(revive.status, 'unresolved', label + ' must be explicitly quarantined');
    assert.equal(revive.reasonCode, label === 'unknown HP'
      ? 'revive_target_life_state_unknown' : 'revive_target_state_unknown');
    assert.deepEqual(revive.unresolvedInputs, expectedInputs);
  }
  const exactNumericRevive = makeNativeProvider()(
    reviveRoster({
      sourceFieldStates: { hp: 'number_zero', hp_max: 'number_positive', shield: 'number_zero' }
    }), 'ally-1'
  );
  assert.ok(exactNumericRevive.some(action => action.skill.name === 'Revive'),
    'explicit JSON-number HP maximum and shield source states retain the supported Revive candidate path');
  const simulatorNumericRevive = makeNativeProvider()(reviveRoster(), 'ally-1');
  assert.ok(simulatorNumericRevive.some(action => action.skill.name === 'Revive'),
    'offline/simulator rows without browser sourceFieldStates retain the numeric Revive contract');
  const offlineTokenTrackedRevive = makeNativeProvider()(
    reviveRoster({ sourceFieldStates: { tokens: 'number_positive', tokens_max: 'number_positive' } }),
    'ally-1'
  );
  assert.ok(offlineTokenTrackedRevive.some(action => action.skill.name === 'Revive'),
    'offline token-only sourceFieldStates must not be mistaken for R244 browser roster provenance');


  // R385 is the resource-readiness evidence adapter composed into the
  // canonical R553 current-viewer seven-gate provider. Exercise its real
  // same-response descriptor contract directly here so absent fields,
  // malformed explicit values and valid paired observations cannot drift
  // behind the broader R245 lifecycle smoke.
  const r385DecisionBinding = {
    decisionKey: 'r385-resource-readiness-contract',
    decisionStateSha256: 'a'.repeat(64),
    invocation: 1,
    providerId: 'r385-test-provider',
    providerConfigSha256: 'b'.repeat(64)
  };
  function assessR385Resource(
    descriptorFields = {},
    actorFields = {},
    skillName = 'Slash',
    {
      actorClass = skillName === 'Judgment Bash' ? 'Paladin' : 'Warrior',
      allyCount = 1,
      enemyCount = 1,
      descriptorSetup = null,
      isolateR385DescriptorBoundary = false
    } = {}
  ) {
    const payload = battlePayload();
    payload.me.skills = [{
      id: 'r385-skill-0',
      name: skillName,
      target: 'enemy',
      // Keep the R385 baseline descriptor aligned with the canonical skill-book cost;
      // individual tests may override it to exercise contradictory or malformed wire values.
      cost: skillBook().skills[skillName]?.cost ?? 0,
      ...descriptorFields
    }];
    payload.teams.ally.players_by_num['1'].advanced_class_name = actorClass;
    for (const [side, count] of [['ally', allyCount], ['enemy', enemyCount]]) {
      const players = payload.teams[side].players_by_num;
      for (let slot = 2; slot <= count; slot += 1) {
        players[String(slot)] = {
          key: side + ':' + slot,
          alive: true,
          hp: 100,
          hp_max: 100,
          role: 'Warrior'
        };
      }
    }

    // R244's native bridge derives Engine actor resource fields from the
    // matching same-response teams.*.players_by_num row. Keep the viewer
    // summary and roster row aligned, then consume only the bridge output.
    const rawActor = payload.teams.ally.players_by_num['1'];
    payload.me.advanced_resource_name = 'Rage';
    rawActor.advanced_resource_name = 'Rage';
    const resource = Object.prototype.hasOwnProperty.call(actorFields, 'resource')
      ? actorFields.resource : 0;
    payload.me.advanced_resource = resource;
    rawActor.advanced_resource = resource;

    const omitResourceMaximum = actorFields.omitResourceMaximum === true;
    const resourceMax = Object.prototype.hasOwnProperty.call(actorFields, 'resourceMax')
      ? actorFields.resourceMax : 100;
    if (omitResourceMaximum) {
      delete payload.me.advanced_resource_max;
      delete rawActor.advanced_resource_max;
    } else {
      payload.me.advanced_resource_max = resourceMax;
      rawActor.advanced_resource_max = resourceMax;
    }

    const bridged = gameClientState.buildGameClientNativeEngineInput({
      payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally'
    });
    const normalizedSnapshotForR385 = isolateR385DescriptorBoundary
      ? gameClientState.normalizeGameClientBattleState(payload, {
        myBattleSide: 'ally',
        pageUserId: 'u-1',
        isSoloBattle: allyCount === 1 && enemyCount === 1
      })
      : null;
    // Mutate only after R244 has accepted and projected the original own data
    // descriptor. This isolates the R385 consumer boundary from R244's
    // separate accessor rejection and proves R385 rechecks the raw response.
    if (typeof descriptorSetup === 'function') descriptorSetup(payload.me.skills[0]);
    // Snapshot R422 metadata only after R244 has applied its established
    // source-normalization order, preserving the existing malformed-field
    // diagnostics while proving these values remain observable.
    const descriptorMetadata = isolateR385DescriptorBoundary
      ? null : R420.normalizeDescriptorMetadata(payload.me.skills[0]);
    const actor = bridged.roster.find(unit => unit.id === bridged.actorId);
    const enemy = bridged.roster.find(unit => unit.side === 'enemy');
    assert.ok(actor, 'R244 must produce the current-viewer native actor');
    assert.ok(enemy, 'R244 must preserve the opposing roster member');
    // R244 deliberately retains a normalized numeric projection for
    // diagnostics/reconciliation while sourceFieldStates preserves the raw
    // JSON wire type. Compare normalized values here; the R385 assertions
    // below separately ensure coercible wire values cannot authorize readiness.
    const normalizedResource = resource == null ? resource : Number(resource);
    assert.equal(actor.resource, normalizedResource,
      'native actor resource must be normalized from the same-response team row');
    const normalizedViewerResource = payload.me.advanced_resource == null
      ? payload.me.advanced_resource : Number(payload.me.advanced_resource);
    assert.equal(normalizedViewerResource, actor.resource,
      'same-response viewer and roster resource values must agree after normalization');
    if (omitResourceMaximum) {
      assert.equal(Object.hasOwn(actor, 'resourceMax'), false,
        'a genuinely absent team-row maximum must stay absent in the native actor');
      assert.equal(actor.sourceFieldStates.advanced_resource_max, 'absent');
    } else {
      const normalizedResourceMax = resourceMax == null ? resourceMax : Number(resourceMax);
      assert.equal(actor.resourceMax, normalizedResourceMax,
        'native actor maximum must be normalized from the same-response team row');
      const normalizedViewerResourceMax = payload.me.advanced_resource_max == null
        ? payload.me.advanced_resource_max : Number(payload.me.advanced_resource_max);
      assert.equal(normalizedViewerResourceMax, actor.resourceMax,
        'same-response viewer and roster resource maximums must agree after normalization');
    }

    const context = {
      gameClientState: payload,
      gameClientBattleSide: 'ally',
      gameClientActorBattleKey: bridged.actorBattleKey,
      gameClientActorId: bridged.actorId,
      gameClientActorUserId: 'u-1',
      gameClientPageUserId: 'u-1',
      gameClientIsSoloBattle: allyCount === 1 && enemyCount === 1,
      mode: bridged.context.mode,
      runtimeDecisionBinding: { ...r385DecisionBinding },
      runtimeProviderCallbackBinding: {
        ...r385DecisionBinding,
        callbackKind: 'availabilityProvider',
        callbackInvocation: 1,
        requestSha256: 'c'.repeat(64)
      }
    };
    const assess = () => R385.assessSkillAvailabilityR385({
      roster: bridged.roster,
      actor,
      skill: { ...skillBook().skills[skillName], name: skillName },
      context
    });
    let result;
    if (isolateR385DescriptorBoundary) {
      // R244 separately rejects accessors during normal ingestion. For this
      // white-box R385 check, retain that already-validated normalized view and
      // let R385 re-read only the now-mutated raw response descriptor.
      const originalNormalize = gameClientState.normalizeGameClientBattleState;
      gameClientState.normalizeGameClientBattleState = rawPayload =>
        rawPayload === payload ? normalizedSnapshotForR385 : originalNormalize(rawPayload);
      try {
        result = assess();
      } finally {
        gameClientState.normalizeGameClientBattleState = originalNormalize;
      }
    } else {
      result = assess();
    }
    return { ...result, actor, descriptorMetadata };
  }

  const absentResourceFields = assessR385Resource();
  assert.equal(absentResourceFields.gates.resourceReadiness.status, 'unknown',
    'missing resource_cost and full-resource descriptor fields must remain unknown');
  assert.equal(absentResourceFields.status, 'unknown');
  for (const [label, fields] of [
    ['cost-only descriptor', { resource_cost: 0 }],
    ['full-only descriptor', { requires_full_resource: 0 }]
  ]) {
    const result = assessR385Resource(fields);
    assert.equal(result.gates.resourceReadiness.status, 'unknown',
      label + ' must not be promoted to not_applicable without its paired field');
  }

  const explicitNoResource = assessR385Resource({
    resource_cost: 0,
    requires_full_resource: 0
  });
  assert.equal(explicitNoResource.gates.resourceReadiness.status, 'not_applicable',
    'only the explicit zero-cost / false-full pair is not_applicable');

  const insufficientCost = assessR385Resource({
    resource_cost: 5,
    requires_full_resource: 0
  }, { resource: 0, resourceMax: 100 });
  assert.equal(insufficientCost.gates.resourceReadiness.status, 'blocked');
  const sufficientCost = assessR385Resource({
    resource_cost: 5,
    requires_full_resource: 0
  }, { resource: 5, resourceMax: 100 });
  assert.equal(sufficientCost.gates.resourceReadiness.status, 'satisfied');

  // The crosswalk records me.skills resource_cost as a JSON number. R420 may
  // normalize numeric strings for observation, but R385 must not use that
  // compatibility projection as decision-time readiness evidence.
  for (const [label, descriptorFields] of [
    ['numeric-string resource_cost', { resource_cost: '5', requires_full_resource: 0 }],
    ['numeric-string resCost alias', { resCost: '5', requires_full_resource: 0 }],
    ['mixed numeric/string cost aliases', {
      resource_cost: 5, resCost: '5', requires_full_resource: 0
    }]
  ]) {
    const result = assessR385Resource(descriptorFields, { resource: 5, resourceMax: 100 });
    assert.equal(result.gates.resourceReadiness.status, 'unknown',
      label + ' must not become decision-time readiness by numeric coercion');
    assert.equal(result.status, 'unknown',
      label + ' must quarantine this skill rather than assert availability');
    assert.match(result.gates.resourceReadiness.evidence, /JSON-number wire types/);
    assert.match(result.gates.resourceReadiness.reason, /JSON-number field/);
  }

  // R385 must inspect own property descriptors before reading descriptor
  // costs. An own getter is not a JSON number and must never be invoked to
  // decide whether the skill is affordable.
  let resourceCostGetterCalls = 0;
  const accessorCost = assessR385Resource({
    resource_cost: 5,
    requires_full_resource: 0
  }, { resource: 5, resourceMax: 100 }, 'Slash', {
    isolateR385DescriptorBoundary: true,
    descriptorSetup(descriptor) {
      Object.defineProperty(descriptor, 'resource_cost', {
        enumerable: true,
        configurable: true,
        get() {
          resourceCostGetterCalls += 1;
          return 5;
        }
      });
    }
  });
  assert.equal(accessorCost.gates.resourceReadiness.status, 'unknown',
    'an accessor-backed resource_cost is not decision-time JSON-number evidence');
  assert.equal(resourceCostGetterCalls, 0,
    'R385 must reject an accessor-backed resource_cost without invoking its getter');

  // R422 retains these same-response descriptor fields as observations, but
  // R385 must not promote page UI affordances into canonical legality gates.
  // A contradictory "unavailable / team-only / cooling down / no charges"
  // display must not block a canonically in-scope, zero-resource Slash.
  const contradictoryUiBlockHints = assessR385Resource({
    resource_cost: 0,
    requires_full_resource: 0,
    available: false,
    allowed_modes: ['team'],
    cooldown_remaining: 8,
    charges_remaining: 0
  });
  assert.equal(contradictoryUiBlockHints.descriptorMetadata.available, false,
    'R422 must retain the explicit page availability observation');
  assert.deepEqual(contradictoryUiBlockHints.descriptorMetadata.allowedModes, ['team'],
    'R422 must retain the page allowed_modes observation without promoting it to a rule');
  assert.equal(contradictoryUiBlockHints.descriptorMetadata.cooldownRemaining, 8,
    'R422 must retain the cooldown observation');
  assert.equal(contradictoryUiBlockHints.descriptorMetadata.chargesRemaining, 0,
    'R422 must retain the zero-charge observation');
  assert.equal(contradictoryUiBlockHints.gates.cooldown.status, 'not_applicable',
    'raw cooldown_remaining is an observation, not an active-skill cooldown rule');
  assert.equal(contradictoryUiBlockHints.gates.charges.status, 'not_applicable',
    'raw charges_remaining is an observation, not a per-skill charge rule');
  assert.equal(contradictoryUiBlockHints.gates.modeRestrictions.status, 'not_applicable',
    'raw allowed_modes does not create a canonical per-skill mode predicate');
  assert.equal(contradictoryUiBlockHints.gates.skillSpecificRestrictions.status, 'satisfied',
    'the exact same-response JSON-number token cost is checked independently; raw available does not create an activation predicate');
  assert.equal(contradictoryUiBlockHints.status, 'available',
    'contradictory UI-only unavailable hints must not block a canonically eligible skill');

  // Conversely, a positive page availability hint cannot bypass a real,
  // source-bound resource shortage. UI hints are deliberately contradictory
  // in the other direction so only the canonical resource evidence decides.
  const contradictoryUiAllowHints = assessR385Resource({
    resource_cost: 5,
    requires_full_resource: 0,
    available: true,
    allowed_modes: ['solo'],
    cooldown_remaining: 0,
    charges_remaining: 99
  }, { resource: 0, resourceMax: 100 });
  assert.equal(contradictoryUiAllowHints.gates.resourceReadiness.status, 'blocked');
  assert.equal(contradictoryUiAllowHints.gates.cooldown.status, 'not_applicable');
  assert.equal(contradictoryUiAllowHints.gates.charges.status, 'not_applicable');
  assert.equal(contradictoryUiAllowHints.status, 'unavailable',
    'available=true and other permissive UI hints must not bypass a real resource blocker');

  // Judgment Bash is the explicit exception with a captured mode/roster
  // scope. Its decision mode is derived by the R244 bridge from exact complete
  // 1v1 or 5v5 roster shape; the descriptor allowed_modes field is not used.
  const judgmentSoloAgainstDescriptor = assessR385Resource({
    resource_cost: 0,
    requires_full_resource: 0,
    available: false,
    allowed_modes: ['team'],
    cooldown_remaining: 12,
    charges_remaining: 0
  }, {}, 'Judgment Bash', { actorClass: 'Paladin', allyCount: 1, enemyCount: 1 });
  assert.equal(judgmentSoloAgainstDescriptor.gates.modeRestrictions.status, 'satisfied',
    'Judgment Bash accepts the captured solo scope even when descriptor allowed_modes says team-only');
  assert.equal(judgmentSoloAgainstDescriptor.status, 'available',
    'descriptor available/cooldown/charges/modes do not override the supported Judgment Bash 1v1 evidence');

  const judgmentTeamAgainstDescriptor = assessR385Resource({
    resource_cost: 0,
    requires_full_resource: 0,
    available: false,
    allowed_modes: ['solo'],
    cooldown_remaining: 12,
    charges_remaining: 0
  }, {}, 'Judgment Bash', { actorClass: 'Paladin', allyCount: 5, enemyCount: 5 });
  assert.equal(judgmentTeamAgainstDescriptor.gates.modeRestrictions.status, 'satisfied',
    'Judgment Bash accepts the captured team scope only with an exact 5v5 roster, regardless of descriptor allowed_modes');
  assert.equal(judgmentTeamAgainstDescriptor.status, 'available');

  const judgmentIncompleteRoster = assessR385Resource({
    resource_cost: 0,
    requires_full_resource: 0,
    available: true,
    allowed_modes: ['team']
  }, {}, 'Judgment Bash', { actorClass: 'Paladin', allyCount: 2, enemyCount: 1 });
  assert.equal(judgmentIncompleteRoster.gates.modeRestrictions.status, 'unknown',
    'an incomplete 2v1 roster cannot be promoted by a page allowed_modes hint');
  assert.equal(judgmentIncompleteRoster.status, 'unknown');


  for (const [label, coercedResource, sourceState, normalizedValue] of [
    ['numeric string', '1', 'nonempty_string', 1],
    ['Boolean true', true, 'boolean_true', 1],
    ['singleton array', [1], 'nonempty_array', 1]
  ]) {
    const result = assessR385Resource({
      resource_cost: 1,
      requires_full_resource: 0
    }, { resource: coercedResource, resourceMax: 100 });
    assert.equal(result.actor.resource, normalizedValue,
      label + ' retains the compatibility numeric projection');
    assert.equal(result.actor.sourceFieldStates.advanced_resource, sourceState,
      label + ' retains the original JSON wire type separately from the projection');
    assert.equal(result.gates.resourceReadiness.status, 'unknown',
      label + ' current resource must not become readiness evidence through Number() coercion');
    assert.match(result.gates.resourceReadiness.reason, /non-number wire value/);
  }
  const coercedResourceMaximum = assessR385Resource({
    resource_cost: 0,
    requires_full_resource: 1
  }, { resource: 100, resourceMax: '100' });
  assert.equal(coercedResourceMaximum.actor.resourceMax, 100,
    'a numeric-string maximum retains only its compatibility numeric projection');
  assert.equal(coercedResourceMaximum.actor.sourceFieldStates.advanced_resource_max, 'nonempty_string',
    'the maximum wire type remains distinct from a JSON-number maximum');
  assert.equal(coercedResourceMaximum.gates.resourceReadiness.status, 'unknown',
    'a numeric-string maximum must not establish full-resource readiness through Number() coercion');
  const noResourceGateDoesNotNeedMeter = assessR385Resource({
    resource_cost: 0,
    requires_full_resource: 0
  }, { resource: true, resourceMax: 100 });
  assert.equal(noResourceGateDoesNotNeedMeter.gates.resourceReadiness.status, 'not_applicable',
    'explicit zero-cost / false-full skills remain independent of an unused resource meter');

  const missingResourceMaximum = assessR385Resource({
    resource_cost: 0,
    requires_full_resource: 1
  }, { resource: 100, omitResourceMaximum: true });
  assert.equal(missingResourceMaximum.gates.resourceReadiness.status, 'unknown',
    'full-resource readiness requires an explicit same-decision resource maximum');
  const partialFullResource = assessR385Resource({
    resource_cost: 0,
    requires_full_resource: 1
  }, { resource: 50, resourceMax: 100 });
  assert.equal(partialFullResource.gates.resourceReadiness.status, 'blocked');
  const completeFullResource = assessR385Resource({
    resource_cost: 0,
    requires_full_resource: 1
  }, { resource: 100, resourceMax: 100 });
  assert.equal(completeFullResource.gates.resourceReadiness.status, 'satisfied');
  assert.throws(() => assessR385Resource({
    resource_cost: 0,
    requires_full_resource: 1
  }, { resource: 100, resourceMax: undefined }), error =>
    error?.code === 'R385_AVAILABILITY_NUMERIC_FIELD_INVALID',
  'an own undefined actor maximum is malformed, not an absent maximum');

  for (const [label, fields, expectedCode] of [
    ['null cost', { resource_cost: null, requires_full_resource: 0 }, 'R385_AVAILABILITY_NUMERIC_FIELD_INVALID'],
    ['undefined cost', { resource_cost: undefined, requires_full_resource: 0 }, 'R385_AVAILABILITY_NUMERIC_FIELD_INVALID'],
    ['malformed cost rejected by R244 normalization', { resource_cost: 'not-a-number', requires_full_resource: 0 }, 'GAME_CLIENT_SKILL_NUMBER_INVALID'],
    ['null full flag', { resource_cost: 0, requires_full_resource: null }, 'R385_AVAILABILITY_BOOLEAN_FIELD_INVALID'],
    ['undefined full flag', { resource_cost: 0, requires_full_resource: undefined }, 'R385_AVAILABILITY_BOOLEAN_FIELD_INVALID'],
    ['malformed full flag rejected by R420 normalization', { resource_cost: 0, requires_full_resource: 'false' }, 'R420_SKILL_DESCRIPTOR_BOOLEAN_INVALID'],
    ['conflicting cost aliases', { resource_cost: 0, resCost: 5, requires_full_resource: 0 }, 'R385_AVAILABILITY_ALIAS_CONFLICT'],
    ['conflicting full aliases', { resource_cost: 0, requires_full_resource: 0, full: 1 }, 'R385_AVAILABILITY_ALIAS_CONFLICT']
  ]) {
    assert.throws(() => assessR385Resource(fields), error => error?.code === expectedCode,
      label + ' must fail closed with ' + expectedCode);
  }

  // Transport request deadlines are separate from game-turn timers. The
  // request promise race must release the caller even when a fetch/body reader
  // ignores AbortSignal, and must clear its timer on success and timeout.
  const helperTimeouts = createManualTimerHarness();
  let helperTimeoutSignal = null;
  let helperRequestSent = false;
  const timedOutActionPost = actionTransport.runWithRequestDeadline(
    'action_post',
    signal => {
      helperTimeoutSignal = signal;
      helperRequestSent = true;
      return new Promise(() => {});
    },
    {
      timeoutMs: 250,
      setTimeoutImpl: helperTimeouts.setTimeout,
      clearTimeoutImpl: helperTimeouts.clearTimeout,
      AbortControllerImpl: FakeAbortController,
      requestSent: () => helperRequestSent
    }
  );
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(helperTimeouts.scheduled[0].delay, 250);
  helperTimeouts.fire();
  await assert.rejects(timedOutActionPost, error =>
    error?.code === 'GAME_CLIENT_ACTION_REQUEST_TIMEOUT'
      && error.requestKind === 'action_post'
      && error.requestSent === true,
  'an action POST deadline must be classified as a possibly-sent unknown outcome');
  assert.equal(helperTimeoutSignal.aborted, true,
    'the deadline must abort the active request signal');
  assert.equal(helperTimeoutSignal.reason?.code, 'GAME_CLIENT_ACTION_REQUEST_TIMEOUT');
  assert.equal(helperTimeouts.scheduled[0].cleared, true,
    'the request deadline timer must be cleaned up after timeout');

  const successfulTimeouts = createManualTimerHarness();
  let successfulSignal = null;
  const successfulOperation = await actionTransport.runWithRequestDeadline(
    'battle_state_get',
    signal => {
      successfulSignal = signal;
      return Promise.resolve('bounded-result');
    },
    {
      timeoutMs: 500,
      setTimeoutImpl: successfulTimeouts.setTimeout,
      clearTimeoutImpl: successfulTimeouts.clearTimeout,
      AbortControllerImpl: FakeAbortController
    }
  );
  assert.equal(successfulOperation, 'bounded-result');
  assert.equal(successfulSignal.aborted, false,
    'a successful request must not be aborted');
  assert.equal(successfulTimeouts.scheduled[0].cleared, true,
    'a successful request must also clear its deadline timer');

  // Caller cancellation composes with the request-local deadline controller.
  const callerAbortTimers = createManualTimerHarness();
  const callerController = new FakeAbortController();
  let composedAbortSignal = null;
  let callerAbortOperationCalls = 0;
  const callerCancelledOperation = actionTransport.runWithRequestDeadline(
    'battle_state_get',
    signal => {
      composedAbortSignal = signal;
      callerAbortOperationCalls += 1;
      return new Promise(() => {});
    },
    {
      callerSignal: callerController.signal,
      timeoutMs: 500,
      setTimeoutImpl: callerAbortTimers.setTimeout,
      clearTimeoutImpl: callerAbortTimers.clearTimeout,
      AbortControllerImpl: FakeAbortController
    }
  );
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(callerAbortOperationCalls, 1);
  assert.equal(composedAbortSignal.aborted, false);
  callerController.abort(new Error('operator Stop'));
  await assert.rejects(callerCancelledOperation, error =>
    error?.code === 'GAME_CLIENT_ACTION_REQUEST_ABORTED'
      && error.requestKind === 'battle_state_get'
      && error.requestSent === false,
  'caller cancellation must be distinct from a network timeout');
  assert.equal(composedAbortSignal.aborted, true);
  assert.equal(composedAbortSignal.reason?.code, 'GAME_CLIENT_ACTION_REQUEST_ABORTED');
  assert.equal(callerAbortTimers.scheduled[0].cleared, true,
    'caller cancellation must clear the request deadline timer');

  // Stop can arrive after GET headers but before the response body is read.
  // This body deliberately ignores AbortSignal; the caller-abort race must
  // still release readBattleState and clear its independent request deadline.
  {
    const bodyAbortTimers = createManualTimerHarness();
    const bodyCaller = new FakeAbortController();
    let bodyRequestSignal = null;
    let bodyReadStarted = false;
    const bodyTransport = actionTransport.createGameClientActionTransport({
      fetchImpl(url, options) {
        assert.match(url, /pvp_battle_state\.php/);
        assert.equal(options.method, 'GET');
        bodyRequestSignal = options.signal;
        return {
          ok: true,
          status: 200,
          json() {
            bodyReadStarted = true;
            return new Promise(() => {});
          }
        };
      },
      requestTimeoutMs: 15000,
      requestTimeoutSetTimeoutImpl: bodyAbortTimers.setTimeout,
      requestTimeoutClearTimeoutImpl: bodyAbortTimers.clearTimeout,
      AbortControllerImpl: FakeAbortController
    });
    const bodyRead = bodyTransport.readBattleState(7001, 0, { signal: bodyCaller.signal });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(bodyReadStarted, true,
      'the response body must be pending before the cancellation scenario begins');
    assert.equal(bodyRequestSignal.aborted, false);
    assert.equal(bodyAbortTimers.scheduled.length, 1);
    bodyCaller.abort(new Error('operator Stop during response.json()'));
    await assert.rejects(bodyRead, error =>
      error?.code === 'GAME_CLIENT_ACTION_REQUEST_ABORTED'
        && error.requestKind === 'battle_state_get'
        && error.requestSent === false,
    'Stop during body consumption is caller cancellation, not unreadable JSON or timeout');
    assert.equal(bodyRequestSignal.aborted, true,
      'Stop during response.json() aborts the composed GET signal');
    assert.equal(bodyRequestSignal.reason?.code, 'GAME_CLIENT_ACTION_REQUEST_ABORTED');
    assert.equal(bodyAbortTimers.scheduled[0].cleared, true,
      'Stop during body consumption clears the request deadline timer');
  }

  const preAbortedCaller = new FakeAbortController();
  preAbortedCaller.abort(new Error('already stopped'));
  const preAbortedTimers = createManualTimerHarness();
  let preAbortedOperationStarted = false;
  await assert.rejects(
    actionTransport.runWithRequestDeadline(
      'battle_state_get',
      () => {
        preAbortedOperationStarted = true;
        return Promise.resolve('must-not-start');
      },
      {
        callerSignal: preAbortedCaller.signal,
        timeoutMs: 500,
        setTimeoutImpl: preAbortedTimers.setTimeout,
        clearTimeoutImpl: preAbortedTimers.clearTimeout,
        AbortControllerImpl: FakeAbortController
      }
    ),
    error => error?.code === 'GAME_CLIENT_ACTION_REQUEST_ABORTED'
  );
  assert.equal(preAbortedOperationStarted, false,
    'a pre-aborted caller must not start a fetch');
  assert.equal(preAbortedTimers.scheduled[0].cleared, true);

  await assert.rejects(
    actionTransport.runWithRequestDeadline('action_post', () => Promise.resolve('must-not-run'), {
      callerSignal: new FakeAbortController().signal,
      timeoutMs: 500,
      setTimeoutImpl: () => 1,
      clearTimeoutImpl() {},
      AbortControllerImpl: FakeAbortController
    }),
    error => error?.code === 'GAME_CLIENT_ACTION_CALLER_ABORT_NOT_ALLOWED',
    'caller cancellation must never be permitted for an action POST'
  );

  let operationStartedWithoutTimer = false;
  await assert.rejects(
    actionTransport.runWithRequestDeadline('action_post', () => {
      operationStartedWithoutTimer = true;
      return Promise.resolve('must-not-run');
    }, {
      timeoutMs: 500,
      setTimeoutImpl() { throw new Error('timer facility unavailable'); },
      clearTimeoutImpl() {},
      AbortControllerImpl: FakeAbortController
    }),
    error => error?.code === 'GAME_CLIENT_ACTION_REQUEST_TIMER_FAILED',
    'failure to install the timer must fail closed before a transport operation starts'
  );
  assert.equal(operationStartedWithoutTimer, false,
    'a missing request deadline must never allow the action operation to start');

  await assert.rejects(
    actionTransport.runWithRequestDeadline('battle_state_get', () => Promise.resolve(null), {
      timeoutMs: 0,
      setTimeoutImpl: successfulTimeouts.setTimeout,
      clearTimeoutImpl: successfulTimeouts.clearTimeout,
      AbortControllerImpl: FakeAbortController
    }),
    error => error?.code === 'GAME_CLIENT_ACTION_REQUEST_TIMEOUT_INVALID',
    'invalid request deadlines must fail before invoking the request'
  );
  assert.throws(() => actionTransport.createGameClientActionTransport({
    fetchImpl: async () => { throw new Error('invalid configuration must fail before fetch'); },
    requestTimeoutMs: 120001
  }), error => error?.code === 'GAME_CLIENT_ACTION_REQUEST_TIMEOUT_INVALID');

  // A stalled state response body is inside the deadline. The poller must
  // leave inFlight, report the timeout and schedule another bounded poll
  // without evaluating native Engine input or a candidate action.
  const stateDeadlineTimers = createManualTimerHarness();
  const pollTimers = [];
  const stateTimeoutErrors = [];
  let stateTimeoutSignal = null;
  let stateTimeoutEngineCalls = 0;
  const stateTimeoutTransport = actionTransport.createGameClientActionTransport({
    fetchImpl: async (url, options) => {
      assert.match(url, /pvp_battle_state\.php/);
      assert.equal(options.method, 'GET');
      stateTimeoutSignal = options.signal;
      return {
        ok: true,
        status: 200,
        json: () => new Promise(() => {})
      };
    },
    requestTimeoutMs: 250,
    requestTimeoutSetTimeoutImpl: stateDeadlineTimers.setTimeout,
    requestTimeoutClearTimeoutImpl: stateDeadlineTimers.clearTimeout,
    AbortControllerImpl: FakeAbortController
  });
  const stateTimeoutPoller = actionTransport.createGameClientAutoPlayer({
    matchId: 7001,
    pageUserId: 'u-1',
    myBattleSide: 'ally',
    engineInputProvider() {
      stateTimeoutEngineCalls += 1;
      return {};
    },
    legalActionsProvider() {
      stateTimeoutEngineCalls += 1;
      return [];
    },
    transport: stateTimeoutTransport,
    onError(error) { stateTimeoutErrors.push(error); },
    setTimeoutImpl(callback, delay) {
      const handle = { callback, delay, cleared: false };
      pollTimers.push(handle);
      return handle;
    },
    clearTimeoutImpl(handle) { if (handle) handle.cleared = true; }
  });
  assert.equal(stateTimeoutPoller.start(), true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(stateDeadlineTimers.scheduled.length, 1);
  stateDeadlineTimers.fire();
  await new Promise(resolve => setImmediate(resolve));
  stateTimeoutPoller.stop();
  assert.equal(stateTimeoutErrors[0]?.code, 'GAME_CLIENT_ACTION_REQUEST_TIMEOUT');
  assert.equal(stateTimeoutErrors[0]?.requestKind, 'battle_state_get');
  assert.equal(stateTimeoutErrors[0]?.requestSent, false);
  assert.equal(stateTimeoutSignal.aborted, true);
  assert.equal(stateDeadlineTimers.scheduled[0].cleared, true);
  assert.equal(stateTimeoutEngineCalls, 0,
    'a timed-out state read must stop before native Engine or legal-action evaluation');
  assert.equal(stateTimeoutPoller.getStatus().inFlight, false,
    'a stalled state request must not hold the poller inFlight guard indefinitely');
  assert.equal(pollTimers.length, 1,
    'the poller must schedule its next tick after the bounded timeout');

  // Stop the real R245 transport while its fetch ignores AbortSignal. The
  // composed cancellation race must still release the poller immediately.
  {
    const stopDeadlineTimers = createManualTimerHarness();
    const stopPollTimers = [];
    const stopFetches = [];
    let stopEngineCalls = 0;
    let stopResultCalls = 0;
    let stopErrorCalls = 0;
    const stopTransport = actionTransport.createGameClientActionTransport({
      fetchImpl(url, options) {
        stopFetches.push({ url, options });
        return new Promise(() => {});
      },
      requestTimeoutMs: 15000,
      requestTimeoutSetTimeoutImpl: stopDeadlineTimers.setTimeout,
      requestTimeoutClearTimeoutImpl: stopDeadlineTimers.clearTimeout,
      AbortControllerImpl: FakeAbortController
    });
    const stopPoller = actionTransport.createGameClientAutoPlayer({
      matchId: 7001,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      engineInputProvider() { stopEngineCalls += 1; return {}; },
      legalActionsProvider() { stopEngineCalls += 1; return []; },
      transport: stopTransport,
      AbortControllerImpl: FakeAbortController,
      onResult() { stopResultCalls += 1; },
      onError() { stopErrorCalls += 1; },
      setTimeoutImpl(callback, delay) {
        const handle = { callback, delay, cleared: false };
        stopPollTimers.push(handle);
        return handle;
      },
      clearTimeoutImpl(handle) { if (handle) handle.cleared = true; }
    });
    assert.equal(stopPoller.start(), true);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(stopFetches.length, 1);
    assert.equal(stopFetches[0].options.method, 'GET');
    const requestSignal = stopFetches[0].options.signal;
    assert.equal(requestSignal.aborted, false);
    assert.equal(stopDeadlineTimers.scheduled.length, 1);
    assert.equal(stopPoller.getStatus().inFlight, true);
    assert.equal(stopPoller.stop(), true);
    assert.equal(requestSignal.aborted, true,
      'Stop must synchronously abort the in-flight same-origin state GET');
    assert.equal(requestSignal.reason?.code, 'GAME_CLIENT_ACTION_REQUEST_ABORTED');
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(stopDeadlineTimers.scheduled[0].cleared, true,
      'Stop must release the 15-second request deadline timer');
    assert.equal(stopPoller.getStatus().inFlight, false,
      'an ignored fetch abort must not leave the poller inFlight');
    assert.equal(stopPoller.getStatus().running, false);
    assert.equal(stopPollTimers.length, 0,
      'Stop must not schedule another poll after caller cancellation');
    assert.equal(stopEngineCalls, 0);
    assert.equal(stopResultCalls, 0);
    assert.equal(stopErrorCalls, 0,
      'normal Stop must not surface caller cancellation as an operational error');
  }

  // Restart during cancellation gets a fresh controller. The new generation
  // waits for the old ignored fetch to drain and then performs one fresh read.
  {
    const restartDeadlineTimers = createManualTimerHarness();
    const restartPollTimers = [];
    const restartFetches = [];
    let restartResultCalls = 0;
    let restartErrorCalls = 0;
    const restartTransport = actionTransport.createGameClientActionTransport({
      fetchImpl(url, options) {
        restartFetches.push({ url, options });
        return new Promise(() => {});
      },
      requestTimeoutMs: 15000,
      requestTimeoutSetTimeoutImpl: restartDeadlineTimers.setTimeout,
      requestTimeoutClearTimeoutImpl: restartDeadlineTimers.clearTimeout,
      AbortControllerImpl: FakeAbortController
    });
    const restartPoller = actionTransport.createGameClientAutoPlayer({
      matchId: 7001,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      engineInputProvider() { throw new Error('cancelled reads must not reach Engine input'); },
      legalActionsProvider() { throw new Error('cancelled reads must not reach candidate enumeration'); },
      transport: restartTransport,
      AbortControllerImpl: FakeAbortController,
      onResult() { restartResultCalls += 1; },
      onError() { restartErrorCalls += 1; },
      setTimeoutImpl(callback, delay) {
        const handle = { callback, delay, cleared: false };
        restartPollTimers.push(handle);
        return handle;
      },
      clearTimeoutImpl(handle) { if (handle) handle.cleared = true; }
    });
    assert.equal(restartPoller.start(), true);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(restartFetches.length, 1);
    const oldSignal = restartFetches[0].options.signal;
    assert.equal(restartPoller.stop(), true);
    assert.equal(oldSignal.aborted, true);
    assert.equal(restartPoller.start(), true,
      'an explicit restart while the old read drains starts a new lifecycle generation');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(restartFetches.length, 1,
      'restart must not overlap the still-draining cancelled read');
    assert.equal(restartPollTimers.length, 1,
      'the draining generation schedules one poll for the current generation');
    assert.equal(restartPollTimers[0].delay, 650);
    restartPollTimers[0].callback();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(restartFetches.length, 2,
      'the restarted generation performs one fresh state GET');
    const newSignal = restartFetches[1].options.signal;
    assert.notEqual(newSignal, oldSignal,
      'restart must not reuse the stopped generation request signal');
    assert.equal(oldSignal.aborted, true);
    assert.equal(newSignal.aborted, false);
    assert.equal(restartDeadlineTimers.scheduled.length, 2);
    assert.equal(restartDeadlineTimers.scheduled[0].cleared, true);
    assert.equal(restartDeadlineTimers.scheduled[1].cleared, false);
    assert.equal(restartPoller.stop(), true);
    assert.equal(newSignal.aborted, true,
      'a subsequent Stop aborts the current generation state GET');
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(restartPoller.getStatus().inFlight, false);
    assert.equal(restartPollTimers.length, 1,
      'a stopped restarted generation must not schedule another poll');
    assert.equal(restartResultCalls, 0);
    assert.equal(restartErrorCalls, 0);
  }

  // CSRF page-body reads are bounded too. Keep the test global token isolated
  // and restore its original descriptor regardless of assertion outcome.
  const csrfGlobalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'PVP_ACTION_CSRF');
  Object.defineProperty(globalThis, 'PVP_ACTION_CSRF', {
    value: undefined, configurable: true, enumerable: false, writable: true
  });
  try {
    // A valid-looking token inherited from the page-global prototype is not
    // an own page credential; it must fall through to the bounded page GET.
    const originalGlobalPrototype = Object.getPrototypeOf(globalThis);
    const inheritedGlobalPrototype = Object.create(originalGlobalPrototype);
    Object.defineProperty(inheritedGlobalPrototype, 'PVP_ACTION_CSRF', {
      value: 'badc0ffee', configurable: true, enumerable: false, writable: true
    });
    const priorOwnGlobalToken = Object.getOwnPropertyDescriptor(globalThis, 'PVP_ACTION_CSRF');
    try {
      delete globalThis.PVP_ACTION_CSRF;
      Object.setPrototypeOf(globalThis, inheritedGlobalPrototype);
      let inheritedFallbackCalls = 0;
      const inheritedGlobalTransport = actionTransport.createGameClientActionTransport({
        fetchImpl: async (url, options) => {
          inheritedFallbackCalls += 1;
          assert.match(url, /pvp_battle\.php/);
          assert.equal(options.credentials, 'same-origin');
          return {
            ok: true, status: 200,
            text: async () => 'var PVP_ACTION_CSRF = "f00baa";'
          };
        },
        csrfProvider: async () => null,
        requestTimeoutSetTimeoutImpl: callback => ({ callback }),
        requestTimeoutClearTimeoutImpl: () => {},
        AbortControllerImpl: FakeAbortController
      });
      assert.equal(await inheritedGlobalTransport.readCsrf(7001), 'f00baa');
      assert.equal(inheritedFallbackCalls, 1,
        'an inherited page-global token must not bypass the same-origin page GET');
    } finally {
      Object.setPrototypeOf(globalThis, originalGlobalPrototype);
      if (priorOwnGlobalToken) Object.defineProperty(globalThis, 'PVP_ACTION_CSRF', priorOwnGlobalToken);
      else delete globalThis.PVP_ACTION_CSRF;
    }

    const csrfDeadlineTimers = createManualTimerHarness();
    let csrfTimeoutSignal = null;
    const csrfTimeoutTransport = actionTransport.createGameClientActionTransport({
      fetchImpl: async (url, options) => {
        assert.match(url, /pvp_battle\.php/);
        assert.equal(options.credentials, 'same-origin');
        csrfTimeoutSignal = options.signal;
        return { ok: true, status: 200, text: () => new Promise(() => {}) };
      },
      csrfProvider: async () => null,
      requestTimeoutMs: 250,
      requestTimeoutSetTimeoutImpl: csrfDeadlineTimers.setTimeout,
      requestTimeoutClearTimeoutImpl: csrfDeadlineTimers.clearTimeout,
      AbortControllerImpl: FakeAbortController
    });
    const csrfRead = csrfTimeoutTransport.readCsrf(7001);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(csrfDeadlineTimers.scheduled.length, 1);
    csrfDeadlineTimers.fire();
    await assert.rejects(csrfRead, error =>
      error?.code === 'GAME_CLIENT_ACTION_REQUEST_TIMEOUT'
        && error.requestKind === 'csrf_page_get'
        && error.requestSent === false,
    'a stalled CSRF page/body read must fail within its request deadline');
    assert.equal(csrfTimeoutSignal.aborted, true);
    assert.equal(csrfDeadlineTimers.scheduled[0].cleared, true);
  } finally {
    if (csrfGlobalDescriptor) {
      Object.defineProperty(globalThis, 'PVP_ACTION_CSRF', csrfGlobalDescriptor);
    } else {
      delete globalThis.PVP_ACTION_CSRF;
    }
  }

  // Stop while a state GET is pending. The late response must not advance
  // into reconciliation, Engine evaluation, action construction or submit.
  {
    let resolveState;
    const stateRead = new Promise(resolve => { resolveState = resolve; });
    let stateReadCalls = 0;
    let engineInputCalls = 0;
    let legalActionCalls = 0;
    let reconcileCalls = 0;
    let submitCalls = 0;
    let resultCalls = 0;
    let errorCalls = 0;
    const scheduledPolls = [];
    const stoppedBeforeReadPoller = actionTransport.createGameClientAutoPlayer({
      matchId: 7001,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      initialSinceLogId: 12,
      engineInputProvider() { engineInputCalls += 1; return {}; },
      legalActionsProvider() { legalActionCalls += 1; return []; },
      transport: {
        readBattleState() { stateReadCalls += 1; return stateRead; },
        reconcileFreshState() { reconcileCalls += 1; return { reconciliationBlocked: false }; },
        submit() { submitCalls += 1; return { status: 'accepted' }; }
      },
      onResult() { resultCalls += 1; },
      onError() { errorCalls += 1; },
      setTimeoutImpl(callback, delay) {
        const handle = { callback, delay, cleared: false };
        scheduledPolls.push(handle);
        return handle;
      },
      clearTimeoutImpl(handle) { if (handle) handle.cleared = true; }
    });
    assert.equal(stoppedBeforeReadPoller.start(), true);
    assert.equal(stateReadCalls, 1, 'Start invokes exactly one state read');
    assert.equal(stoppedBeforeReadPoller.stop(), true,
      'Stop invalidates the active state-read generation');
    resolveState(battlePayload());
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(engineInputCalls, 0,
      'a late state response must not begin native Engine input after Stop');
    assert.equal(legalActionCalls, 0,
      'a late state response must not reach legal-action evaluation after Stop');
    assert.equal(reconcileCalls, 0,
      'a stale state response must not mutate submission reconciliation state');
    assert.equal(submitCalls, 0, 'a stale state response must never submit');
    assert.equal(resultCalls, 0, 'a stale state response must not publish a decision');
    assert.equal(errorCalls, 0, 'normal Stop must not be surfaced as an operational error');
    assert.equal(stoppedBeforeReadPoller.getStatus().running, false);
    assert.equal(stoppedBeforeReadPoller.getStatus().inFlight, false);
    assert.equal(scheduledPolls.length, 0, 'a stopped generation must not schedule another poll');
  }

  // Stop during the asynchronous Engine-input build. The provider may finish,
  // but downstream legal-action, policy and transport work must not continue.
  {
    let resolveEngineInput;
    const engineInputPending = new Promise(resolve => { resolveEngineInput = resolve; });
    let engineInputCalls = 0;
    let legalActionCalls = 0;
    let submitCalls = 0;
    let resultCalls = 0;
    let errorCalls = 0;
    const scheduledPolls = [];
    const stoppedDuringEnginePoller = actionTransport.createGameClientAutoPlayer({
      matchId: 7001,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      initialSinceLogId: 12,
      engineInputProvider() {
        engineInputCalls += 1;
        return engineInputPending;
      },
      legalActionsProvider() { legalActionCalls += 1; return []; },
      transport: {
        async readBattleState() { return battlePayload(); },
        reconcileFreshState() { return { reconciliationBlocked: false }; },
        submit() { submitCalls += 1; return { status: 'accepted' }; }
      },
      onResult() { resultCalls += 1; },
      onError() { errorCalls += 1; },
      setTimeoutImpl(callback, delay) {
        const handle = { callback, delay, cleared: false };
        scheduledPolls.push(handle);
        return handle;
      },
      clearTimeoutImpl(handle) { if (handle) handle.cleared = true; }
    });
    assert.equal(stoppedDuringEnginePoller.start(), true);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(engineInputCalls, 1, 'the synthetic Engine-input provider began once');
    assert.equal(stoppedDuringEnginePoller.getStatus().inFlight, true);
    assert.equal(stoppedDuringEnginePoller.stop(), true);
    resolveEngineInput({});
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(legalActionCalls, 0,
      'a completed native input build from a stopped generation must not reach the legal-action provider');
    assert.equal(submitCalls, 0, 'a stopped generation must not reach transport.submit');
    assert.equal(resultCalls, 0, 'a stopped generation must not publish a stale shadow decision');
    assert.equal(errorCalls, 0, 'the internal cancellation sentinel must not be exposed as an error');
    assert.equal(stoppedDuringEnginePoller.getStatus().running, false);
    assert.equal(stoppedDuringEnginePoller.getStatus().inFlight, false);
    assert.equal(scheduledPolls.length, 0, 'a stopped Engine generation must not schedule another poll');
  }

  // A new explicit Start while the previous generation is draining a GET
  // must not overlap reads or revive stale work. The old generation drains,
  // then schedules exactly one poll for the new generation.
  {
    const pendingReads = [];
    const pollTimers = [];
    let readCalls = 0;
    let reconciliationCalls = 0;
    let engineInputCalls = 0;
    let legalActionCalls = 0;
    let submitCalls = 0;
    const handoffPoller = actionTransport.createGameClientAutoPlayer({
      matchId: 7001,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      initialSinceLogId: 12,
      engineInputProvider() { engineInputCalls += 1; return {}; },
      legalActionsProvider() { legalActionCalls += 1; return []; },
      transport: {
        readBattleState() {
          readCalls += 1;
          let resolve;
          const promise = new Promise(done => { resolve = done; });
          pendingReads.push({ promise, resolve });
          return promise;
        },
        reconcileFreshState() {
          reconciliationCalls += 1;
          return { reconciliationBlocked: false };
        },
        submit() { submitCalls += 1; return { status: 'accepted' }; }
      },
      setTimeoutImpl(callback, delay) {
        const handle = { callback, delay, cleared: false };
        pollTimers.push(handle);
        return handle;
      },
      clearTimeoutImpl(handle) { if (handle) handle.cleared = true; }
    });
    assert.equal(handoffPoller.start(), true);
    assert.equal(readCalls, 1);
    assert.equal(handoffPoller.stop(), true);
    assert.equal(handoffPoller.start(), true,
      'a new Start is accepted while the old state read is still in flight');
    assert.equal(readCalls, 1,
      'the new generation does not overlap the old in-flight state read');

    pendingReads[0].resolve(battlePayload());
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(reconciliationCalls, 0,
      'the previous generation is discarded after its read completes');
    assert.equal(engineInputCalls, 0);
    assert.equal(pollTimers.length, 1,
      'the drained old tick schedules one poll under the current generation');
    assert.equal(pollTimers[0].cleared, false);
    pollTimers[0].callback();
    assert.equal(readCalls, 2,
      'the replacement generation proceeds with its first state read');

    assert.equal(handoffPoller.stop(), true);
    pendingReads[1].resolve(battlePayload());
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(reconciliationCalls, 0,
      'stopping the replacement generation also discards its late response');
    assert.equal(engineInputCalls, 0);
    assert.equal(legalActionCalls, 0);
    assert.equal(submitCalls, 0);
    assert.equal(handoffPoller.getStatus().running, false);
    assert.equal(handoffPoller.getStatus().inFlight, false);
    assert.equal(pollTimers.length, 1,
      'the replacement generation does not leave a subsequent poll after Stop');
  }

  // Action envelopes may consume only a token ledger that originated as
  // JSON numbers in this exact same response. R244 preserves the normalized
  // numeric value for compatibility, but its sourceFieldStates must remain
  // authoritative for action eligibility.
  const tokenEnvelopeBinding = {
    callbackKind: 'actionEnvelopeProvider',
    schema: 'synthetic-test-action-envelope-binding-v1'
  };
  const tokenActor = (tokenState = 'number_positive', tokenMaxState = 'number_positive') => ({
    id: 'ally:1',
    side: 'ally',
    class: 'Cleric',
    alive: true,
    hp: 100,
    tokens: 40,
    tokensMax: 40,
    resource: 0,
    resourceMax: 100,
    advancedResourceName: 'Grace',
    healMultiplier: 1,
    healMultiplierComplete: true,
    healMultiplierStage: 'pre_poison',
    healMultiplierEvidence: 'synthetic same-response event-time test evidence',
    sourceFieldStates: { tokens: tokenState, tokens_max: tokenMaxState }
  });

  const reviveProvider = ActionEnvelope.createReviveOnlyActionEnvelopeProvider();
  const reviveSkill = { name: 'Revive', kind: 'revive', cost: 10 };

  function nativeActorFromRosterTokenFields(tokens, tokensMax) {
    const payload = battlePayload({
      teams: {
        ally: { players_by_num: { '1': {
          key: 'ally:1', alive: true, hp: 100, hp_max: 100,
          role: 'Cleric', tokens, tokens_max: tokensMax
        } } },
        enemy: { players_by_num: { '1': {
          key: 'enemy:1', alive: true, hp: 100, hp_max: 100, role: 'Warrior'
        } } }
      }
    });
    const bridged = gameClientState.buildGameClientNativeEngineInput({
      payload, pageUserId: 'u-1', myBattleSide: 'ally'
    });
    return bridged.roster.find(unit => unit.side === 'ally');
  }

  const numericSourceActor = nativeActorFromRosterTokenFields(40, 40);
  assert.equal(numericSourceActor.tokens, 40);
  assert.equal(numericSourceActor.tokensMax, 40);
  assert.equal(numericSourceActor.sourceFieldStates.tokens, 'number_positive');
  assert.equal(numericSourceActor.sourceFieldStates.tokens_max, 'number_positive');
  assert.equal(reviveProvider({
    actor: numericSourceActor,
    skill: reviveSkill,
    context: { runtimeProviderCallbackBinding: tokenEnvelopeBinding }
  }).tokenTransition.max, 40,
  'an exact same-response JSON-number 40/40 actor ledger reaches Revive');

  const numericStringSourceActor = nativeActorFromRosterTokenFields('40', '40');
  assert.equal(numericStringSourceActor.tokens, 40,
    'the display/compatibility projection keeps its normalized numeric value');
  assert.equal(numericStringSourceActor.tokensMax, 40);
  assert.equal(numericStringSourceActor.sourceFieldStates.tokens, 'nonempty_string');
  assert.equal(numericStringSourceActor.sourceFieldStates.tokens_max, 'nonempty_string');
  const numericStringEnvelope = reviveProvider({
    actor: numericStringSourceActor,
    skill: reviveSkill,
    context: { runtimeProviderCallbackBinding: tokenEnvelopeBinding }
  });
  assert.equal(numericStringEnvelope.status, 'unresolved',
    'numeric-string ledger values remain visible but do not authorize an action envelope');
  assert.ok(numericStringEnvelope.unresolvedInputs.includes('actor.tokensMaxSourceType'));

  const fractionalBalanceSourceActor = nativeActorFromRosterTokenFields(40.5, 40);
  assert.equal(fractionalBalanceSourceActor.tokens, 40.5);
  assert.equal(fractionalBalanceSourceActor.sourceFieldStates.tokens, 'number_positive');
  const fractionalBalanceEnvelope = reviveProvider({
    actor: fractionalBalanceSourceActor,
    skill: reviveSkill,
    context: { runtimeProviderCallbackBinding: tokenEnvelopeBinding }
  });
  assert.equal(fractionalBalanceEnvelope.status, 'unresolved',
    'a fractional numeric balance remains visible but cannot become a whole-token action ledger');
  assert.ok(fractionalBalanceEnvelope.unresolvedInputs.includes('actor.tokens'));

  const zeroMaximumSourceActor = nativeActorFromRosterTokenFields(0, 0);
  const zeroMaximumEnvelope = reviveProvider({
    actor: zeroMaximumSourceActor,
    skill: reviveSkill,
    context: { runtimeProviderCallbackBinding: tokenEnvelopeBinding }
  });
  assert.equal(zeroMaximumEnvelope.status, 'unresolved',
    'an observed zero maximum is retained but is not a usable token ledger');
  const reviveValid = reviveProvider({
    actor: tokenActor(),
    skill: reviveSkill,
    context: { runtimeProviderCallbackBinding: tokenEnvelopeBinding }
  });
  assert.equal(reviveValid.tokenTransition.max, 40,
    'a positive numeric JSON token maximum remains eligible for the fixed Revive envelope');

  const missingSourceProvenanceActor = tokenActor();
  delete missingSourceProvenanceActor.sourceFieldStates;
  const missingSourceProvenanceEnvelope = reviveProvider({
    actor: missingSourceProvenanceActor,
    skill: reviveSkill,
    context: { runtimeProviderCallbackBinding: tokenEnvelopeBinding }
  });
  assert.equal(missingSourceProvenanceEnvelope.status, 'unresolved',
    'a current-viewer envelope must not infer JSON-number provenance from normalized numbers');
  assert.ok(missingSourceProvenanceEnvelope.unresolvedInputs.includes('actor.tokensSourceType'));
  assert.ok(missingSourceProvenanceEnvelope.unresolvedInputs.includes('actor.tokensMaxSourceType'));
  for (const [tokenState, tokenMaxState, label] of [
    ['nonempty_string', 'number_positive', 'numeric-string token balance'],
    ['number_positive', 'nonempty_string', 'numeric-string token maximum'],
    ['number_positive', 'null', 'null token maximum'],
    ['number_positive', 'absent', 'absent token maximum']
  ]) {
    const result = reviveProvider({
      actor: tokenActor(tokenState, tokenMaxState),
      skill: reviveSkill,
      context: { runtimeProviderCallbackBinding: tokenEnvelopeBinding }
    });
    assert.equal(result.status, 'unresolved', label + ' must not authorize Revive');
    assert.ok(result.unresolvedInputs.includes(tokenState === 'number_positive'
      ? 'actor.tokensMaxSourceType' : 'actor.tokensSourceType'), label + ' source-state reason');
  }

  const breachRoster = Array.from({ length: 10 }, (_, index) => ({
    id: index === 0 ? 'ally:1' : (index < 5 ? 'ally:' : 'enemy:') + String(index < 5 ? index + 1 : index - 4),
    side: index < 5 ? 'ally' : 'enemy',
    alive: true,
    hp: 100,
    partyArmorPenTurns: 0,
    partyArmorPenBuff: 0,
    partyArmorPenApplierId: null,
    partyArmorPenSkipNextOwnerEnd: false
  }));
  const breachProvider = ActionEnvelope.createSupportActionEnvelopeProvider();
  const breachArgs = {
    actor: tokenActor(),
    skill: { name: 'Sanctified Breach', kind: 'support', cost: 3 },
    roster: breachRoster,
    targetSpec: { targetId: null, targetIds: [], targetCount: 5 },
    context: { mode: 'team', runtimeProviderCallbackBinding: tokenEnvelopeBinding }
  };
  assert.equal(breachProvider(breachArgs).tokenTransition.max, 40,
    'a numeric token ledger can be consumed by the exact R187 support envelope');
  const breachStringMax = breachProvider({
    ...breachArgs,
    actor: tokenActor('number_positive', 'nonempty_string')
  });
  assert.equal(breachStringMax.status, 'unresolved');
  assert.ok(breachStringMax.unresolvedInputs.includes('actor.tokensMaxSourceType'));

  const cloneBreachRoster = () => breachRoster.map(unit => ({ ...unit }));
  function expectBreachLedgerUnresolved(roster, label) {
    const result = breachProvider({ ...breachArgs, roster });
    assert.equal(result.status, 'unresolved', label);
    assert.ok(result.unresolvedInputs.includes('partyArmorPenRefreshOrStackingState'),
      label + ': the incomplete or active stacking ledger must be the explicit blocker');
    assert.equal(result.tokenTransition, undefined,
      label + ': an unknown stacking ledger must not produce an action envelope');
    return result;
  }

  // Each required value must be an own, typed data property on every living
  // same-side recipient. Absent and explicit-undefined are both unknown.
  const requiredEmptyLedgerFields = [
    'partyArmorPenTurns',
    'partyArmorPenBuff',
    'partyArmorPenApplierId',
    'partyArmorPenSkipNextOwnerEnd'
  ];
  for (let index = 0; index < requiredEmptyLedgerFields.length; index += 1) {
    const field = requiredEmptyLedgerFields[index];
    const recipientIndex = index + 1;
    const missing = cloneBreachRoster();
    delete missing[recipientIndex][field];
    expectBreachLedgerUnresolved(missing,
      field + ' missing on living party recipient ' + recipientIndex);

    const explicitUndefined = cloneBreachRoster();
    explicitUndefined[recipientIndex][field] = undefined;
    expectBreachLedgerUnresolved(explicitUndefined,
      field + ' explicitly undefined on living party recipient ' + recipientIndex);
  }

  for (const [field, value, label] of [
    ['partyArmorPenTurns', '0', 'numeric-string duration'],
    ['partyArmorPenBuff', '0', 'numeric-string buff'],
    ['partyArmorPenApplierId', '', 'empty-string applier'],
    ['partyArmorPenSkipNextOwnerEnd', 0, 'numeric skip flag']
  ]) {
    const wrongType = cloneBreachRoster();
    wrongType[1][field] = value;
    expectBreachLedgerUnresolved(wrongType, label + ' is not an explicitly typed empty ledger');
  }

  // Explicit null is still unknown for numeric/boolean fields. Null is the
  // required empty applier value and is already covered by the positive fixture.
  for (const field of [
    'partyArmorPenTurns',
    'partyArmorPenBuff',
    'partyArmorPenSkipNextOwnerEnd'
  ]) {
    const nullValue = cloneBreachRoster();
    nullValue[1][field] = null;
    expectBreachLedgerUnresolved(nullValue,
      field + ' null is not its required typed empty value');
  }

  for (const [field, value, label] of [
    ['partyArmorPenTurns', 1, 'positive duration'],
    ['partyArmorPenBuff', 0.10, 'active buff value'],
    ['partyArmorPenApplierId', 'ally:1', 'active applier identity'],
    ['partyArmorPenSkipNextOwnerEnd', true, 'active owner-end skip']
  ]) {
    const active = cloneBreachRoster();
    active[2][field] = value;
    expectBreachLedgerUnresolved(active, label + ' blocks a second grant');
  }

  for (const [field, value, label] of [
    ['partyArmorPenTurns', -1, 'negative duration'],
    ['partyArmorPenBuff', -0.10, 'negative buff value']
  ]) {
    const negative = cloneBreachRoster();
    negative[2][field] = value;
    expectBreachLedgerUnresolved(negative, label + ' cannot be mistaken for an empty ledger');
  }

  const inherited = cloneBreachRoster();
  delete inherited[3].partyArmorPenApplierId;
  Object.setPrototypeOf(inherited[3], { partyArmorPenApplierId: null });
  expectBreachLedgerUnresolved(inherited,
    'an inherited null applier value cannot prove an empty own ledger');

  const accessor = cloneBreachRoster();
  delete accessor[4].partyArmorPenBuff;
  Object.defineProperty(accessor[4], 'partyArmorPenBuff', {
    configurable: true,
    enumerable: true,
    get() { return 0; }
  });
  expectBreachLedgerUnresolved(accessor,
    'an accessor-backed zero cannot prove an own data-valued empty ledger');

  // All five living same-side party members are checked. An explicit empty
  // ledger only on the caster is not enough to authorize a party refresh.
  const lastRecipientUnknown = cloneBreachRoster();
  delete lastRecipientUnknown[4].partyArmorPenTurns;
  expectBreachLedgerUnresolved(lastRecipientUnknown,
    'the fifth living party recipient is included in the stacking-ledger guard');

  // R244 deliberately does not project page effects into Engine-owned effect
  // clocks or synthesize any of the four R443 stacking fields. Prove the exact
  // current-viewer roster therefore remains unresolved at R443, even when the
  // page supplies nonempty effect display arrays and all other Breach inputs
  // are correctly typed for the captured 5v5 Grace envelope.
  const currentGetBreachPayload = battlePayload({
    me: {
      user_id: 'u-1',
      in_match: true,
      alive: true,
      tokens: 40,
      advanced_resource: 0,
      advanced_resource_max: 100,
      skills: [{
        id: 'live-breach-0',
        name: 'Sanctified Breach',
        target: 'party',
        cost: 3,
        resource_cost: 0,
        requires_full_resource: 0
      }]
    },
    turn: { user_id: 'u-1', side: 'ally', key: 'ally:1' },
    teams: {
      ally: { players_by_num: Object.fromEntries(Array.from({ length: 5 }, (_, index) => {
        const slot = String(index + 1);
        return [slot, {
          key: 'ally:' + slot,
          user_id: slot === '1' ? 'u-1' : 'ally-user-' + slot,
          alive: true,
          hp: 100,
          hp_max: 100,
          shield: 0,
          role: 'Cleric',
          advanced_class_name: 'Cleric',
          tokens: 40,
          tokens_max: 40,
          advanced_resource: 0,
          advanced_resource_max: 100,
          advanced_resource_name: 'Grace',
          effects: [{
            key: 'page-display-only',
            kind: 'party_armor_penetration',
            label: 'Sanctified Breach',
            turns: 1,
            value: '0.10',
            // Hostile display metadata deliberately resembles the native
            // recipient ledger. These nested members are not source-owned clocks.
            partyArmorPenTurns: 1,
            partyArmorPenBuff: 0.10,
            partyArmorPenApplierId: 'ally:1',
            partyArmorPenSkipNextOwnerEnd: true
          }]
        }];
      })) },
      enemy: { players_by_num: Object.fromEntries(Array.from({ length: 5 }, (_, index) => {
        const slot = String(index + 1);
        return [slot, {
          key: 'enemy:' + slot,
          user_id: 'enemy-user-' + slot,
          alive: true,
          hp: 100,
          hp_max: 100,
          shield: 0,
          role: 'Warrior',
          advanced_class_name: 'Warrior',
          tokens: 40,
          tokens_max: 40
        }];
      })) }
    }
  });
  const currentGetBreachNormalized = gameClientState.normalizeGameClientBattleState(currentGetBreachPayload, {
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  for (const row of currentGetBreachNormalized.teams.ally) {
    assert.deepEqual(row.effects, [{
      key: 'page-display-only',
      kind: 'party_armor_penetration',
      label: 'Sanctified Breach',
      turns: 1,
      value: '0.10'
    }], 'R244 retains only its explicitly modeled display fields');
    assert.equal(row.effectMemberFieldObservations[0].unmodeledMemberCount, 4,
      'ledger-shaped nested values remain unmodeled source members, not authoritative state');
    for (const field of requiredEmptyLedgerFields) {
      assert.equal(Object.hasOwn(row.effectMemberFieldObservations[0].sourceFieldStates, field), false,
        'nested display effect does not enter the modeled member field set: ' + field);
    }
    assert.equal(JSON.stringify(row).includes('partyArmorPen'), false,
      'the normalized display projection must not persist nested ledger-looking values');
  }
  const currentGetBreachBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: currentGetBreachPayload,
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  assert.equal(currentGetBreachBridge.roster.length, 10);
  const currentGetBreachActor = currentGetBreachBridge.roster.find(
    unit => unit.id === currentGetBreachBridge.actorId
  );
  assert.ok(currentGetBreachActor);
  assert.equal(currentGetBreachActor.class, 'Cleric');
  assert.equal(currentGetBreachActor.tokens, 40);
  assert.equal(currentGetBreachActor.tokensMax, 40);
  assert.equal(currentGetBreachActor.advancedResourceName, 'Grace');
  assert.equal(currentGetBreachActor.resource, 0);
  assert.equal(currentGetBreachActor.resourceMax, 100);
  const currentGetBreachRecipients = currentGetBreachBridge.roster.filter(unit =>
    unit.side === 'ally' && unit.alive === true && unit.hp > 0);
  assert.equal(currentGetBreachRecipients.length, 5);
  for (const recipient of currentGetBreachRecipients) {
    assert.equal(recipient.effectsFieldPresent, true,
      'R244 preserves the page effects member as diagnostic evidence');
    assert.equal(recipient.effectsFieldState, 'nonempty_array');
    assert.deepEqual(recipient.effects, [],
      'page effect display entries are not copied into Engine-owned modifier clocks');
    for (const field of requiredEmptyLedgerFields) {
      assert.equal(Object.hasOwn(recipient, field), false,
        'R244 leaves ' + field + ' absent without ownership/expiry evidence');
    }
  }
  const currentGetBreachEnvelope = breachProvider({
    ...breachArgs,
    actor: currentGetBreachActor,
    roster: currentGetBreachBridge.roster,
    context: { ...breachArgs.context, mode: 'team' }
  });
  assert.equal(currentGetBreachEnvelope.status, 'unresolved');
  assert.ok(currentGetBreachEnvelope.unresolvedInputs.includes('partyArmorPenRefreshOrStackingState'),
    'the exact R244 projection must fail closed on its unknown party stack/refresh ledger');

  // The Native catalog has an offline-only Sanctified Breach recipient shortcut.
  // A current-viewer R244 call must not use that shortcut to claim a complete
  // party target partition: R423 deliberately leaves Support target semantics
  // unresolved until the same-response skill descriptor maps the target kind.
  const currentGetBreachRoot = {
    matchId: currentGetBreachNormalized.match.matchId,
    lastLogId: currentGetBreachNormalized.stream.lastLogId,
    turnNo: currentGetBreachNormalized.match.turnNo,
    actorBattleKey: currentGetBreachNormalized.turn.key,
    viewerUserId: currentGetBreachNormalized.me.userId,
    viewerSide: currentGetBreachNormalized.turn.side
  };
  const currentGetBreachDescriptorBinding = R420.createCurrentViewerSkillDescriptorBinding({
    ...currentGetBreachRoot,
    pageUserId: 'u-1',
    pageUserIdType: currentGetBreachNormalized.decision.pageUserIdType,
    skills: currentGetBreachNormalized.me.skills
  });
  const currentViewerBreachLegalProvider =
    CurrentViewerActionProvider.createCurrentViewerNativeLegalActionProvider();
  const currentViewerBreachLegalActions = currentViewerBreachLegalProvider(
    currentGetBreachBridge.roster,
    currentGetBreachBridge.actorId,
    {
      ...currentGetBreachBridge.context,
      gameClientState: currentGetBreachPayload,
      gameClientBattleSide: 'ally',
      gameClientActorBattleKey: currentGetBreachBridge.actorBattleKey,
      gameClientActorId: currentGetBreachBridge.actorId,
      gameClientActorUserId: 'u-1',
      gameClientPageUserId: 'u-1',
      gameClientNativeIdToBattleKey: currentGetBreachBridge.nativeIdToBattleKey,
      gameClientIsSoloBattle: false,
      rootConstruction: currentGetBreachRoot,
      currentViewerSkillDescriptorBinding: currentGetBreachDescriptorBinding
    }
  );
  assert.equal(currentViewerBreachLegalActions.some(action =>
    action.skill?.name === 'Sanctified Breach'), false,
  'an unresolved Party AP action envelope must not produce a submit-ready legal candidate');
  const currentViewerBreachDisposition =
    currentViewerBreachLegalActions._nativeDecisionMetadata.skillDispositionReport
      .find(row => row.skillName === 'Sanctified Breach');
  assert.equal(currentViewerBreachDisposition?.status, 'unresolved');
  assert.equal(currentViewerBreachDisposition?.reasonCode, 'action_envelope_input_unknown');
  assert.deepEqual(currentViewerBreachDisposition?.unresolvedInputs,
    ['partyArmorPenRefreshOrStackingState'],
    'target membership is source-bound; only the unprojected Party AP ledger remains unresolved');
  assert.equal(currentViewerBreachDisposition?.targetSetProbe, undefined,
    'R423 completes the exact supported 5v5 party target partition');
  assert.equal(currentViewerBreachDisposition?.targetCandidateCount, 1,
    'the one count-bound native support action has a complete five-recipient partition');
  assert.equal(currentViewerBreachDisposition?.legalActionCount, 0);
  assert.equal(currentViewerBreachDisposition?.targetCoverage.evaluatedUnitIds.length, 10);
  assert.equal(currentViewerBreachDisposition?.targetCoverage.eligibleUnitIds.length, 5);
  assert.equal(currentViewerBreachDisposition?.targetCoverage.eligibleUnitIds.includes(
    currentGetBreachBridge.actorId), true,
    'the current caster is one of the five living same-side recipients');
  assert.equal(currentViewerBreachDisposition?.targetCoverage.excludedUnits.length, 5);
  assert.ok(currentViewerBreachDisposition?.targetSetEvidence.includes('R443/R187'));
  assert.ok(currentViewerBreachDisposition?.envelopeRejections.some(row =>
    row.unresolvedInputs?.includes('partyArmorPenRefreshOrStackingState')),
    'the action envelope separately withholds the candidate because prior Party AP state is not projected');

  function r423BreachTargetSet(payload) {
    const normalized = gameClientState.normalizeGameClientBattleState(payload, {
      pageUserId: 'u-1',
      myBattleSide: 'ally'
    });
    const bridge = gameClientState.buildGameClientNativeEngineInput({
      payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      isSoloBattle: false
    });
    const rootConstruction = {
      matchId: normalized.match.matchId,
      lastLogId: normalized.stream.lastLogId,
      turnNo: normalized.match.turnNo,
      actorBattleKey: normalized.turn.key,
      viewerUserId: normalized.me.userId,
      viewerSide: normalized.turn.side
    };
    const descriptorBinding = R420.createCurrentViewerSkillDescriptorBinding({
      ...rootConstruction,
      pageUserId: 'u-1',
      pageUserIdType: normalized.decision.pageUserIdType,
      skills: normalized.me.skills
    });
    const provider = R423.createCurrentViewerR244TargetProviderR423({
      normalizeGameClientBattleState: gameClientState.normalizeGameClientBattleState,
      readNormalizedSourceFieldState: gameClientState.readNormalizedR244SourceFieldState,
      resolveCurrentViewerSkillDescriptorBinding: R420.resolveCurrentViewerSkillDescriptorBinding
    });
    const targetSet = provider({
      roster: bridge.roster,
      actor: bridge.roster.find(unit => unit.id === bridge.actorId),
      skill: { name: 'Sanctified Breach', kind: 'support' },
      context: {
        ...bridge.context,
        gameClientState: payload,
        gameClientBattleSide: 'ally',
        gameClientActorBattleKey: bridge.actorBattleKey,
        gameClientActorId: bridge.actorId,
        gameClientActorUserId: 'u-1',
        gameClientPageUserId: 'u-1',
        gameClientNativeIdToBattleKey: bridge.nativeIdToBattleKey,
        gameClientIsSoloBattle: false,
        rootConstruction,
        currentViewerSkillDescriptorBinding: descriptorBinding,
        runtimeProviderCallbackBinding: { callbackKind: 'targetProvider' }
      }
    });
    return { targetSet, bridge };
  }

  const completeBreachTargets = r423BreachTargetSet(currentGetBreachPayload);
  assert.equal(completeBreachTargets.targetSet.complete, true);
  assert.deepEqual(completeBreachTargets.targetSet.targets, [{ targetCount: 5 }],
    'R423 returns one count-bound support action for the complete five-recipient partition');
  assert.deepEqual(completeBreachTargets.targetSet.coverage.eligibleUnitIds,
    currentViewerBreachDisposition.targetCoverage.eligibleUnitIds,
    'standalone R423 enumeration and Native catalog target coverage must agree');
  assert.equal(completeBreachTargets.targetSet.coverage.evaluatedUnitIds.length, 10);
  assert.equal(completeBreachTargets.targetSet.coverage.excludedUnits.length, 5);

  // A four-living-ally roster must not be rounded up to the captured party
  // recipient count. The target provider quarantines the whole support set.
  const incompleteBreachPayload = structuredClone(currentGetBreachPayload);
  const lastAlly = incompleteBreachPayload.teams.ally.players_by_num['5'];
  lastAlly.alive = false;
  lastAlly.hp = 0;
  const incompleteBreachTargets = r423BreachTargetSet(incompleteBreachPayload);
  assert.equal(incompleteBreachTargets.targetSet.status, 'unresolved');
  assert.deepEqual(incompleteBreachTargets.targetSet.unresolvedInputs,
    ['completeLivingPartyRecipientSet']);
  assert.equal(incompleteBreachTargets.targetSet.reasonCode, 'target_set_input_unknown');
  assert.equal(Object.hasOwn(incompleteBreachTargets.targetSet, 'coverage'), false,
    'an incomplete living-party partition must not emit partial coverage');
  
  const healProvider = ActionEnvelope.createCurrentViewerActionEnvelopeProvider();
  const healArgs = {
    actor: tokenActor(),
    skill: { name: 'Heal', kind: 'heal', cost: 5 },
    context: { runtimeProviderCallbackBinding: tokenEnvelopeBinding }
  };
  const validHealEnvelope = healProvider(healArgs);
  assert.equal(validHealEnvelope.tokenTransition.max, 40,
    'a numeric token ledger remains eligible for the fixed Heal envelope');
  assert.equal(validHealEnvelope.healMultiplier, 1);
  assert.equal(validHealEnvelope.evidence.healMultiplier,
    'synthetic same-response event-time test evidence',
    'the accepted path echoes the single captured own data-property evidence value');

  // Event-time Heal inputs are source claims, not ordinary configuration
  // lookups. Each must be an own data property; inherited and accessor-backed
  // values must be refused without invoking a getter.
  const healInputCases = [
    ['healMultiplier', 'eventTimeHealMultiplier'],
    ['healMultiplierComplete', 'healMultiplierCompleteness'],
    ['healMultiplierStage', 'healMultiplierStagePrePoison'],
    ['healMultiplierEvidence', 'healMultiplierSourceEvidence']
  ];
  for (const [field, reason] of healInputCases) {
    const inheritedActor = { ...healArgs.actor };
    const inheritedValue = inheritedActor[field];
    delete inheritedActor[field];
    Object.setPrototypeOf(inheritedActor, { [field]: inheritedValue });
    const inheritedResult = healProvider({ ...healArgs, actor: inheritedActor });
    assert.equal(inheritedResult.outcomeStatus, 'unresolved',
      field + ' inherited from a prototype cannot establish a source-backed Heal outcome');
    assert.ok(inheritedResult.outcomeUnresolvedInputs.includes(reason));

    const accessorActor = { ...healArgs.actor };
    const accessorValue = accessorActor[field];
    let getterReads = 0;
    Object.defineProperty(accessorActor, field, {
      configurable: true,
      enumerable: true,
      get() {
        getterReads += 1;
        return accessorValue;
      }
    });
    const accessorResult = healProvider({ ...healArgs, actor: accessorActor });
    assert.equal(accessorResult.outcomeStatus, 'unresolved',
      field + ' supplied by an accessor cannot establish a source-backed Heal outcome');
    assert.ok(accessorResult.outcomeUnresolvedInputs.includes(reason));
    assert.equal(getterReads, 0,
      field + ' accessor must not execute during source-evidence validation');
  }
  const healStringMax = healProvider({
    ...healArgs,
    actor: tokenActor('number_positive', 'nonempty_string')
  });
  assert.equal(healStringMax.status, 'unresolved');
  assert.ok(healStringMax.unresolvedInputs.includes('actor.tokensMaxSourceType'));

  // The approved current-viewer GET path exposes same-response roster state
  // and raw me.skills descriptor metadata, but it does not bind an event-time
  // pre_poison Heal multiplier to this actor/decision. Build the native actor
  // through R244 without injecting multiplier fields, then prove R445 refuses
  // to invent a neutral value or infer one from the page.
  const currentGetHealPayload = battlePayload();
  currentGetHealPayload.me.skills = [{
    id: 'live-heal-0',
    name: 'Heal',
    target: 'self',
    cost: 5,
    resource_cost: 0,
    requires_full_resource: 0
  }];
  const currentGetHealRow = currentGetHealPayload.teams.ally.players_by_num['1'];
  currentGetHealRow.advanced_class_name = 'Cleric';
  currentGetHealRow.tokens = 40;
  currentGetHealRow.tokens_max = 40;
  currentGetHealRow.effects = [{ key: 'synthetic-page-effect', kind: 'opaque', label: 'synthetic display marker', value: 'opaque' }];
  const currentGetHealDescriptor = R420.normalizeDescriptorMetadata(
    currentGetHealPayload.me.skills[0], 0
  );
  assert.equal(currentGetHealDescriptor.healMultiplier, undefined);
  assert.equal(currentGetHealDescriptor.healMultiplierStage, undefined);
  assert.deepEqual(currentGetHealDescriptor.sourceFieldsPresent,
    ['cost', 'id', 'name', 'requires_full_resource', 'resource_cost', 'target'],
    'R422 records current descriptor fields without inventing event-time Heal multiplier or stage metadata');
  const currentGetHealBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: currentGetHealPayload,
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  const currentGetHealActor = currentGetHealBridge.roster.find(
    unit => unit.id === currentGetHealBridge.actorId
  );
  assert.ok(currentGetHealActor);
  assert.equal(currentGetHealActor.class, 'Cleric');
  assert.equal(currentGetHealActor.tokens, 40);
  assert.equal(currentGetHealActor.tokensMax, 40);
  assert.equal(currentGetHealActor.sourceFieldStates.tokens, 'number_positive');
  assert.equal(currentGetHealActor.sourceFieldStates.tokens_max, 'number_positive');
  for (const field of ['healMultiplier', 'healMultiplierComplete',
    'healMultiplierStage', 'healMultiplierEvidence']) {
    assert.equal(Object.hasOwn(currentGetHealActor, field), false,
      'R244 must not synthesize ' + field + ' from roster or GET-only descriptor observations');
  }
  assert.equal(currentGetHealActor.effectsFieldPresent, true,
    'R244 must retain the page effects member as diagnostic presence evidence');
  assert.equal(currentGetHealActor.effectsFieldState, 'nonempty_array',
    'the synthetic nonempty page effects array must remain distinguishable from missing state');
  assert.equal(currentGetHealActor.sourceFieldStates.poisonTurns, 'absent');
  assert.equal(currentGetHealActor.sourceFieldStates.poisoned, 'absent');

  // Current-viewer Poison fields are preserved as exact own data properties.
  // This is necessary for hypothesis patches to distinguish genuinely missing
  // status from already-observed values; neither null nor malformed presence
  // may be overwritten as if it were absent.
  const sourcePoisonPayload = structuredClone(currentGetHealPayload);
  const sourcePoisonRow = sourcePoisonPayload.teams.ally.players_by_num['1'];
  sourcePoisonRow.poisonTurns = 3;
  sourcePoisonRow.poisoned = true;
  const sourcePoisonBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: sourcePoisonPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const sourcePoisonActor = sourcePoisonBridge.roster.find(unit => unit.id === sourcePoisonBridge.actorId);
  assert.equal(sourcePoisonActor.poisonTurns, 3);
  assert.equal(sourcePoisonActor.poisoned, true);
  assert.equal(sourcePoisonActor.sourceFieldStates.poisonTurns, 'number_positive');
  assert.equal(sourcePoisonActor.sourceFieldStates.poisoned, 'boolean_true');

  const nullPoisonPayload = structuredClone(currentGetHealPayload);
  const nullPoisonRow = nullPoisonPayload.teams.ally.players_by_num['1'];
  nullPoisonRow.poisonTurns = null;
  nullPoisonRow.poisoned = false;
  const nullPoisonBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: nullPoisonPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const nullPoisonActor = nullPoisonBridge.roster.find(unit => unit.id === nullPoisonBridge.actorId);
  assert.equal(Object.hasOwn(nullPoisonActor, 'poisonTurns'), true);
  assert.equal(nullPoisonActor.poisonTurns, null);
  assert.equal(nullPoisonActor.poisoned, false);
  assert.equal(nullPoisonActor.sourceFieldStates.poisonTurns, 'null');
  assert.equal(nullPoisonActor.sourceFieldStates.poisoned, 'boolean_false');

  const accessorPoisonPayload = structuredClone(currentGetHealPayload);
  const accessorPoisonRow = accessorPoisonPayload.teams.ally.players_by_num['1'];
  let poisonTurnsGetterCalls = 0;
  Object.defineProperty(accessorPoisonRow, 'poisonTurns', {
    enumerable: true,
    configurable: true,
    get() { poisonTurnsGetterCalls += 1; return 2; }
  });
  const accessorPoisonBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: accessorPoisonPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const accessorPoisonActor = accessorPoisonBridge.roster.find(unit => unit.id === accessorPoisonBridge.actorId);
  assert.equal(poisonTurnsGetterCalls, 0,
    'R244 must inspect the Poison field descriptor without invoking accessors');
  assert.equal(accessorPoisonActor.sourceFieldStates.poisonTurns, 'accessor');
  assert.equal(Object.hasOwn(accessorPoisonActor, 'poisonTurns'), false);

  // The current-viewer R244 native roster intentionally has no mapped party
  // Armor Pen duration/value/applier/skip clock. A page effects array is only
  // an observed display shape here; it is not promoted to the Engine's owned
  // effect/refresh ledger or used as evidence that this buff is absent.
  for (const field of ['partyArmorPenTurns', 'partyArmorPenBuff',
    'partyArmorPenApplierId', 'partyArmorPenSkipNextOwnerEnd']) {
    assert.equal(Object.hasOwn(currentGetHealActor, field), false,
      'R244 must not synthesize ' + field + ' without a source-backed ownership/expiry mapping');
  }
  assert.deepEqual(currentGetHealActor.effects, [],
    'page effect display is not copied into the Engine modifier ledger as Heal evidence');
  const currentGetHealEnvelope = healProvider({
    actor: currentGetHealActor,
    skill: { name: 'Heal', kind: 'heal', cost: 5 },
    context: { runtimeProviderCallbackBinding: tokenEnvelopeBinding }
  });
  assert.equal(currentGetHealEnvelope.outcomeStatus, 'unresolved',
    'the R244 current-viewer actor retains a legal Heal envelope with unresolved outcome when no approved event-time multiplier path exists');
  assert.equal(currentGetHealEnvelope.outcomeReasonCode, 'heal_multiplier_incomplete');
  assert.deepEqual(currentGetHealEnvelope.outcomeUnresolvedInputs, [
    'eventTimeHealMultiplier',
    'healMultiplierCompleteness',
    'healMultiplierSourceEvidence',
    'healMultiplierStagePrePoison'
  ],
  'Heal outcome remains quarantined until a complete, same-decision, pre-Poison multiplier value and source contract are available');

  // Exercise the exact current-viewer composition used by the browser path:
  // R244 owns this GET response and native roster, R422 binds its raw
  // me.skills descriptor to the same match/cursor/turn/actor/account, R385
  // assesses availability, R423 enumerates the self-Heal target, and R445
  // remains the final action-envelope authority. No source multiplier is
  // injected at any point in this composition.
  const currentGetHealState = gameClientState.normalizeGameClientBattleState(
    currentGetHealPayload, { pageUserId: 'u-1', myBattleSide: 'ally' }
  );
  const currentGetHealRoot = {
    matchId: currentGetHealState.match.matchId,
    lastLogId: currentGetHealState.stream.lastLogId,
    turnNo: currentGetHealState.match.turnNo,
    actorBattleKey: currentGetHealState.turn.key,
    viewerUserId: currentGetHealState.me.userId,
    viewerSide: currentGetHealState.turn.side
  };
  const currentGetHealDescriptorBinding = R420.createCurrentViewerSkillDescriptorBinding({
    ...currentGetHealRoot,
    pageUserId: 'u-1',
    pageUserIdType: currentGetHealState.decision.pageUserIdType,
    skills: currentGetHealState.me.skills
  });
  const currentViewerLegalProvider = CurrentViewerActionProvider.createCurrentViewerNativeLegalActionProvider();
  const currentViewerLegalActions = currentViewerLegalProvider(
    currentGetHealBridge.roster,
    currentGetHealBridge.actorId,
    {
      ...currentGetHealBridge.context,
      gameClientState: currentGetHealPayload,
      gameClientBattleSide: 'ally',
      gameClientActorBattleKey: currentGetHealBridge.actorBattleKey,
      gameClientActorId: currentGetHealBridge.actorId,
      gameClientActorUserId: 'u-1',
      gameClientPageUserId: 'u-1',
      gameClientNativeIdToBattleKey: currentGetHealBridge.nativeIdToBattleKey,
      gameClientIsSoloBattle: true,
      rootConstruction: currentGetHealRoot,
      currentViewerSkillDescriptorBinding: currentGetHealDescriptorBinding
    }
  );
  assert.equal(currentViewerLegalActions.length, 1,
    'the complete R553 provider retains the independently legal self-Heal candidate');
  const currentViewerHealAction = currentViewerLegalActions[0];
  assert.equal(currentViewerHealAction.skill.name, 'Heal');
  assert.equal(String(currentViewerHealAction.targetId), String(currentGetHealActor.id));
  assert.equal(currentViewerHealAction.outcomeStatus, 'unresolved');
  assert.equal(currentViewerHealAction.outcomeReasonCode, 'heal_multiplier_incomplete');
  assert.deepEqual(currentViewerHealAction.outcomeUnresolvedInputs, [
    'eventTimeHealMultiplier',
    'healMultiplierCompleteness',
    'healMultiplierSourceEvidence',
    'healMultiplierStagePrePoison'
  ]);
  assert.equal(Object.hasOwn(currentViewerHealAction, 'healMultiplier'), false,
    'a retained candidate must not invent or default its unknown effect multiplier');
  assert.ok(currentViewerHealAction.legalityEvidence.availabilityGates);
  assert.equal(currentViewerHealAction.legalityEvidence.tokenCost.readiness.status, 'satisfied');
  const currentViewerHealDisposition = currentViewerLegalActions._nativeDecisionMetadata
    .skillDispositionReport.find(row => row.skillName === 'Heal');
  assert.equal(currentViewerHealDisposition?.status, 'legal_candidates_outcome_unresolved');
  assert.equal(currentViewerHealDisposition?.reasonCode, 'heal_multiplier_incomplete');
  assert.equal(currentViewerHealDisposition?.legalActionCount, 1);
  assert.equal(currentViewerHealDisposition?.targetCandidateCount, 1);
  assert.equal(currentViewerHealDisposition?.outcomeStatus, 'unresolved');
  assert.deepEqual(currentViewerHealDisposition?.outcomeUnresolvedInputs,
    currentViewerHealAction.outcomeUnresolvedInputs);
  assert.deepEqual(currentViewerHealDisposition?.envelopeRejections, [],
    'outcome incompleteness does not masquerade as a candidate-legality rejection');


  // R422 page allowed_modes is a same-response descriptor observation, not a
  // candidate legality gate. Bind it through the real current-viewer path and
  // make it available to the private action-value feature consumer while
  // retaining explicit missing/null/empty/other distinctions.
  function pageAllowedModesFeatureProbe(modeDescriptor, resourceDescriptor = null) {
    const payload = structuredClone(currentGetHealPayload);
    const skillDescriptor = payload.me.skills[0];
    delete skillDescriptor.allowed_modes;
    delete skillDescriptor.modes;
    if (modeDescriptor.inherited === true) {
      const prototype = {};
      Object.defineProperty(prototype, 'allowed_modes', {
        enumerable: true,
        configurable: true,
        writable: true,
        value: modeDescriptor.value
      });
      Object.setPrototypeOf(skillDescriptor, prototype);
    } else if (modeDescriptor.nonEnumerable === true) {
      Object.defineProperty(skillDescriptor, 'allowed_modes', {
        enumerable: false,
        configurable: true,
        writable: true,
        value: modeDescriptor.value
      });
    } else if (modeDescriptor.present) {
      skillDescriptor.allowed_modes = modeDescriptor.value;
    }
    if (modeDescriptor.alsoModes !== undefined) skillDescriptor.modes = modeDescriptor.alsoModes;

    // Optional R422 descriptor mutations share the same source response,
    // Native candidate, R244 freezer, and R266 selector clone as page modes.
    // They are observation-only inputs and are deliberately kept separate
    // from action legality/resource arithmetic.
    if (resourceDescriptor !== null) {
      const resourceAliases = [
        'resource_cost', 'resCost', 'requires_full_resource', 'full'
      ];
      for (const field of resourceAliases) delete skillDescriptor[field];
      const values = resourceDescriptor.values || {};
      for (const field of resourceAliases) {
        if (Object.prototype.hasOwnProperty.call(values, field)) {
          skillDescriptor[field] = values[field];
        }
      }
      for (const field of resourceDescriptor.nonEnumerableFields || []) {
        const value = skillDescriptor[field];
        delete skillDescriptor[field];
        Object.defineProperty(skillDescriptor, field, {
          enumerable: false, configurable: true, writable: true, value
        });
      }
      if (resourceDescriptor.inheritedFields) {
        const inherited = Object.create(Object.getPrototypeOf(skillDescriptor));
        for (const [field, value] of Object.entries(resourceDescriptor.inheritedFields)) {
          delete skillDescriptor[field];
          Object.defineProperty(inherited, field, {
            enumerable: true, configurable: true, writable: true, value
          });
        }
        Object.setPrototypeOf(skillDescriptor, inherited);
      }
    }

    const runProbe = () => {
      const normalizedState = gameClientState.normalizeGameClientBattleState(payload, {
      pageUserId: 'u-1',
      myBattleSide: 'ally'
    });
    gameClientState.freezeNormalizedR244State(normalizedState);
    assert.equal(SourceResponseIdentity.registerPreCallbackNormalizedR244State(
      normalizedState, payload
    ), true, 'each mode probe must retain its exact pre-callback same-response snapshot');
    const rootConstruction = {
      matchId: normalizedState.match.matchId,
      lastLogId: normalizedState.stream.lastLogId,
      turnNo: normalizedState.match.turnNo,
      actorBattleKey: normalizedState.turn.key,
      viewerUserId: normalizedState.me.userId,
      viewerSide: normalizedState.turn.side
    };
    const bridge = gameClientState.buildGameClientNativeEngineInput({
      payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      normalizedState
    });
    // The Heal evidence fixture is GET-only and deliberately omits several
    // unrelated actor fields required by the complete R455 value-feature
    // contract. Add minimal synthetic own-data scaffolding to this test-only
    // Native actor row; these values are not source evidence and do not enter
    // the allowed_modes observation or any legality gate.
    const featureActor = bridge.roster.find(unit => unit.id === bridge.actorId);
    assert.ok(featureActor, 'the current-viewer actor must remain bound before feature fixture completion');
    for (const [field, value] of [
      ['shield', 0], ['resource', 0], ['resourceMax', 100]
    ]) {
      if (!Object.prototype.hasOwnProperty.call(featureActor, field)) {
        Object.defineProperty(featureActor, field, {
          value, enumerable: true, configurable: true, writable: true
        });
      }
    }
    const descriptorBinding = R420.createCurrentViewerSkillDescriptorBinding({
      ...rootConstruction,
      pageUserId: 'u-1',
      pageUserIdType: normalizedState.decision.pageUserIdType,
      skills: normalizedState.me.skills
    });
    if (resourceDescriptor && resourceDescriptor.observationOnly === true) {
      const descriptorContext = {
        ...bridge.context,
        gameClientState: payload,
        gameClientNormalizedState: normalizedState,
        gameClientBattleSide: 'ally',
        gameClientActorBattleKey: bridge.actorBattleKey,
        gameClientActorId: bridge.actorId,
        gameClientActorUserId: 'u-1',
        gameClientPageUserId: 'u-1',
        rootConstruction,
        currentViewerSkillDescriptorBinding: descriptorBinding
      };
      const resolvedDescriptor = R420.resolveCurrentViewerSkillDescriptorBinding(
        descriptorContext, bridge.actorId, 'Heal'
      );
      const ownerProfileBinding = {
        sourceResponseIdentity:
          SourceResponseIdentity.getNormalizedR244SourceResponseIdentity(normalizedState),
        matchId: rootConstruction.matchId,
        lastLogId: rootConstruction.lastLogId,
        turnNo: rootConstruction.turnNo,
        actorUnitKey: rootConstruction.actorBattleKey,
        viewerUserId: rootConstruction.viewerUserId,
        actorSide: rootConstruction.viewerSide,
        pageUserId: 'u-1',
        pageUserIdType: 'string',
        actorId: bridge.actorId
      };
      return {
        resourceDescriptorObservations:
          R420.readBoundCurrentViewerSkillResourceDescriptorObservations(
            resolvedDescriptor, ownerProfileBinding, bridge.actorId, 'Heal'
          )
      };
    }
    const legalProvider = CurrentViewerActionProvider.createCurrentViewerNativeLegalActionProvider();
    const legalActions = legalProvider(bridge.roster, bridge.actorId, {
      ...bridge.context,
      gameClientState: payload,
      gameClientNormalizedState: normalizedState,
      gameClientBattleSide: 'ally',
      gameClientActorBattleKey: bridge.actorBattleKey,
      gameClientActorId: bridge.actorId,
      gameClientActorUserId: 'u-1',
      gameClientPageUserId: 'u-1',
      gameClientNativeIdToBattleKey: bridge.nativeIdToBattleKey,
      gameClientIsSoloBattle: true,
      rootConstruction,
      currentViewerSkillDescriptorBinding: descriptorBinding
    });
    assert.equal(legalActions.length, 1,
      'descriptive page mode hints must not remove the independently legal Heal candidate');
    // The normal selector snapshots own actor fields, converts team labels
    // to structural self/opponent sides, and clones both the actor row and
    // candidate. The page-mode sidecar must survive those clones and remain
    // bound to the exact source response.
    const selectorInput = StrategicObservation.buildActorObservableSelectorInput({
      roster: bridge.roster,
      actorId: bridge.actorId,
      legalActions,
      perspectiveSide: 'ally',
      ply: 0
    });
    const selectorCandidate = selectorInput.candidates[0];
    const selectorAllowedModes = StrategicObservation.readCurrentViewerSkillAllowedModes(
      selectorCandidate, selectorInput.observation
    );
    const selectorFeatures = StrategicPolicyRuntime.buildOwnerPrivateActionValueFeatures(
      selectorInput.observation, selectorCandidate
    );
    const resourceDescriptorObservations =
      StrategicObservation.readCurrentViewerSkillResourceDescriptorObservations(
        selectorCandidate, selectorInput.observation
      );
    return {
      payload,
      bridge,
      legalActions,
      observation: selectorInput.observation,
      candidate: selectorCandidate,
      allowedModes: selectorAllowedModes,
      features: selectorFeatures,
      selectorInput,
      selectorCandidate,
      selectorAllowedModes,
      selectorFeatures,
      resourceDescriptorObservations
      };
    };
    if (resourceDescriptor && resourceDescriptor.poisonFreeze === true) {
      const originalFreeze = Object.freeze;
      let poisonedDuringDescriptorRead = false;
      let poisonedFreezeCalls = 0;
      payload.me.skills[0] = new Proxy(skillDescriptor, {
        getOwnPropertyDescriptor(target, property) {
          if (property === 'resource_cost' && !poisonedDuringDescriptorRead) {
            poisonedDuringDescriptorRead = true;
            Object.freeze = function () {
              poisonedFreezeCalls += 1;
              throw new Error('poisoned ambient Object.freeze during R244/R266 descriptor projection');
            };
          }
          return Reflect.getOwnPropertyDescriptor(target, property);
        }
      });
      try {
        return {
          ...runProbe(),
          poisonedDuringDescriptorRead,
          poisonedFreezeCalls
        };
      } finally {
        Object.freeze = originalFreeze;
      }
    }
    return runProbe();
  }

  // R385 already uses these descriptor fields in its existing resource
  // readiness gate. R422 adds the same source-bound values to private ranking
  // features only after Native has produced a legal candidate; it changes no
  // R385 gate or Engine resource-transition arithmetic.
  const zeroCostFalseFullResource = pageAllowedModesFeatureProbe(
    { present: false },
    { values: { resource_cost: 0, requires_full_resource: false } }
  );
  assert.equal(zeroCostFalseFullResource.legalActions.length, 1,
    'resource-descriptor observations must not remove the independently legal Native Heal candidate');
  assert.equal(zeroCostFalseFullResource.legalActions[0].skill.name, 'Heal');
  assert.deepEqual(zeroCostFalseFullResource.resourceDescriptorObservations, {
    bindingStatus: 'bound',
    descriptorResourceCost: { category: 'number_zero', value: 0, sourceState: 'number_zero' },
    requiresFullResource: { category: 'false', value: 0, sourceState: 'boolean_false' }
  }, 'R422 binds exact zero and false wire values separately to the current actor and skill');
  assert.equal(zeroCostFalseFullResource.selectorFeatures.actorPrivateR422_resourceDescriptorBindingBound, 1);
  assert.equal(zeroCostFalseFullResource.selectorFeatures.actorPrivateR422_descriptorResourceCostKnown, 1);
  assert.equal(zeroCostFalseFullResource.selectorFeatures.actorPrivateR422_descriptorResourceCostZero, 1);
  assert.equal(zeroCostFalseFullResource.selectorFeatures.actorPrivateR422_requiresFullResourceFalse, 1);
  assert.equal(zeroCostFalseFullResource.selectorFeatures.actorPrivateR422_requiresFullResourceNumberZero, 0);
  assert.equal(Object.hasOwn(zeroCostFalseFullResource.selectorCandidate, 'resourceDescriptorSourceStates'), false,
    'raw source knownness must stay in the opaque capability, not the public candidate record');

  const numericStringResourceDescriptor = pageAllowedModesFeatureProbe(
    { present: false },
    { values: { resource_cost: '2', requires_full_resource: '0' }, observationOnly: true }
  );
  assert.equal(numericStringResourceDescriptor.resourceDescriptorObservations.descriptorResourceCost.category,
    'numeric_string_positive');
  assert.equal(numericStringResourceDescriptor.resourceDescriptorObservations.requiresFullResource.category,
    'numeric_string_zero');
  const numericStringZeroFullResource = pageAllowedModesFeatureProbe(
    { present: false },
    { values: { resource_cost: 0, requires_full_resource: '0' } }
  );
  assert.equal(numericStringZeroFullResource.resourceDescriptorObservations.descriptorResourceCost.category,
    'number_zero');
  assert.equal(numericStringZeroFullResource.selectorFeatures.actorPrivateR422_descriptorResourceCostKnown, 1);
  assert.equal(numericStringZeroFullResource.resourceDescriptorObservations.requiresFullResource.category,
    'numeric_string_zero');
  assert.equal(numericStringZeroFullResource.selectorFeatures.actorPrivateR422_requiresFullResourceNumericStringZero, 1);

  // A boolean is not a valid numeric resource cost for the maintained
  // Native availability provider. Keep its existing fail-closed rule rather
  // than weakening candidate generation just to feed the observational model.
  assert.throws(
    () => pageAllowedModesFeatureProbe(
      { present: false },
      { values: { resource_cost: false, requires_full_resource: '1' } }
    ),
    error => error && error.code === 'R385_AVAILABILITY_NUMERIC_FIELD_INVALID'
      && error.field === 'resource_cost',
    'boolean false must not be coerced to numeric zero or admit a Native candidate'
  );

  const numericStringOneFullResource = pageAllowedModesFeatureProbe(
    { present: false },
    { values: { resource_cost: 0, requires_full_resource: '1' }, observationOnly: true }
  );
  assert.equal(numericStringOneFullResource.resourceDescriptorObservations.requiresFullResource.category,
    'numeric_string_one');

  const falseCostObservation = pageAllowedModesFeatureProbe(
    { present: false },
    { values: { resource_cost: false, requires_full_resource: '1' }, observationOnly: true }
  );
  assert.equal(falseCostObservation.resourceDescriptorObservations.descriptorResourceCost.category, 'false');
  assert.equal(falseCostObservation.resourceDescriptorObservations.requiresFullResource.category,
    'numeric_string_one');

  const nullResourceDescriptor = pageAllowedModesFeatureProbe(
    { present: false },
    { values: { resource_cost: null, requires_full_resource: null }, observationOnly: true }
  );
  assert.equal(nullResourceDescriptor.resourceDescriptorObservations.descriptorResourceCost.category, 'null');
  assert.equal(nullResourceDescriptor.resourceDescriptorObservations.requiresFullResource.category, 'null');

  const emptyResourceDescriptor = pageAllowedModesFeatureProbe(
    { present: false },
    { values: { resource_cost: '', requires_full_resource: '' }, observationOnly: true }
  );
  assert.equal(emptyResourceDescriptor.resourceDescriptorObservations.descriptorResourceCost.category, 'empty_string');
  assert.equal(emptyResourceDescriptor.resourceDescriptorObservations.requiresFullResource.category, 'empty_string');

  const missingResourceDescriptor = pageAllowedModesFeatureProbe(
    { present: false }, { observationOnly: true }
  );
  assert.equal(missingResourceDescriptor.resourceDescriptorObservations.descriptorResourceCost.category,
    'missing');
  assert.equal(missingResourceDescriptor.resourceDescriptorObservations.requiresFullResource.category,
    'missing');


  const undefinedResourceDescriptor = pageAllowedModesFeatureProbe(
    { present: false },
    { values: { resource_cost: undefined, requires_full_resource: undefined }, observationOnly: true }
  );
  assert.equal(undefinedResourceDescriptor.resourceDescriptorObservations.descriptorResourceCost.category,
    'malformed');
  assert.equal(undefinedResourceDescriptor.resourceDescriptorObservations.requiresFullResource.category,
    'malformed');


  const inheritedResourceRaw = Object.create({
    resource_cost: 1,
    requires_full_resource: true
  });
  Object.defineProperties(inheritedResourceRaw, {
    id: { value: 'skill-heal', enumerable: true },
    name: { value: 'Heal', enumerable: true }
  });
  const inheritedResourceMetadata = R420.normalizeDescriptorMetadata(inheritedResourceRaw, 0);
  const inheritedResourceSourceStates =
    Object.getOwnPropertyDescriptor(inheritedResourceMetadata, 'resourceDescriptorSourceStates').value;
  assert.equal(inheritedResourceSourceStates.descriptorResourceCost, 'inherited');
  assert.equal(inheritedResourceSourceStates.requiresFullResource, 'inherited',
    'R420 records inherited fields while the R244 adapter rejects them before a Native candidate can exist');


  const nonEnumerableResourceDescriptor = pageAllowedModesFeatureProbe(
    { present: false },
    {
      values: { resource_cost: 0, requires_full_resource: false },
      nonEnumerableFields: ['resource_cost', 'requires_full_resource'],
      observationOnly: true
    }
  );
  assert.equal(nonEnumerableResourceDescriptor.resourceDescriptorObservations.descriptorResourceCost.category,
    'non_enumerable');
  assert.equal(nonEnumerableResourceDescriptor.resourceDescriptorObservations.requiresFullResource.category,
    'non_enumerable');

  const multipleAliasResourceDescriptor = pageAllowedModesFeatureProbe(
    { present: false },
    {
      values: { resource_cost: 0, resCost: 0, requires_full_resource: false, full: false }
    }
  );
  assert.equal(multipleAliasResourceDescriptor.resourceDescriptorObservations.descriptorResourceCost.category,
    'multiple_aliases');
  assert.equal(multipleAliasResourceDescriptor.resourceDescriptorObservations.requiresFullResource.category,
    'multiple_aliases');
  assert.equal(multipleAliasResourceDescriptor.selectorFeatures.actorPrivateR422_descriptorResourceCostMultipleAliases, 1);
  assert.equal(multipleAliasResourceDescriptor.selectorFeatures.actorPrivateR422_requiresFullResourceMultipleAliases, 1);

  const staleResourceDescriptorFeatures = StrategicPolicyRuntime.buildOwnerPrivateActionValueFeatures(
    multipleAliasResourceDescriptor.selectorInput.observation,
    zeroCostFalseFullResource.selectorCandidate
  );
  assert.equal(staleResourceDescriptorFeatures.actorPrivateR422_resourceDescriptorBindingStale, 1);
  assert.equal(staleResourceDescriptorFeatures.actorPrivateR422_descriptorResourceCostKnown, 0);
  assert.equal(staleResourceDescriptorFeatures.actorPrivateR422_requiresFullResourceFalse, 0,
    'resource descriptor observations from another GET response must not cross actor-response identity');

  let r422ResourceCostGetterCalls = 0;
  const accessorResourceDescriptor = {};
  Object.defineProperty(accessorResourceDescriptor, 'resource_cost', {
    configurable: true, enumerable: true,
    get() { r422ResourceCostGetterCalls += 1; return 0; }
  });
  assert.throws(
    () => R420.normalizeDescriptorMetadata(accessorResourceDescriptor, 0),
    error => error && error.code === 'R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID'
  );
  assert.equal(r422ResourceCostGetterCalls, 0,
    'R422 resource descriptor accessors are rejected without invoking their getters');

  // A page-owned descriptor Proxy may replace the ambient Object.freeze while
  // R420 inspects its own-data fields. Descriptor snapshots must use the
  // module-captured freeze intrinsic after that hostile callback.
  const r422OriginalObjectFreeze = Object.freeze;
  let r422PoisonedDuringDescriptorRead = false;
  let r422PoisonedFreezeCalls = 0;
  let r422PoisonedMetadata = null;
  let r422DescriptorFreezeFailure = null;
  const r422HostileFreezeSource = new Proxy({
    resource_cost: 0,
    requires_full_resource: false
  }, {
    getOwnPropertyDescriptor(target, property) {
      if (property === 'resource_cost' && !r422PoisonedDuringDescriptorRead) {
        r422PoisonedDuringDescriptorRead = true;
        Object.freeze = function () {
          r422PoisonedFreezeCalls += 1;
          throw new Error('poisoned ambient Object.freeze during R420 descriptor snapshot');
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, property);
    }
  });
  try {
    r422PoisonedMetadata = R420.normalizeDescriptorMetadata(r422HostileFreezeSource, 0);
  } catch (error) {
    r422DescriptorFreezeFailure = error;
  } finally {
    Object.freeze = r422OriginalObjectFreeze;
  }
  assert.equal(r422PoisonedDuringDescriptorRead, true,
    'the descriptor fixture must replace ambient freeze from inside its own-data inspection trap');
  assert.equal(r422PoisonedFreezeCalls, 0,
    'R420 must not dispatch any descriptor snapshot freeze through the poisoned ambient global');
  assert.equal(r422DescriptorFreezeFailure, null,
    'the module-captured freeze intrinsic must allow a supported descriptor snapshot to complete');
  const r422ResourceSidecarDescriptor = Object.getOwnPropertyDescriptor(
    r422PoisonedMetadata, 'resourceDescriptorSourceStates'
  );
  assert.ok(r422ResourceSidecarDescriptor && Object.isFrozen(r422ResourceSidecarDescriptor.value));
  assert.equal(r422PoisonedMetadata.descriptorResourceCost, 0);
  assert.equal(r422PoisonedMetadata.requiresFullResource, false);

  const resourceDescriptorFreezePoisonProbe = pageAllowedModesFeatureProbe(
    { present: false },
    { values: { resource_cost: 0, requires_full_resource: false }, poisonFreeze: true }
  );
  assert.equal(resourceDescriptorFreezePoisonProbe.poisonedDuringDescriptorRead, true,
    'the end-to-end current-viewer fixture must poison ambient freeze during the resource descriptor read');
  assert.equal(resourceDescriptorFreezePoisonProbe.poisonedFreezeCalls, 0,
    'captured R420/R244/R266 freeze intrinsics must carry the resource descriptor through the private feature consumer');
  assert.equal(resourceDescriptorFreezePoisonProbe.legalActions.length, 1,
    'hostile descriptor callbacks must not change the independently supplied Native legal candidate');
  assert.equal(resourceDescriptorFreezePoisonProbe.selectorFeatures.actorPrivateR422_resourceDescriptorBindingBound, 1);

  const teamOnlyPageMode = pageAllowedModesFeatureProbe({
    present: true,
    value: ['team']
  });
  assert.deepEqual(teamOnlyPageMode.allowedModes, {
    bindingStatus: 'bound',
    category: 'known',
    includesSolo: false,
    includesTeam: true,
    includesOther: false,
    valueCount: 1
  }, 'R422 preserves a source-bound page mode list as a bounded observation');
  assert.equal(Object.isFrozen(teamOnlyPageMode.allowedModes), true,
    'the bound page-mode observation cannot be mutated after source-response validation');
  assert.equal(teamOnlyPageMode.features.actorPrivateR422_pageAllowedModesBindingBound, 1);
  assert.equal(teamOnlyPageMode.features.actorPrivateR422_pageAllowedModesKnown, 1);
  assert.equal(teamOnlyPageMode.features.actorPrivateR422_pageAllowedModesIncludesTeam, 1);
  assert.equal(teamOnlyPageMode.features.actorPrivateR422_pageAllowedModesRosterModeSolo, 1);
  assert.equal(teamOnlyPageMode.features.actorPrivateR422_pageAllowedModesMatchesRosterMode, 0);
  assert.equal(teamOnlyPageMode.features.actorPrivateR422_pageAllowedModesNotListedForRosterMode, 1,
    'a contradictory team-only page hint is visible to the model without blocking the current solo candidate');
  assert.equal(teamOnlyPageMode.legalActions[0].skill.name, 'Heal');
  assert.deepEqual(teamOnlyPageMode.selectorAllowedModes, teamOnlyPageMode.allowedModes,
    'R266 selector cloning must retain the same response-bound page mode observation');
  assert.equal(teamOnlyPageMode.selectorFeatures.actorPrivateR422_pageAllowedModesNotListedForRosterMode, 1,
    'the cloned selector candidate must deliver the bound descriptor feature to the model');
  assert.equal(Object.hasOwn(teamOnlyPageMode.selectorCandidate, 'allowedModesSourceState'), false,
    'page-mode source knownness must remain in its opaque sidecar, not the public action record');
  const soloPageModes = pageAllowedModesFeatureProbe({
    present: true,
    value: ['solo']
  });
  assert.equal(soloPageModes.features.actorPrivateR422_pageAllowedModesMatchesRosterMode, 1,
    'an exact same-response solo hint is exposed as matching the independently derived 1v1 roster shape');
  assert.equal(soloPageModes.features.actorPrivateR422_pageAllowedModesNotListedForRosterMode, 0);


  const emptyPageModes = pageAllowedModesFeatureProbe({ present: true, value: [] });
  assert.equal(emptyPageModes.allowedModes.category, 'empty',
    'an explicitly empty allowed_modes list remains distinct from a missing member');
  assert.equal(emptyPageModes.features.actorPrivateR422_pageAllowedModesEmpty, 1);
  assert.equal(emptyPageModes.features.actorPrivateR422_pageAllowedModesMissing, 0);

  const nullPageModes = pageAllowedModesFeatureProbe({ present: true, value: null });
  assert.equal(nullPageModes.allowedModes.category, 'null',
    'explicit null remains distinct from missing and exact-empty');
  assert.equal(nullPageModes.features.actorPrivateR422_pageAllowedModesNull, 1);

  const missingPageModes = pageAllowedModesFeatureProbe({ present: false });
  assert.equal(missingPageModes.allowedModes.category, 'missing',
    'an absent mode descriptor remains explicit missing evidence');
  assert.equal(missingPageModes.features.actorPrivateR422_pageAllowedModesMissing, 1);


  const inheritedPageModes = pageAllowedModesFeatureProbe({
    inherited: true,
    value: ['solo']
  });
  assert.equal(inheritedPageModes.allowedModes.category, 'inherited',
    'an inherited mode hint is not promoted as a same-response own data observation');
  assert.equal(inheritedPageModes.features.actorPrivateR422_pageAllowedModesInherited, 1);
  assert.equal(inheritedPageModes.features.actorPrivateR422_pageAllowedModesMissing, 0);

  const nonEnumerablePageModes = pageAllowedModesFeatureProbe({
    nonEnumerable: true,
    value: ['solo']
  });
  assert.equal(nonEnumerablePageModes.allowedModes.category, 'non_enumerable',
    'a non-enumerable descriptor is distinct from a missing JSON response member');
  assert.equal(nonEnumerablePageModes.features.actorPrivateR422_pageAllowedModesNonEnumerable, 1);

  const otherPageModes = pageAllowedModesFeatureProbe({
    present: true,
    value: ['guild_raid']
  });
  assert.equal(otherPageModes.allowedModes.category, 'known');
  assert.equal(otherPageModes.allowedModes.includesOther, true,
    'unrecognized page mode labels remain descriptive instead of being normalized into solo/team');
  assert.equal(otherPageModes.features.actorPrivateR422_pageAllowedModesIncludesOther, 1);

  const duplicateModeAliases = pageAllowedModesFeatureProbe({
    present: true,
    value: ['solo'],
    alsoModes: ['team']
  });
  assert.equal(duplicateModeAliases.allowedModes.category, 'multiple_aliases',
    'simultaneous allowed_modes and modes aliases do not select one silently');
  assert.equal(duplicateModeAliases.features.actorPrivateR422_pageAllowedModesMultipleAliases, 1);

  const staleModeObservation = StrategicObservation.readCurrentViewerSkillAllowedModes(
    teamOnlyPageMode.candidate, missingPageModes.observation
  );
  assert.equal(staleModeObservation.bindingStatus, 'stale',
    'a descriptor sidecar from an earlier GET response must not cross into the next actor observation');
  const staleSelectorFeatures = StrategicPolicyRuntime.buildOwnerPrivateActionValueFeatures(
    missingPageModes.selectorInput.observation, teamOnlyPageMode.selectorCandidate
  );
  assert.equal(staleSelectorFeatures.actorPrivateR422_pageAllowedModesBindingStale, 1,
    'selector-cloned mode evidence must also fail closed across response identities');
  assert.equal(staleSelectorFeatures.actorPrivateR422_pageAllowedModesUninspectable, 1);
  assert.equal(staleSelectorFeatures.actorPrivateR422_pageAllowedModesNotListedForRosterMode, 0,
    'stale mode hints must not be compared with current roster mode');

  assert.equal(StrategicPolicyRuntime.OWNER_PRIVATE_ACTION_FEATURE_SCHEMA,
    'veyra.owner_private_action_features.r244.v8');
  for (const featureName of [
    'actorPrivateR422_pageAllowedModesIncludesSolo',
    'actorPrivateR422_pageAllowedModesIncludesTeam',
    'actorPrivateR422_pageAllowedModesMatchesRosterMode',
    'actorPrivateR422_pageAllowedModesNotListedForRosterMode',
    'actorPrivateR422_pageAllowedModesInherited',
    'actorPrivateR422_pageAllowedModesNonEnumerable'
  ]) {
    assert.ok(StrategicPolicyRuntime.OWNER_PRIVATE_ACTION_FEATURE_NAMES.includes(featureName),
      'the owner-private feature inventory must register ' + featureName);
  }

  // The live selector must preserve the candidate but withhold a choice:
  // neither the native Heal resolver nor a value-model feature callback may
  // evaluate an HP delta using an invented multiplier.
  let healResolverCalls = 0;
  const healDecision = StrategicPolicyRuntime.chooseMechanicsMove({
    state: { combatants: currentGetHealBridge.roster },
    actorId: currentGetHealBridge.actorId,
    legalActions: currentViewerLegalActions,
    actionResolvers: { Heal: () => { healResolverCalls += 1; throw new Error('unresolved Heal must not be simulated'); } },
    luckSamples: 0
  });
  assert.equal(healDecision.selectionStatus, 'abstain_unresolved_action_outcomes');
  assert.equal(healDecision.chosenAction, null);
  assert.equal(healDecision.chosenScore, null);
  assert.equal(healDecision.rankedActions.length, 1);
  assert.equal(healDecision.rankedActions[0].decisionScore, null);
  assert.equal(healDecision.rankedActions[0].decisionBasis, 'unresolved_action_outcome');
  assert.deepEqual(healDecision.selectionBlockers[0].unresolvedInputs,
    currentViewerHealAction.outcomeUnresolvedInputs);
  assert.equal(healResolverCalls, 0,
    'strategy must not call the maintained Heal resolver without its source-backed pre-Poison multiplier');

  // Exercise the same candidate and abstention through the one-turn transport.
  // Candidate completeness is still visible, but the transport returns before
  // fingerprint/submission, even if a submit seam is supplied by the caller.
  let healSubmitCalls = 0;
  const healTransportResult = await actionTransport.runGameClientEngineTurn({
    payload: currentGetHealPayload,
    pageUserId: 'u-1',
    myBattleSide: 'ally',
    matchId: 7001,
    lastLogId: 12,
    sinceLogId: 12,
    expectedTurnNo: currentGetHealState.match.turnNo,
    engineInputProvider: ({ payload, pageUserId, myBattleSide }) =>
      gameClientState.buildGameClientNativeEngineInput({ payload, pageUserId, myBattleSide }),
    legalActionsProvider(roster, actorId, context) {
      return currentViewerLegalProvider(roster, actorId, context);
    },
    chooseMove: input => StrategicPolicyRuntime.chooseMechanicsMove({ ...input, luckSamples: 0 }),
    transport: {
      async submit() {
        healSubmitCalls += 1;
        throw new Error('unresolved Heal outcome must be withheld before submit()');
      }
    }
  });
  assert.equal(healTransportResult.status, 'shadow_only');
  assert.equal(healTransportResult.legalActionCount, 1);
  assert.equal(healTransportResult.candidateSetCoverage?.status, 'complete_for_current_viewer_inventory');
  assert.equal(healTransportResult.selectionStatus, 'abstain_unresolved_action_outcomes');
  assert.equal(healTransportResult.chosenAction, null);
  assert.equal(healTransportResult.submission.requestSent, false);
  assert.equal(healTransportResult.submission.status, 'disabled');
  assert.equal(healSubmitCalls, 0);

  // Exercise the evidence-only Heal outcome gap through the full current-viewer
  // Native catalog and R250 transport. The numeric multiplier, completeness and
  // pre-Poison stage are supplied by this synthetic envelope seam; source
  // evidence is blank, so the legal Heal candidate is retained without an
  // outcome. Slash remains a valid independent sibling.
  const evidenceOnlyPayload = structuredClone(currentGetHealPayload);
  const nativeEvidenceOnlyEnvelopeProvider = ActionEnvelope.createCurrentViewerActionEnvelopeProvider();
  // Keep the custom envelope in the lower-level Native factory used by
  // synthetic transport fixtures. The public current-viewer factory owns its
  // availability/target/envelope composition and must not accept overrides.
  const evidenceOnlyCurrentViewerLegalProvider = NativeActionCatalog.createNativeLegalActionProvider({
    availabilityProvider: R385.createCurrentViewerAvailabilityEvidenceProviderR385(),
    targetProvider: R423.createCurrentViewerR244TargetProviderR423({
      normalizeGameClientBattleState: gameClientState.normalizeGameClientBattleState,
      readNormalizedSourceFieldState: gameClientState.readNormalizedR244SourceFieldState,
      resolveCurrentViewerSkillDescriptorBinding: R420.resolveCurrentViewerSkillDescriptorBinding
    }),
    actionEnvelopeProvider(args) {
      if (args.skill.name !== 'Heal') return nativeEvidenceOnlyEnvelopeProvider(args);
      return nativeEvidenceOnlyEnvelopeProvider({
        ...args,
        actor: {
          ...args.actor,
          healMultiplier: 1.25,
          healMultiplierComplete: true,
          healMultiplierStage: 'pre_poison',
          healMultiplierEvidence: '   '
        }
      });
    },
    runtimeSkillInventoryProvider: gameClientState.createGameClientRuntimeSkillInventoryProvider(),
    runtimeSkillInventoryProviderId: CurrentViewerActionProvider.providerId,
    runtimeSkillInventoryProviderConfigHash: CurrentViewerActionProvider.providerConfigSha256,
    requireRuntimeSkillInventory: true,
    requireDecisionBindingEcho: true,
    unresolvedAvailabilityPolicy: 'exclude_skill'
  });
  let evidenceOnlyNativeCandidates = null;
  let evidenceOnlySubmitCalls = 0;
  const evidenceOnlyTransportResult = await actionTransport.runGameClientEngineTurn({
    payload: evidenceOnlyPayload,
    pageUserId: 'u-1',
    myBattleSide: 'ally',
    matchId: 7001,
    lastLogId: 12,
    sinceLogId: 12,
    expectedTurnNo: currentGetHealState.match.turnNo,
    engineInputProvider: ({ payload, pageUserId, myBattleSide }) =>
      gameClientState.buildGameClientNativeEngineInput({ payload, pageUserId, myBattleSide }),
    legalActionsProvider(roster, actorId, context) {
      evidenceOnlyNativeCandidates = evidenceOnlyCurrentViewerLegalProvider(roster, actorId, context);
      return evidenceOnlyNativeCandidates;
    },
    chooseMove: input => StrategicPolicyRuntime.chooseMechanicsMove({ ...input, luckSamples: 0 }),
    transport: {
      async submit() {
        evidenceOnlySubmitCalls += 1;
        throw new Error('source-evidence-only Heal outcome must be withheld before submit()');
      }
    }
  });
  const evidenceOnlyHealCandidates = evidenceOnlyNativeCandidates
    .filter(action => action.skill.name === 'Heal');
  const evidenceOnlyHealDisposition = evidenceOnlyNativeCandidates._nativeDecisionMetadata
    .skillDispositionReport.find(row => row.skillName === 'Heal');
  assert.equal(evidenceOnlyNativeCandidates.length, 1,
    'the independently legal current-viewer self-Heal candidate remains in the native candidate set');
  assert.equal(evidenceOnlyHealCandidates.length, 1,
    'the current-viewer self-target descriptor yields one Heal candidate');
  assert.equal(String(evidenceOnlyHealCandidates[0].targetId), String(currentGetHealActor.id),
    'the evidence-only case retains the independently verified current-viewer self-target');
  assert.deepEqual(evidenceOnlyHealCandidates[0].outcomeUnresolvedInputs, [
    'healMultiplierSourceEvidence'
  ]);
  assert.equal(evidenceOnlyHealCandidates[0].outcomeStatus, 'unresolved');
  assert.equal(evidenceOnlyHealDisposition.status, 'legal_candidates_outcome_unresolved');
  assert.deepEqual(evidenceOnlyHealDisposition.outcomeUnresolvedInputs, [
    'healMultiplierSourceEvidence'
  ]);
  assert.deepEqual(evidenceOnlyHealDisposition.envelopeRejections, []);
  assert.equal(evidenceOnlyTransportResult.status, 'shadow_only');
  assert.equal(evidenceOnlyTransportResult.legalActionCount, 1);
  assert.equal(evidenceOnlyTransportResult.selectionStatus, 'abstain_unresolved_action_outcomes');
  assert.equal(evidenceOnlyTransportResult.chosenAction, null);
  assert.equal(evidenceOnlyTransportResult.submission.requestSent, false);
  assert.equal(evidenceOnlySubmitCalls, 0,
    'the transport must not submit while the current-viewer Heal outcome is unresolved');

  // R553 must retain the exhaustive ally_alive Heal partition, not merely
  // the self-target special case above. A second, independently legal attack
  // makes the policy prove that an unresolved Heal outcome blocks selection
  // globally rather than silently choosing the best-scored sibling.
  {
    const payload = battlePayload();
    const allies = {};
    const enemies = {};
    for (let slot = 1; slot <= 5; slot += 1) {
      const actor = slot === 1;
      allies[String(slot)] = {
        key: 'ally:' + slot,
        ...(actor ? { user_id: 'u-1' } : {}),
        alive: true,
        hp: actor ? 100 : 35 + slot,
        hp_max: 100,
        role: actor ? 'Cleric' : 'Warrior',
        advanced_class_name: actor ? 'Cleric' : 'Warrior',
        ...(actor ? { tokens: 40, tokens_max: 40, advanced_resource: 0,
          advanced_resource_max: 100, advanced_resource_name: 'Grace' } : {})
      };
      enemies[String(slot)] = {
        key: 'enemy:' + slot,
        alive: true,
        hp: 100,
        hp_max: 100,
        role: 'Warrior',
        advanced_class_name: 'Warrior'
      };
    }
    payload.me = {
      ...payload.me,
      user_id: 'u-1',
      in_match: true,
      alive: true,
      tokens: 40,
      advanced_resource: 0,
      advanced_resource_max: 100,
      skills: [
        { id: 'live-heal-5v5', name: 'Heal', target: 'ally_alive', cost: 5,
          resource_cost: 0, requires_full_resource: 0 },
        { id: 'live-slash-5v5', name: 'Slash', target: 'enemy', cost: 0,
          resource_cost: 0, requires_full_resource: 0 }
      ]
    };
    payload.turn = { user_id: 'u-1', side: 'ally', key: 'ally:1' };
    payload.teams = {
      ally: { players_by_num: allies },
      enemy: { players_by_num: enemies }
    };

    const state = gameClientState.normalizeGameClientBattleState(payload, {
      pageUserId: 'u-1', myBattleSide: 'ally'
    });
    const root = {
      matchId: state.match.matchId,
      lastLogId: state.stream.lastLogId,
      turnNo: state.match.turnNo,
      actorBattleKey: state.turn.key,
      viewerUserId: state.me.userId,
      viewerSide: state.turn.side
    };
    const bridge = gameClientState.buildGameClientNativeEngineInput({
      payload, pageUserId: 'u-1', myBattleSide: 'ally'
    });
    const descriptorBinding = R420.createCurrentViewerSkillDescriptorBinding({
      ...root,
      pageUserId: 'u-1',
      pageUserIdType: state.decision.pageUserIdType,
      skills: state.me.skills
    });
    const legalProvider = CurrentViewerActionProvider.createCurrentViewerNativeLegalActionProvider();
    const legalActions = legalProvider(bridge.roster, bridge.actorId, {
      ...bridge.context,
      mode: 'team',
      gameClientState: payload,
      gameClientBattleSide: 'ally',
      gameClientActorBattleKey: bridge.actorBattleKey,
      gameClientActorId: bridge.actorId,
      gameClientActorUserId: 'u-1',
      gameClientPageUserId: 'u-1',
      gameClientNativeIdToBattleKey: bridge.nativeIdToBattleKey,
      gameClientIsSoloBattle: false,
      rootConstruction: root,
      currentViewerSkillDescriptorBinding: descriptorBinding
    });

    const healActions = legalActions.filter(action => action.skill?.name === 'Heal');
    const slashActions = legalActions.filter(action => action.skill?.name === 'Slash');
    const expectedLivingAllyIds = Object.entries(bridge.nativeIdToBattleKey)
      .filter(([, battleKey]) => /^ally:[1-5]$/.test(battleKey))
      .map(([nativeId]) => nativeId).sort();
    assert.equal(expectedLivingAllyIds.length, 5);
    assert.equal(healActions.length, 5,
      'every living same-side recipient, including the acting Cleric, remains a legal Heal candidate');
    assert.deepEqual(healActions.map(action => String(action.targetId)).sort(), expectedLivingAllyIds,
      'the complete Heal candidate set must equal the five-member living ally partition exactly');
    assert.equal(healActions.every(action => action.outcomeStatus === 'unresolved'
      && action.outcomeReasonCode === 'heal_multiplier_incomplete'
      && !Object.hasOwn(action, 'healMultiplier')), true,
    'all legal Heal recipients remain explicitly unrankable without a source-backed multiplier');
    const healCoverage = legalActions._nativeDecisionMetadata.skillDispositionReport
      .find(row => row.skillName === 'Heal');
    assert.equal(healCoverage.status, 'legal_candidates_outcome_unresolved');
    assert.equal(healCoverage.legalActionCount, 5);
    assert.equal(healCoverage.targetCandidateCount, 5);
    assert.deepEqual(healCoverage.envelopeRejections, [],
      'outcome uncertainty must not be misreported as target or legality rejection');
    assert.equal(slashActions.length, 5,
      'the same current-viewer inventory retains the independently legal enemy Slash partition');

    // The R244 current-viewer adapter deliberately does not synthesize
    // attack-stat/Chaos channels. Supply numeric test-only Engine fields below,
    // but retain the adapter's absent combat-stat source tags: the Slash
    // candidate must therefore remain unresolved rather than treating those
    // synthetic numbers as source evidence or candidate-evidence data.
    const strategyRoster = bridge.roster.map(unit => {
      // Synthetic operands are not source observations. Preserve unrelated
      // R244 sidecars, but keep these synthetic mechanic fields unobserved.
      const sourceFieldStates = { ...(unit.sourceFieldStates || {}) };
      for (const field of [
        'chaosMarks', 'stunTurns', 'burnTurns',
        'burnDamagePenaltyActive', 'burnActionPending'
      ]) delete sourceFieldStates[field];
      return {
        ...unit,
        sourceFieldStates,
        shield: Number.isFinite(unit.shield) ? unit.shield : 0,
        resource: Number.isFinite(unit.resource) ? unit.resource : 0,
        chaosMarks: 0,
        stunTurns: 0,
        burnTurns: 0,
        burnDamagePenaltyActive: false,
        burnActionPending: false,
        attackCore: 100,
        attackEquipment: 0,
        petAttackContribution: 0,
        defenseCore: 100,
        defenseEquipment: 0,
        petDefenseContribution: 0,
        petDefenseRaw: 0,
        critChance: 0,
        retaliationCritChance: 0,
        evadeChance: 0
      };
    });
    let unresolvedHealResolverCalls = 0;
    const mixedDecision = StrategicPolicyRuntime.chooseMechanicsMove({
      state: { combatants: strategyRoster },
      actorId: bridge.actorId,
      legalActions,
      actionResolvers: {
        Heal: () => {
          unresolvedHealResolverCalls += 1;
          throw new Error('an unresolved Heal outcome must never be simulated');
        }
      },
      luckSamples: 0
    });
    assert.equal(mixedDecision.selectionStatus, 'abstain_unresolved_action_outcomes',
      'any legal unresolved Heal outcome withholds global action selection');
    assert.equal(mixedDecision.chosenAction, null);
    assert.equal(mixedDecision.chosenScore, null);
    assert.equal(mixedDecision.rankedActions.length, legalActions.length);
    const rankedHeal = mixedDecision.rankedActions.filter(row => row.action.skill.name === 'Heal');
    const rankedSlash = mixedDecision.rankedActions.filter(row => row.action.skill.name === 'Slash');
    assert.equal(rankedHeal.length, 5);
    assert.equal(rankedHeal.every(row => row.decisionScore === null
      && row.decisionBasis === 'unresolved_action_outcome'), true);
    assert.equal(rankedSlash.length, 5);
    assert.equal(strategyRoster.every(unit =>
      ['chaosMarks', 'stunTurns', 'burnTurns', 'burnDamagePenaltyActive', 'burnActionPending']
        .every(field => Object.hasOwn(unit, field))
        && ['chaosMarks', 'stunTurns', 'burnTurns', 'burnDamagePenaltyActive', 'burnActionPending']
          .every(field => !Object.hasOwn(unit.sourceFieldStates, field))), true,
      'synthetic policy inputs are explicit and are not mislabeled as R244 source observations');
    assert.equal(rankedSlash.every(row => row.decisionScore === null
      && row.decisionBasis === 'unresolved_action_outcome'
      && row.deterministic.reasonCode === 'current_viewer_combat_stat_channels_unknown'), true,
      'legal Slash candidates remain visible but unresolved when synthetic combat values lack R244 source-knownness; '
      + JSON.stringify({
        selectionStatus: mixedDecision.selectionStatus,
        blockers: mixedDecision.selectionBlockers,
        slashRows: rankedSlash.map(row => ({
          decisionScore: row.decisionScore,
          decisionBasis: row.decisionBasis,
          inputValidation: row.inputValidation,
          deterministic: row.deterministic
        })),
        mechanicState: strategyRoster.map(unit => ({
          id: unit.id,
          values: ['chaosMarks', 'stunTurns', 'burnTurns', 'burnDamagePenaltyActive', 'burnActionPending']
            .map(field => [field, unit[field], unit.sourceFieldStates?.[field]])
        }))
      }));
    assert.equal(mixedDecision.selectionBlockers.filter(row => row.skillName === 'Heal').length, 5,
      'all five unresolved Heal outcomes remain explicit global-selection blockers');
    const slashCombatStatBlockers = mixedDecision.selectionBlockers.filter(row =>
      row.skillName === 'Slash' && row.reasonCode === 'current_viewer_combat_stat_channels_unknown');
    assert.equal(slashCombatStatBlockers.length, 5,
      'every legal Slash target retains its own missing source-backed attack/defense channel blocker');
    assert.ok(slashCombatStatBlockers.every(row =>
      row.unresolvedInputs.includes('attacker.attackCore')
      && row.unresolvedInputs.includes('defender.defenseCore')),
      'the source-knownness blocker identifies both actor and target stat channels');
    assert.equal(unresolvedHealResolverCalls, 0);

    // Evidence alone can be missing even when the numeric multiplier,
    // completeness flag and pre-Poison stage are present. The Native catalog
    // must retain the complete legal Heal recipient set, identify only this
    // missing source-evidence input, preserve Slash legality, and abstain
    // before any Heal resolution or submit. These values are synthetic test
    // operands; they are not source observations or a R509 evidence receipt.
    const evidenceOnlyRoster = bridge.roster.map(unit => ({ ...unit }));
    const evidenceOnlyActor = evidenceOnlyRoster.find(unit =>
      String(unit.id) === String(bridge.actorId));
    assert.ok(evidenceOnlyActor);
    Object.assign(evidenceOnlyActor, {
      healMultiplier: 1.25,
      healMultiplierComplete: true,
      healMultiplierStage: 'pre_poison',
      healMultiplierEvidence: '   '
    });
    const evidenceOnlyContext = {
      ...bridge.context,
      mode: 'team',
      gameClientState: payload,
      gameClientBattleSide: 'ally',
      gameClientActorBattleKey: bridge.actorBattleKey,
      gameClientActorId: bridge.actorId,
      gameClientActorUserId: 'u-1',
      gameClientPageUserId: 'u-1',
      gameClientNativeIdToBattleKey: bridge.nativeIdToBattleKey,
      gameClientIsSoloBattle: false,
      rootConstruction: root,
      currentViewerSkillDescriptorBinding: descriptorBinding
    };
    const evidenceOnlyActions = legalProvider(
      evidenceOnlyRoster, bridge.actorId, evidenceOnlyContext
    );
    const evidenceOnlyHeal = evidenceOnlyActions.filter(action => action.skill?.name === 'Heal');
    const evidenceOnlySlash = evidenceOnlyActions.filter(action => action.skill?.name === 'Slash');
    assert.equal(evidenceOnlyHeal.length, 5,
      'missing Heal source evidence must not erase the exhaustive living-ally recipient set');
    assert.ok(evidenceOnlyHeal.every(action =>
      action.outcomeStatus === 'unresolved'
        && action.outcomeReasonCode === 'heal_multiplier_incomplete'
        && !Object.hasOwn(action, 'healMultiplier')
        && JSON.stringify(action.outcomeUnresolvedInputs) === JSON.stringify(['healMultiplierSourceEvidence'])
    ), 'source evidence alone must be the sole unresolved Heal outcome input');
    assert.equal(evidenceOnlySlash.length, 5,
      'an evidence-only Heal outcome gap must preserve all independently legal Slash candidates');
    const evidenceOnlyDisposition = evidenceOnlyActions._nativeDecisionMetadata
      .skillDispositionReport.find(row => row.skillName === 'Heal');
    assert.equal(evidenceOnlyDisposition.status, 'legal_candidates_outcome_unresolved');
    assert.equal(evidenceOnlyDisposition.legalActionCount, 5);
    assert.equal(evidenceOnlyDisposition.targetCandidateCount, 5);
    assert.deepEqual(evidenceOnlyDisposition.outcomeUnresolvedInputs, ['healMultiplierSourceEvidence']);
    assert.deepEqual(evidenceOnlyDisposition.envelopeRejections, []);

    const evidenceOnlyStrategyRoster = evidenceOnlyRoster.map(unit => ({
      ...unit,
      shield: Number.isFinite(unit.shield) ? unit.shield : 0,
      resource: Number.isFinite(unit.resource) ? unit.resource : 0,
      chaosMarks: 0,
      attackCore: 100,
      attackEquipment: 0,
      petAttackContribution: 0,
      defenseCore: 100,
      defenseEquipment: 0,
      petDefenseContribution: 0,
      petDefenseRaw: 0,
      critChance: 0,
      retaliationCritChance: 0,
      evadeChance: 0
    }));
    let evidenceOnlyResolverCalls = 0;
    const evidenceOnlyDecision = StrategicPolicyRuntime.chooseMechanicsMove({
      state: { combatants: evidenceOnlyStrategyRoster },
      actorId: bridge.actorId,
      legalActions: evidenceOnlyActions,
      actionResolvers: {
        Heal: () => {
          evidenceOnlyResolverCalls += 1;
          throw new Error('evidence-only unresolved Heal must not be simulated');
        }
      },
      luckSamples: 0
    });
    assert.equal(evidenceOnlyDecision.selectionStatus, 'abstain_unresolved_action_outcomes');
    assert.equal(evidenceOnlyDecision.chosenAction, null);
    assert.equal(evidenceOnlyDecision.chosenScore, null);
    assert.equal(evidenceOnlyDecision.rankedActions.length, evidenceOnlyActions.length);
    assert.equal(evidenceOnlyDecision.rankedActions.filter(row =>
      row.action.skill.name === 'Heal'
    ).every(row => row.decisionScore === null
      && row.decisionBasis === 'unresolved_action_outcome'), true);
    const evidenceOnlySlashRows = evidenceOnlyDecision.rankedActions.filter(row =>
      row.action.skill.name === 'Slash');
    assert.equal(evidenceOnlySlashRows.length, 5);
    assert.equal(evidenceOnlySlashRows.every(row => row.decisionScore === null
      && row.decisionBasis === 'unresolved_action_outcome'
      && row.deterministic.reasonCode === 'current_viewer_combat_stat_channels_unknown'), true,
    'the complete legal Slash sibling set stays visible but cannot be scored from synthetic values without R244 combat-stat source-knownness');
    assert.equal(evidenceOnlyDecision.selectionBlockers.filter(row => row.skillName === 'Heal').length, 5);
    const evidenceOnlySlashBlockers = evidenceOnlyDecision.selectionBlockers.filter(row =>
      row.skillName === 'Slash' && row.reasonCode === 'current_viewer_combat_stat_channels_unknown');
    assert.equal(evidenceOnlySlashBlockers.length, 5);
    assert.ok(evidenceOnlySlashBlockers.every(row =>
      row.unresolvedInputs.includes('attacker.attackCore')
      && row.unresolvedInputs.includes('defender.defenseCore')));
    assert.equal(evidenceOnlyResolverCalls, 0);

    let evidenceOnlySubmitCalls = 0;
    const evidenceOnlyTransport = await actionTransport.runGameClientEngineTurn({
      payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: state.match.matchId,
      lastLogId: state.stream.lastLogId,
      sinceLogId: state.stream.lastLogId,
      expectedTurnNo: state.match.turnNo,
      engineInputProvider: ({ payload: statePayload, pageUserId, myBattleSide }) => {
        const input = gameClientState.buildGameClientNativeEngineInput({
          payload: statePayload, pageUserId, myBattleSide
        });
        // The R244 response fixture deliberately omits these combat-stat
        // channels. Supply the same test-only deterministic mechanics inputs
        // used by the direct chooser assertion; they are not source evidence.
        input.roster = input.roster.map(unit => ({
          ...unit,
          shield: Number.isFinite(unit.shield) ? unit.shield : 0,
          resource: Number.isFinite(unit.resource) ? unit.resource : 0,
          chaosMarks: 0,
          attackCore: 100,
          attackEquipment: 0,
          petAttackContribution: 0,
          defenseCore: 100,
          defenseEquipment: 0,
          petDefenseContribution: 0,
          petDefenseRaw: 0,
          critChance: 0,
          retaliationCritChance: 0,
          evadeChance: 0
        }));
        const actor = input.roster.find(unit => String(unit.id) === String(input.actorId));
        Object.assign(actor, {
          healMultiplier: 1.25,
          healMultiplierComplete: true,
          healMultiplierStage: 'pre_poison',
          healMultiplierEvidence: '   '
        });
        return input;
      },
      legalActionsProvider: (roster, actorId, context) => legalProvider(roster, actorId, {
        ...context,
        mode: 'team',
        gameClientState: payload,
        gameClientBattleSide: 'ally',
        gameClientActorBattleKey: bridge.actorBattleKey,
        gameClientActorId: bridge.actorId,
        gameClientActorUserId: 'u-1',
        gameClientPageUserId: 'u-1',
        gameClientNativeIdToBattleKey: bridge.nativeIdToBattleKey,
        gameClientIsSoloBattle: false,
        rootConstruction: root,
        currentViewerSkillDescriptorBinding: descriptorBinding
      }),
      chooseMove: input => StrategicPolicyRuntime.chooseMechanicsMove({
        ...input, luckSamples: 0
      }),
      transport: {
        async submit() {
          evidenceOnlySubmitCalls += 1;
          throw new Error('evidence-only unresolved Heal must be withheld before submit()');
        }
      }
    });
    assert.equal(evidenceOnlyTransport.legalActionCount, 10);
    assert.equal(evidenceOnlyTransport.candidateSetCoverage?.status,
      'complete_for_current_viewer_inventory');
    assert.equal(evidenceOnlyTransport.selectionStatus, 'abstain_unresolved_action_outcomes');
    assert.equal(evidenceOnlyTransport.chosenAction, null);
    assert.equal(evidenceOnlyTransport.submission.requestSent, false);
    assert.equal(evidenceOnlySubmitCalls, 0);
  }

  // Exercise the maintained one-turn runner through the complete current-viewer
  // stack on a synthetic 5v5 state. This proves implementation wiring and
  // exhaustive target partitioning for one observed-in-fixture actor skill;
  // it is not a historical receipt, class-kit authentication or training gate.
  {
    const payload = battlePayload();
    payload.me = {
      ...payload.me,
      user_id: 'u-1',
      in_match: true,
      alive: true,
      tokens: 10,
      advanced_resource: 0,
      advanced_resource_max: 100,
      skills: [{
        id: 'live-slash-5v5',
        name: 'Slash',
        target: 'enemy',
        cost: 0,
        resource_cost: 0,
        requires_full_resource: 0
      }]
    };

    const allies = {};
    const enemies = {};
    for (let slot = 1; slot <= 5; slot += 1) {
      allies[String(slot)] = {
        key: 'ally:' + slot,
        user_id: slot === 1 ? 'u-1' : 'ally-user-' + slot,
        alive: true,
        hp: 100,
        hp_max: 100,
        shield: 0,
        tokens: 10,
        tokens_max: 40,
        advanced_resource: 0,
        advanced_resource_max: 100,
        advanced_resource_name: 'Rage',
        // The observed Aegis event is cast by the current actor, so keep the
        // simulator catalog pairing coherent; its missing own ledger is not a
        // recipient, while other unprojected allies can have a foreign link.
        role: slot === 1 ? 'Paladin' : 'Warrior',
        advanced_class_name: slot === 1 ? 'Paladin' : 'Warrior',
        effects: []
      };
      enemies[String(slot)] = {
        key: 'enemy:' + slot,
        alive: true,
        hp: 100,
        hp_max: 100,
        shield: 0,
        role: 'Warrior',
        advanced_class_name: 'Warrior',
        effects: []
      };
    }
    payload.turn = { user_id: 'u-1', side: 'ally', key: 'ally:1' };
    payload.teams = {
      ally: { players_by_num: allies },
      enemy: { players_by_num: enemies }
    };
    payload.last_log_id = 12;
    payload.new_logs = [];

    const bridge = gameClientState.buildGameClientNativeEngineInput({
      payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally'
    });
    assert.equal(bridge.context.mode, 'team');
    assert.equal(bridge.roster.length, 10);
    assert.equal(bridge.actorBattleKey, 'ally:1');

    const provider = CurrentViewerActionProvider.createCurrentViewerNativeLegalActionProvider();
    let capturedLegalActions = null;
    let submitCalls = 0;
    const result = await actionTransport.runGameClientEngineTurn({
      payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 12,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider: ({ payload: state, pageUserId, myBattleSide, normalizedState }) =>
        gameClientState.buildGameClientNativeEngineInput({
          payload: state, pageUserId, myBattleSide, normalizedState
        }),
      legalActionsProvider(roster, actorId, context) {
        capturedLegalActions = provider(roster, actorId, context);
        return capturedLegalActions;
      },
      chooseMove({ legalActions }) {
        return { chosenAction: legalActions[0] };
      },
      transport: {
        async submit() {
          submitCalls += 1;
          throw new Error('the development-shadow release lock must prevent submit()');
        }
      }
    });

    assert.equal(result.status, 'shadow_only');
    assert.equal(result.turnNo, 4);
    assert.equal(result.actorBattleKey, 'ally:1');
    assert.equal(result.legalActionCount, 5,
      'the complete current-viewer 5v5 target domain yields one Slash candidate per living enemy');
    assert.ok(capturedLegalActions);
    assert.equal(capturedLegalActions._nativeDecisionMetadata.providerCallbackBindingEchoRequired, true);
    assert.equal(capturedLegalActions._nativeDecisionMetadata.runtimeInventory.mode,
      'decision_bound_runtime_inventory');
    assert.deepEqual(
      capturedLegalActions.map(action => bridge.nativeIdToBattleKey[action.targetId]).sort(),
      ['enemy:1', 'enemy:2', 'enemy:3', 'enemy:4', 'enemy:5'],
      'R423 target coverage must preserve the exact five living enemy battle keys through native-ID mapping'
    );
    const slashDisposition = capturedLegalActions._nativeDecisionMetadata.skillDispositionReport
      .find(row => row.skillName === 'Slash');
    assert.equal(slashDisposition?.status, 'legal_candidates');
    assert.equal(slashDisposition?.legalActionCount, 5);
    assert.equal(slashDisposition?.targetCoverage?.evaluatedUnitIds?.length, 10);
    assert.equal(slashDisposition?.targetCoverage?.eligibleUnitIds?.length, 5);
    assert.equal(slashDisposition?.targetCoverage?.excludedUnits?.length, 5);
    assert.deepEqual({ ...result.candidateSetCoverage }, {
      status: 'complete_for_current_viewer_inventory',
      scope: 'same_response_me_skills_inventory',
      inventorySkillCount: 1,
      legalSkillCount: 1,
      excludedSkillCount: 0,
      legalActionCount: 5,
      evaluatedTargetEntries: 10,
      eligibleTargetEntries: 5,
      excludedTargetEntries: 5
    }, 'the returned coverage receipt binds the complete same-response skill inventory and exhaustive per-skill target partition');
    assert.deepEqual(result.chosenAction, capturedLegalActions[0],
      'Strategic Move output must remain a member of the exact decision-bound candidate set');
    assert.equal(result.submission.requestSent, false);
    assert.equal(result.submission.status, 'disabled');
    assert.equal(submitCalls, 0,
      'the complete 5v5 shadow decision must never call the transport submit seam');

    // Use the same 5v5 current-viewer frame with an Aegis support log and
    // one Poison application/refresh in the same response. The explicit source
    // absence permits expired/active-at-event-duration sensitivity alternatives,
    // crossed with the three Aegis clock worlds. Neither group closes the
    // unresolved refresh/owner-turn mechanics, so ranking remains conditional
    // and no live submission is authorized.
    const livePayload = structuredClone(payload);
    livePayload.last_log_id = 16;
    livePayload.new_logs = [{
      id: 13,
      datetime: 'current-response-aegis-event',
      details: {
        kind: 'support',
        actor: { key: 'ally:1', side: 'ally' },
        target: { key: 'ally:2', side: 'ally' },
        skill: { name: 'Aegis Intervention' },
        formula: { applied: true, effect: 'Aegis Protection' }
      }
    }, {
      id: 14,
      datetime: 'current-response-poison-refresh',
      details: {
        kind: 'status',
        actor: { key: 'enemy:1', side: 'enemy' },
        target: { key: 'ally:2', side: 'ally' },
        skill: { name: 'Poison' },
        formula: { effect: 'Poison', duration_full_turns: 2 }
      }
    }, {
      id: 15,
      datetime: 'current-response-bleed-refresh',
      details: {
        kind: 'status',
        actor: { key: 'enemy:1', side: 'enemy' },
        target: { key: 'ally:2', side: 'ally' },
        skill: { name: 'Bleed' },
        formula: { effect: 'Bleed', duration_full_turns: 2 }
      }
    }, {
      id: 16,
      datetime: 'current-response-burn-refresh',
      details: {
        kind: 'status',
        actor: { key: 'enemy:1', side: 'enemy' },
        target: { key: 'ally:2', side: 'ally' },
        skill: { name: 'Burn' },
        formula: { effect: 'Burn', duration_full_turns: 2 }
      }
    }];
    let liveCandidateArray = null;
    let liveBaselineCandidateArray = null;
    let liveProviderCallCount = 0;
    const liveProviderBindings = [];
    let liveSubmitCalls = 0;
    // The raw R244 input has three missing same-side ledgers (ally:3/4/5).
    // With the living Paladin, those rows add the two-option protection envelope
    // to the 240-world status/Aegis product. The 480-world product must be
    // rejected wholesale at the shared 256-world bound, never prefix-truncated.
    let missingLedgerSubmitCalls = 0;
    let missingLedgerHypothesisProviderError = null;
    let missingLedgerHypothesisProviderInput = null;
    const missingLedgerProvider = CurrentViewerActionProvider.createCurrentViewerNativeLegalActionProvider();
    const missingLedgerResult = await actionTransport.runGameClientEngineTurn({
      payload: livePayload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 16,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider: ({ payload: state, pageUserId, myBattleSide }) =>
        gameClientState.buildGameClientNativeEngineInput({
          payload: state, pageUserId, myBattleSide
        }),
      legalActionsProvider: (roster, actorId, context) =>
        missingLedgerProvider(roster, actorId, context),
      hypothesisAnalysisProvider: options => {
        const rosterRows = [];
        if (Array.isArray(options?.currentRoster)) {
          for (let index = 0; index < Math.min(options.currentRoster.length, 8); index += 1) {
            const rowDescriptor = Object.getOwnPropertyDescriptor(options.currentRoster, String(index));
            const row = rowDescriptor && Object.prototype.hasOwnProperty.call(rowDescriptor, 'value')
              ? rowDescriptor.value : undefined;
            const idDescriptor = row && typeof row === 'object' && !Array.isArray(row)
              ? Object.getOwnPropertyDescriptor(row, 'id') : null;
            rosterRows.push({
              index,
              hasOwnRow: !!rowDescriptor,
              rowIsOwnData: !!rowDescriptor && Object.prototype.hasOwnProperty.call(rowDescriptor, 'value'),
              rowType: typeof row,
              rowIsArray: Array.isArray(row),
              rowIdType: idDescriptor && Object.prototype.hasOwnProperty.call(idDescriptor, 'value')
                ? typeof idDescriptor.value : 'missing_or_accessor'
            });
          }
        }
        missingLedgerHypothesisProviderInput = {
          currentRosterIsArray: Array.isArray(options?.currentRoster),
          currentRosterLength: Array.isArray(options?.currentRoster) ? options.currentRoster.length : null,
          rows: rosterRows
        };
        try {
          return LiveMechanicsHypothesisProvider.buildLiveMechanicsHypothesisSet({
            ...options, decisionModule: LiveHypothesisDecision
          });
        } catch (error) {
          missingLedgerHypothesisProviderError = {
            name: error && error.name || null,
            code: error && error.code || null,
            message: String(error && error.message || error),
            stack: String(error && error.stack || '')
          };
          throw error;
        }
      },
      chooseMove({ legalActions }) { return { chosenAction: legalActions[0] }; },
      transport: {
        async submit() {
          missingLedgerSubmitCalls += 1;
          throw new Error('the unprojected-ledger cap case must never submit');
        }
      }
    });
    assert.equal(missingLedgerResult.status, 'shadow_only');
    assert.equal(missingLedgerResult.decision.liveHypothesisAnalysisStatus.status,
      'no_actionable_hypothesis_worlds',
      'three missing living same-side ledgers add a Paladin envelope and exceed 256 without truncation: '
        + JSON.stringify({
          status: missingLedgerResult.decision.liveHypothesisAnalysisStatus,
          providerError: missingLedgerHypothesisProviderError,
          providerInput: missingLedgerHypothesisProviderInput
        }));
    assert.equal(missingLedgerResult.decision.liveHypothesisAnalysis ?? null, null,
      'no partial prefix or misleading analysis may escape an over-budget envelope');
    assert.equal(missingLedgerResult.submission.requestSent, false);
    assert.equal(missingLedgerSubmitCalls, 0);

    // The positive scoring fixture below supplies explicit own-data ledgers as
    // synthetic Engine model state; it does not claim that R244 currently
    // projects Aegis protection state from the page response. Use a distinct
    // source-response object and update every supported match identity field:
    // the R244 pre-callback registry is keyed by object identity and must never
    // accept two different normalized snapshots for the same response object.
    const modeledLedgerPayload = structuredClone(livePayload);
    modeledLedgerPayload.season_match.id = 7002;
    modeledLedgerPayload.match_id = 7002;
    modeledLedgerPayload.match.match_id = 7002;
    const liveResult = await actionTransport.runGameClientEngineTurn({
      payload: modeledLedgerPayload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      // This is a separate, fully specified synthetic model-state case. It
      // must use its own match/response identity rather than registering a
      // different pre-callback roster under the raw-R244 missing-ledger key.
      matchId: 7002,
      lastLogId: 16,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider: ({ payload: state, pageUserId, myBattleSide }) => {
        const input = gameClientState.buildGameClientNativeEngineInput({
          payload: state, pageUserId, myBattleSide
        });
        assert.equal(input.roster.every(unit =>
          !Object.prototype.hasOwnProperty.call(unit, 'aegisProtections')), true,
        'the base R244 adapter remains honest about its missing Aegis ledger projection');
        for (const unit of input.roster) {
          // Keep the observed event recipient (ally:2) unprojected so its
          // event-backed active/expired duration hypotheses remain available.
          // Every other row receives only a synthetic explicit-empty ledger;
          // this prevents unrelated unprojected recipient envelopes without
          // converting the event recipient into a known-empty source ledger.
          if (bridge.nativeIdToBattleKey[unit.id] === 'ally:2') continue;
          Object.defineProperty(unit, 'aegisProtections', {
            value: [], enumerable: true, writable: true, configurable: true
          });
        }
        assert.equal(input.roster.find(unit =>
          bridge.nativeIdToBattleKey[unit.id] === 'ally:2'
        )?.aegisProtections, undefined,
        'the observed Aegis event recipient remains unprojected for its own duration hypotheses');
        return input;
      },
      legalActionsProvider(roster, actorId, context) {
        liveCandidateArray = provider(roster, actorId, context);
        if (liveProviderCallCount === 0) liveBaselineCandidateArray = liveCandidateArray;
        liveProviderCallCount += 1;
        liveProviderBindings.push({
          decisionKey: liveCandidateArray._nativeDecisionMetadata.decisionKey,
          providerId: liveCandidateArray._nativeDecisionMetadata.decisionBinding?.providerId,
          providerConfigSha256: liveCandidateArray._nativeDecisionMetadata.decisionBinding?.providerConfigSha256,
          skillNames: liveCandidateArray._nativeDecisionMetadata.runtimeInventory.skillNames.slice()
        });
        return liveCandidateArray;
      },
      hypothesisAnalysisProvider: options => LiveMechanicsHypothesisProvider.buildLiveMechanicsHypothesisSet({
        ...options, decisionModule: LiveHypothesisDecision
      }),
      chooseMove({ state, legalActions }) {
        const recipient = state.combatants.find(unit => bridge.nativeIdToBattleKey[unit.id] === 'ally:2');
        const remaining = recipient?.aegisProtections?.[0]?.actionsRemaining ?? 0;
        const scoreRows = remaining === 0
          ? [0.9, 0.2, 0.7, 0.3, 0.4]
          : remaining === 1
            ? [0.2, 0.8, 0.4, 0.3, 0.1]
            : [0.1, 0.9, 0.4, 0.2, 0.1];
        return {
          chosenAction: legalActions[0],
          rankedActions: legalActions.map((action, index) => ({
            action,
            decisionScore: scoreRows[index]
          }))
        };
      },
      transport: {
        async submit() {
          liveSubmitCalls += 1;
          throw new Error('the development-shadow release lock must prevent submit()');
        }
      }
    });
    assert.equal(liveResult.status, 'shadow_only', JSON.stringify({
      analysisStatus: liveResult.decision.liveHypothesisAnalysisStatus,
      selectionStatus: liveResult.decision.selectionStatus,
      blockers: liveResult.decision.selectionBlockers,
      candidateSetCoverage: liveResult.decision.liveHypothesisAnalysis?.candidateSetCoverage,
      recommendation: liveResult.decision.liveHypothesisAnalysis?.recommendation,
      candidateRows: liveResult.decision.liveHypothesisAnalysis?.rankedCandidates?.map(row => ({
        handle: row.candidateHandle, status: row.status, worlds: row.worldCount,
        availability: row.availability, contractStable: row.contractStable
      }))
    }));
    assert.equal(liveResult.decision.liveHypothesisAnalysisStatus.status, 'evaluated',
      JSON.stringify(liveResult.decision.liveHypothesisAnalysisStatus));
    assert.equal(liveResult.decision.liveHypothesisAnalysis.worldCount, 240,
      'the synthetic Engine-input fixture models every non-event-recipient ledger and preserves the event-backed recipient duration axis, yielding the complete 3 × 2 × 2 × 4 × 5 product within the 256-world bound');
    const liveScenarioGroups = liveResult.decision.liveHypothesisAnalysis.hypothesisSet
      .scenarioCoverage.optionCoverageByGroup;
    assert.equal(Object.keys(liveScenarioGroups).length, 5,
      'the complete response hypothesis set retains Aegis duration/allocation and each of Poison, Bleed and Burn');
    const aegisAllocationGroup = Object.entries(liveScenarioGroups).find(([groupId]) =>
      groupId === 'aegis-redirect-overkill-allocation');
    assert.ok(aegisAllocationGroup,
      'the live Engine path must retain its independent Aegis allocation uncertainty');
    assert.equal(Object.keys(liveScenarioGroups).some(groupId =>
      groupId === 'aegis-unprojected-whole-roster-ledger-envelope'), false,
    'the event recipient remains the only intentionally unprojected living ally; all other rows have synthetic explicit own-data ledgers so no foreign-recipient envelope is needed');
    assert.deepEqual(aegisAllocationGroup[1], [
      'cap_each_participant_at_available_hp',
      'redistribute_overflow_to_other_participant'
    ], 'both unweighted allocation hypotheses remain available to the scorer');
    const poisonGroup = Object.entries(liveScenarioGroups).find(([groupId]) =>
      groupId.startsWith('poison-recipient-game-client:ally:2-log-14'));
    assert.ok(poisonGroup, 'the Poison event must produce its own source-linked sensitivity group');
    assert.deepEqual(poisonGroup[1], [
      'expired-before-decision-cursor',
      'active-at-applied-duration'
    ], 'the full Cartesian world set must cover both Poison alternatives');
    const bleedGroup = Object.entries(liveScenarioGroups).find(([groupId]) =>
      groupId.startsWith('bleed-recipient-game-client:ally:2-log-15'));
    assert.ok(bleedGroup, 'the Bleed event must produce its own source-linked sensitivity group');
    assert.deepEqual(bleedGroup[1], [
      'expired-before-decision-cursor',
      'active-1-stack-at-applied-duration',
      'active-2-stack-at-applied-duration',
      'active-3-stack-at-applied-duration'
    ]);
    const burnGroup = Object.entries(liveScenarioGroups).find(([groupId]) =>
      groupId.startsWith('burn-recipient-game-client:ally:2-log-16'));
    assert.ok(burnGroup, 'the Burn event must produce its own source-linked atomic tuple sensitivity group');
    assert.deepEqual(burnGroup[1], [
      'expired-before-decision-cursor',
      'active-at-applied-duration',
      'one-recipient-owner-turn-already-consumed',
      'final-action-penalty-pending',
      'outgoing-penalty-cleansed-clock-remains'
    ]);
    assert.equal(liveResult.decision.liveHypothesisAnalysis.candidateSetUnchangedAcrossWorlds, true);
    assert.equal(liveResult.decision.liveHypothesisAnalysis.hypothesisSet.scenarioCoverage.complete, true);
    assert.equal(liveResult.decision.liveHypothesisAnalysis.hypothesisSet.mechanicCoverage.complete, false);
    assert.deepEqual(liveResult.decision.liveHypothesisAnalysis.hypothesisSet.mechanicCoverage.unmodeledMechanics
      .map(row => [row.mechanic, row.recipientId, row.eventLogIds]), [
      ['Bleed', 'game-client:ally:2', [15]],
      ['Burn', 'game-client:ally:2', [16]],
      ['Poison', 'game-client:ally:2', [14]]
    ], 'the fully modeled synthetic Aegis input leaves unresolved status refresh/application clocks visible');
    assert.equal(liveResult.decision.liveHypothesisAnalysis.hypothesisSet.mechanicCoverage.rankingScope,
      'enumerated_mechanics_only_unmodeled_states_remain');
    assert.equal(liveResult.decision.liveHypothesisAnalysis.recommendation.status,
      'conditional_candidate_with_unmodeled_mechanics');
    assert.equal(liveResult.decision.liveHypothesisAnalysis.recommendation.candidateHandle, 'candidate:2');
    assert.equal(liveResult.decision.liveHypothesisAnalysis.recommendation.conditionalModeledScore, 0.4);
    assert.equal(liveResult.decision.liveHypothesisAnalysis.recommendation.liveSubmissionAuthorized, false);
    assert.equal(Object.hasOwn(liveResult.decision.liveHypothesisAnalysis.recommendation, 'worstCaseScore'), false);
    assert.equal(liveResult.decision.liveHypothesisAnalysis.rankedCandidates.every(row =>
      row.worstCaseScore === null), true);
    assert.equal(liveResult.decision.chosenDecisionBasis,
      'live_hypothesis_conditional_world_union_min_score');
    assert.equal(liveResult.decision.chosenScore, 0.4);
    const expectedNativeProviderCalls = liveResult.decision.liveHypothesisAnalysis.worldCount + 1;
    assert.equal(liveProviderCallCount, expectedNativeProviderCalls,
      'the Native provider runs once for the baseline and once for each emitted mechanics scenario');
    assert.equal(new Set(liveProviderBindings.map(row => row.decisionKey)).size, expectedNativeProviderCalls,
      'baseline and per-world enumerations receive distinct decision bindings rather than reusing the baseline echo');
    assert.ok(liveProviderBindings.every(row => row.providerId === liveProviderBindings[0].providerId
      && row.providerConfigSha256 === liveProviderBindings[0].providerConfigSha256
      && JSON.stringify(row.skillNames) === JSON.stringify(liveProviderBindings[0].skillNames)),
    'every mechanics world retains the exact same source-bound owner inventory and provider configuration');
    assert.deepEqual(liveResult.chosenAction, liveBaselineCandidateArray[2],
      'a robust common candidate maps back to the original verified baseline action');
    assert.equal(liveResult.submission.requestSent, false);
    assert.equal(liveResult.submission.status, 'disabled');
    assert.equal(liveSubmitCalls, 0);

    // Exercise the R250 transport's conditional-availability path with a
    // source-bound two-world hypothesis set. The simulated Native provider
    // emits one exact action only in the world carrying the hypothesized
    // recipient poison clock; the other world returns a complete explicit
    // empty disposition. This is a test seam for world partitioning, not a
    // claim that the game server or a live response authorizes the action.
    {
      const conditionalPayload = structuredClone(livePayload);
      let conditionalProviderCalls = 0;
      let conditionalWorldAction = null;
      let conditionalSubmitCalls = 0;
      const conditionalBaseAvailabilityProvider = R385.createCurrentViewerAvailabilityEvidenceProviderR385();
      const conditionalTargetProvider = R423.createCurrentViewerR244TargetProviderR423({
        normalizeGameClientBattleState: gameClientState.normalizeGameClientBattleState,
        readNormalizedSourceFieldState: gameClientState.readNormalizedR244SourceFieldState,
        resolveCurrentViewerSkillDescriptorBinding: R420.resolveCurrentViewerSkillDescriptorBinding
      });
      const conditionalActionEnvelopeProvider = ActionEnvelope.createCurrentViewerActionEnvelopeProvider();
      const conditionalNativeProvider = NativeActionCatalog.createNativeLegalActionProvider({
        availabilityProvider(args) {
          const result = conditionalBaseAvailabilityProvider(args);
          const recipient = args.roster.find(unit =>
            bridge.nativeIdToBattleKey[unit.id] === 'ally:2');
          if (recipient?.poisonTurns === 1) return result;
          const reason = 'test-only per-world exclusion while the recipient poison clock is absent';
          const gates = {};
          for (const gateName of Object.keys(result.gates)) {
            const gate = result.gates[gateName];
            // A complete explicit empty Native disposition needs every
            // provider-owned gate resolved. One blocked gate does not erase
            // unrelated unknowns. Keep Native-derived ultimate readiness as
            // supplied; all other gates are explicitly blocked in this
            // synthetic no-clock world.
            gates[gateName] = gateName === 'ultimateReadiness'
              ? gate
              : {
                status: 'blocked',
                evidence: 'test-only per-world availability exclusion',
                reason
              };
          }
          return {
            ...result,
            status: 'unavailable',
            gates
          };
        },
        targetProvider: conditionalTargetProvider,
        actionEnvelopeProvider: conditionalActionEnvelopeProvider,
        runtimeSkillInventoryProvider: gameClientState.createGameClientRuntimeSkillInventoryProvider(),
        runtimeSkillInventoryProviderId: CurrentViewerActionProvider.providerId,
        runtimeSkillInventoryProviderConfigHash: CurrentViewerActionProvider.providerConfigSha256,
        requireRuntimeSkillInventory: true,
        requireDecisionBindingEcho: true,
        unresolvedAvailabilityPolicy: 'exclude_skill'
      });
      const conditionalResult = await actionTransport.runGameClientEngineTurn({
        payload: conditionalPayload,
        pageUserId: 'u-1',
        myBattleSide: 'ally',
        matchId: 7001,
        lastLogId: 16,
        sinceLogId: 12,
        expectedTurnNo: 4,
        engineInputProvider: ({ payload: state, pageUserId, myBattleSide }) =>
          gameClientState.buildGameClientNativeEngineInput({
            payload: state, pageUserId, myBattleSide
          }),
        legalActionsProvider(roster, actorId, context) {
          // Use the real Native catalog and real same-response availability,
          // target, inventory and envelope providers. The only test control is
          // one explicit availability gate in worlds without the hypothesized
          // poison clock. NativeActionCatalog itself must issue and return the
          // exact candidate array; copying its sidecar onto a replacement array
          // would not establish issuer provenance.
          const recipient = roster.find(unit =>
            bridge.nativeIdToBattleKey[unit.id] === 'ally:2');
          const generated = conditionalNativeProvider(roster, actorId, context);
          conditionalProviderCalls += 1;
          const includeCandidate = recipient?.poisonTurns === 1;
          if (includeCandidate) {
            assert.equal(generated.length, 5,
              'the poison-clock world must retain the complete Native-issued Slash partition across all five living enemies');
            const targetIds = generated.map(action => String(action.targetId));
            assert.equal(new Set(targetIds).size, 5,
              'each eligible enemy target must receive its own exact Native-issued candidate');
            conditionalWorldAction = generated[0];
          } else {
            assert.equal(generated.length, 0,
              'baseline and no-clock worlds must receive a complete Native-issued empty candidate array');
            const inventoryNames = generated._nativeDecisionMetadata.runtimeInventory.skillNames;
            const dispositions = generated._nativeDecisionMetadata.skillDispositionReport;
            for (let index = 0; index < inventoryNames.length; index += 1) {
              const row = dispositions.find(item => item.skillName === inventoryNames[index]);
              assert.ok(row && row.status === 'excluded',
                'every runtime-inventoried skill must have an explicit Native exclusion: '
                  + JSON.stringify({ skillName: inventoryNames[index], row: row || null,
                    inventoryNames, skillDispositionReport: dispositions }));
              assert.ok(typeof row.reasonCode === 'string' && row.reasonCode.length > 0,
                'every excluded runtime skill must retain its Native exclusion reason');
            }
          }
          return generated;
        },
        hypothesisAnalysisProvider(options) {
          const recipient = options.currentRoster.find(unit =>
            options.nativeIdToBattleKey[unit.id] === 'ally:2');
          assert.ok(recipient, 'the hypothesis set must bind the same-response recipient identity');
          return LiveHypothesisDecision.buildLiveHypothesisSet({
            matchId: options.matchId,
            turnNo: options.turnNo,
            actorId: options.actorId,
            baselineState: options.currentRoster,
            sourceCursor: options.sourceCursor,
            hypothesisGroups: [{
              id: 'conditional-recipient-poison-clock',
              rationale: 'One current-response event leaves the recipient clock unknown at decision time.',
              evidenceRefs: ['live-response:7001:log:14'],
              options: [{
                id: 'clock-not-modeled',
                assumption: 'The recipient does not carry the hypothesized poison clock.',
                evidenceClass: 'simulator_assumption',
                patches: []
              }, {
                id: 'one-clock-unit',
                assumption: 'The recipient carries one poison clock unit.',
                evidenceClass: 'simulator_assumption',
                patches: [{
                  unitId: recipient.id,
                  path: ['poisonTurns'],
                  op: 'set',
                  value: 1
                }]
              }]
            }]
          });
        },
        chooseMove({ legalActions }) {
          const rankedActions = legalActions.map((action, index) => ({
            action,
            decisionScore: index === 0 ? 0.7 : 0.6 - (index - 1) * 0.01
          }));
          return {
            chosenAction: rankedActions[0]?.action ?? null,
            rankedActions
          };
        },
        transport: {
          async submit() {
            conditionalSubmitCalls += 1;
            throw new Error('conditional hypothesis selection must remain shadow-only');
          }
        }
      });
      const conditionalAnalysisStatus = conditionalResult.decision.liveHypothesisAnalysisStatus;
      assert.equal(conditionalAnalysisStatus?.status, 'evaluated',
        'conditional mechanics-world analysis must be evaluated before worldCount is read: '
          + JSON.stringify({
            status: conditionalResult.status,
            analysisStatus: conditionalAnalysisStatus,
            selectionStatus: conditionalResult.decision.selectionStatus,
            blockers: conditionalResult.decision.selectionBlockers
          }));
      const conditionalAnalysis = conditionalResult.decision.liveHypothesisAnalysis;
      assert.ok(conditionalAnalysis,
        'the conditional-world analysis must be present: '
          + JSON.stringify(conditionalResult.decision.liveHypothesisAnalysisStatus));
      assert.equal(conditionalAnalysis.worldCount, 2);
      assert.ok([
        'conditional_live_candidate_world_subset',
        'conditional_candidate_with_unmodeled_mechanics'
      ].includes(conditionalAnalysis.recommendation.status),
      'conditional recommendation did not select the expected available-world candidate: '
        + JSON.stringify({
          recommendation: conditionalAnalysis.recommendation,
          candidateSetCoverage: conditionalAnalysis.candidateSetCoverage,
          mechanicCoverage: conditionalAnalysis.hypothesisSet.mechanicCoverage,
          scenarioCoverage: conditionalAnalysis.hypothesisSet.scenarioCoverage,
          rankedCandidates: conditionalAnalysis.rankedCandidates
        }));
      assert.equal(conditionalAnalysis.recommendation.liveSubmissionAuthorized, false);
      assert.deepEqual(conditionalAnalysis.recommendation.conditionalAvailability, {
        scope: 'only_worlds_where_native_provider_returned_candidate',
        presentWorldCount: 1,
        totalWorldCount: 2,
        presentWorldIndexes: [1],
        absentWorldIndexes: [0],
        uniquelyBestInEveryAvailableWorld: true,
        absentWorldsHaveNoAlternatives: true
      });
      assert.equal(conditionalAnalysis.probabilitiesAssigned, false);
      assert.equal(conditionalResult.decision.liveCurrentViewerReadinessSelection.status,
        'withheld_no_candidate_common_to_all_mechanics_worlds',
        'the readiness layer reports that the conditional candidate is not common to every mechanics world');
      assert.equal(conditionalResult.decision.selectionStatus,
        'selected_hypothesis_world_union_candidate',
        'a separately qualified conditional mechanics-world recommendation is not erased by the readiness-only intersection');
      assert.equal(conditionalResult.decision.chosenDecisionBasis,
        'live_hypothesis_conditional_world_subset_min_score');
      assert.equal(conditionalResult.decision.chosenDecisionBasis,
        'live_hypothesis_conditional_world_subset_min_score');
      assert.equal(conditionalResult.decision.chosenScore, 0.7);
      assert.deepEqual(conditionalResult.chosenAction, conditionalWorldAction,
        'the transport must select the exact action object emitted by the per-world Native provider');
      assert.deepEqual(conditionalResult.decision.chosenCandidateAvailability.presentWorldIndexes, [1]);
      assert.equal(conditionalResult.status, 'shadow_only');
      assert.equal(conditionalResult.submission.status, 'disabled');
      assert.equal(conditionalResult.submission.requestSent, false);
      assert.equal(conditionalSubmitCalls, 0);
      assert.equal(conditionalProviderCalls, 3,
        'the Native provider runs once for the baseline and once for each mechanics world');
    }

    const incompleteCoveragePayload = structuredClone(livePayload);
    const incompleteCoverageResult = await actionTransport.runGameClientEngineTurn({
      payload: incompleteCoveragePayload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 14,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider: ({ payload: state, pageUserId, myBattleSide }) =>
        gameClientState.buildGameClientNativeEngineInput({
          payload: state, pageUserId, myBattleSide
        }),
      legalActionsProvider(roster, actorId, context) {
        return provider(roster, actorId, context);
      },
      hypothesisAnalysisProvider() {
        const error = new Error('bounded Aegis session has incomplete hypothesis coverage');
        error.code = 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE';
        error.coverageFailure = 'aegis_recipient_tracking_limit_exceeded';
        throw error;
      },
      chooseMove({ legalActions }) {
        return { chosenAction: legalActions[0] };
      },
      transport: {
        async submit() {
          throw new Error('the development-shadow release lock must prevent submit()');
        }
      }
    });
    assert.equal(incompleteCoverageResult.status, 'shadow_only');
    assert.equal(incompleteCoverageResult.decision.liveHypothesisAnalysisStatus.status, 'incomplete_coverage',
      'bounded session loss must reach browser diagnostics as an explicit incomplete disposition');
    assert.equal(incompleteCoverageResult.submission.requestSent, false);
    assert.equal(incompleteCoverageResult.submission.status, 'disabled');

    // The current-viewer transport must preserve the typed R246 event identity
    // that the Poison provider uses to bind a same-response row. The projection
    // carries only bounded source/cursor/field-state metadata, never raw details.
    const poisonPayload = structuredClone(incompleteCoveragePayload);
    poisonPayload.last_log_id = 18;
    poisonPayload.new_logs = [{
      id: 14,
      datetime: 'private-event-datetime',
      content: 'private-event-content',
      details: {
        kind: 'status',
        actor: { key: 'enemy:1', side: 'enemy', name: 'PRIVATE_ACTOR_NAME' },
        target: { key: 'ally:2', side: 'ally', name: 'PRIVATE_TARGET_NAME' },
        skill: { name: 'PRIVATE_SKILL_NAME' },
        formula: {
          effect: 'Poison',
          duration_full_turns: 3,
          privateFormulaField: 'PRIVATE_FORMULA_VALUE'
        }
      }
    }, {
      id: 15,
      datetime: 'private-unknown-effect-datetime',
      content: 'private-unknown-effect-content',
      details: {
        kind: 'status',
        actor: { key: 'enemy:1', side: 'enemy', name: 'PRIVATE_UNKNOWN_ACTOR' },
        target: { key: 'ally:2', side: 'ally', name: 'PRIVATE_UNKNOWN_TARGET' },
        skill: { name: 'PRIVATE_UNKNOWN_SKILL' },
        formula: {
          effect: 'PRIVATE_UNKNOWN_EFFECT_SENTINEL',
          duration_full_turns: 2,
          privateFormulaField: 'PRIVATE_UNKNOWN_FORMULA'
        }
      }
    }, {
      id: 16,
      datetime: 'private-taunt-event-datetime',
      content: 'private-taunt-event-content',
      details: {
        kind: 'passive',
        actor: { key: 'enemy:1', side: 'enemy', name: 'PRIVATE_TAUNT_ACTOR' },
        target: { key: 'ally:2', side: 'ally', name: 'PRIVATE_TAUNT_LOGGED_TARGET' },
        skill: { name: 'Taunt' },
        formula: {
          effect: 'Taunt',
          privateFormulaField: 'PRIVATE_TAUNT_FORMULA'
        }
      }
    }, {
      id: 17,
      datetime: 'private-frostfire-event-datetime',
      content: 'private-frostfire-event-content',
      details: {
        kind: 'status',
        actor: { key: 'enemy:1', side: 'enemy', name: 'PRIVATE_FROSTFIRE_ACTOR' },
        target: { key: 'ally:2', side: 'ally', name: 'PRIVATE_FROSTFIRE_TARGET' },
        skill: { name: 'PRIVATE_FROSTFIRE_SKILL' },
        formula: {
          effect: 'Frostfire',
          privateFormulaField: 'PRIVATE_FROSTFIRE_FORMULA'
        }
      }
    }, {
      id: 18,
      datetime: 'private-formula-less-frostfire-event-datetime',
      content: 'private-formula-less-frostfire-event-content',
      details: {
        kind: 'status',
        actor: { key: 'enemy:1', side: 'enemy', name: 'PRIVATE_FORMULA_LESS_FROSTFIRE_ACTOR' },
        target: { key: 'ally:2', side: 'ally', name: 'PRIVATE_FORMULA_LESS_FROSTFIRE_TARGET' },
        skill: { name: 'PRIVATE_FORMULA_LESS_FROSTFIRE_SKILL' }
      }
    }];
    let capturedPoisonEventEvidence = null;
    let capturedPoisonOptions = null;
    let capturedPoisonHypothesisSet = null;
    let capturedPoisonProviderError = null;
    let capturedPoisonLegalActions = null;
    const poisonHypothesisWorldTurns = [];
    let poisonSubmitCalls = 0;
    const poisonTransportResult = await actionTransport.runGameClientEngineTurn({
      payload: poisonPayload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 18,
      sinceLogId: 13,
      expectedTurnNo: 4,
      engineInputProvider: ({ payload: state, pageUserId, myBattleSide }) => {
        const input = gameClientState.buildGameClientNativeEngineInput({
          payload: state, pageUserId, myBattleSide
        });
        // The transport must already have captured/frozen R246 before this
        // callback. Mutating the raw first event now must not rewrite the
        // source event later delivered to the hypothesis consumer.
        state.new_logs[0].details.formula.effect = 'Taunt';
        return input;
      },
      legalActionsProvider(roster, actorId, context) {
        const generated = provider(roster, actorId, context);
        if (capturedPoisonLegalActions == null) capturedPoisonLegalActions = generated;
        return generated;
      },
      hypothesisAnalysisProvider(options) {
        try {
          capturedPoisonOptions = options;
        capturedPoisonEventEvidence = options.eventEvidence;
        assert.deepEqual(options.currentLegalActions, capturedPoisonLegalActions,
          'R245 must pass the exact verified candidate contents alongside typed event evidence');
        for (const field of ['sinceLogId', 'lastLogId', 'status']) {
          assert.equal(options.sourceCursor[field], options.eventEvidence.cursor[field],
            'R245 must bind the minimized provider cursor to the same response boundary: ' + field);
        }
        assert.equal(options.sourceCursor.status, 'contiguous_response_batch_only');
        assert.equal(Number.isSafeInteger(options.sourceCursor.sinceLogId), true);
        assert.equal(Number.isSafeInteger(options.sourceCursor.lastLogId), true);
        assert.ok(options.sourceCursor.sinceLogId <= 14);
        assert.ok(options.sourceCursor.lastLogId >= 14);
        assert.equal(String(options.eventEvidence.matchId), String(options.matchId));
        assert.equal(Number(options.eventEvidence.turnNo), Number(options.turnNo));
        const joinedPoisonEvent = options.eventEvidence.effectObservations.find(row => row.logId === 14);
        const joinedPoisonLog = options.eventEvidence.logRows.find(row => row.logId === 14);
        assert.ok(joinedPoisonEvent, 'the same-response Poison event must reach the R245 hypothesis callback');
        assert.ok(joinedPoisonLog, 'the exact Poison event log row must accompany its typed projection');
        const joinedTauntEvent = options.eventEvidence.effectObservations.find(row => row.logId === 16);
        assert.ok(joinedTauntEvent, 'the earlier Taunt event must retain its minimized effect observation');
        assert.equal(joinedTauntEvent.tauntSkill, 'Taunt',
          'R246 may carry only an allowlisted minimized Taunt skill identity into effect observations');
        assert.equal(Object.hasOwn(joinedPoisonEvent, 'tauntSkill'), false,
          'unrelated Poison skill labels must omit Taunt identity entirely');
        assert.equal(Object.hasOwn(joinedPoisonEvent, 'rampageHowl'), false,
          'unrelated Poison skill labels must omit Rampage Howl identity entirely');
        assert.equal(Object.hasOwn(joinedPoisonEvent, 'skill'), false,
          'raw Poison skill identity must never cross the minimized effect projection');
        for (const unknownLogId of [15, 17, 18]) {
          const unknownEvent = options.eventEvidence.effectObservations.find(row => row.logId === unknownLogId);
          assert.ok(unknownEvent, 'unknown effect observation remains available as bounded evidence: ' + unknownLogId);
          assert.equal(Object.hasOwn(unknownEvent, 'tauntSkill'), false,
            'private or unrelated skill labels must omit Taunt identity: ' + unknownLogId);
          assert.equal(Object.hasOwn(unknownEvent, 'rampageHowl'), false,
            'private or unrelated skill labels must omit Rampage Howl identity: ' + unknownLogId);
          assert.equal(Object.hasOwn(unknownEvent, 'skill'), false,
            'the raw private skill record must not cross the minimized effect projection: ' + unknownLogId);
        }
        assert.equal(joinedPoisonLog.kind, joinedPoisonEvent.kind);
        assert.equal(joinedPoisonLog.hasDetails, true);
        assert.equal(joinedPoisonLog.hasFormula, true);
        assert.equal(joinedPoisonEvent.temporalScope,
          'event_application_or_refresh_requires_lifecycle_reducer');
        assert.equal(joinedPoisonEvent.matchId, options.matchId);
        assert.equal(joinedPoisonEvent.source, 'pvp_battle_state.php');
        assert.equal(joinedPoisonEvent.effect, 'Poison');
        assert.equal(joinedPoisonEvent.effectSource?.status, 'single_field');
        assert.equal(joinedPoisonEvent.effectSource?.field, 'effect');
        assert.equal(joinedPoisonEvent.effectSource?.fieldState, 'nonempty_string');
        assert.equal(joinedPoisonEvent.durationFullTurnsSource?.status, 'single_field');
        assert.equal(joinedPoisonEvent.durationFullTurnsSource?.field, 'duration_full_turns');
        assert.equal(joinedPoisonEvent.durationFullTurnsSource?.fieldState, 'number_positive');
        assert.equal(Number.isSafeInteger(joinedPoisonEvent.durationFullTurns), true);
        assert.equal(joinedPoisonEvent.durationFullTurns, 3);
        const currentRecipient = options.currentRoster.find(unit =>
          options.nativeIdToBattleKey[unit.id] === 'ally:2');
        const currentPoisonActor = options.currentRoster.find(unit =>
          options.nativeIdToBattleKey[unit.id] === joinedPoisonEvent.actor.key);
        assert.ok(currentRecipient, 'R245 must preserve the mapped Poison recipient');
        assert.ok(currentPoisonActor, 'R245 must preserve the mapped Poison event actor');
        assert.equal(currentRecipient.side, joinedPoisonEvent.target.side);
        assert.equal(currentPoisonActor.side, joinedPoisonEvent.actor.side);
        assert.equal(currentRecipient.alive, true);
        assert.equal(currentPoisonActor.alive, true);
        assert.equal(currentRecipient.sourceFieldStates.poisonTurns, 'absent');
        assert.equal(currentRecipient.sourceFieldStates.poisoned, 'absent');
        assert.equal(Object.hasOwn(currentRecipient, 'poisonTurns'), false);
        assert.equal(Object.hasOwn(currentRecipient, 'poisoned'), false,
          'the observed baseline must remain unchanged when no Poison clock/flag is source-present');
        try {
          capturedPoisonHypothesisSet = LiveMechanicsHypothesisProvider.buildLiveMechanicsHypothesisSet({
            ...options,
            decisionModule: LiveHypothesisDecision
          });
          return capturedPoisonHypothesisSet;
        } catch (error) {
          capturedPoisonProviderError = {
            code: error?.code || null,
            message: error?.message || String(error)
          };
          throw error;
          }
        } catch (error) {
          capturedPoisonProviderError = {
            code: error?.code || null,
            message: error?.message || String(error)
          };
          throw error;
        }
      },
      chooseMove({ legalActions }) {
        return {
          chosenAction: legalActions[0],
          rankedActions: legalActions.map((action, index) => ({
            action,
            decisionScore: index === 0 ? 0.9 : 0.4
          }))
        };
      },
      hypothesisChooseMove({ state, legalActions }) {
        const recipient = state.combatants.find(unit => unit.id === 'game-client:ally:2');
        poisonHypothesisWorldTurns.push(
          recipient && Object.hasOwn(recipient, 'poisonTurns') ? recipient.poisonTurns : null
        );
        const poisoned = Number(recipient?.poisonTurns || 0) > 0;
        return {
          rankedActions: legalActions.map((action, index) => ({
            action,
            decisionScore: index === 0 ? (poisoned ? 0.1 : 0.8)
              : index === 1 ? (poisoned ? 0.8 : 0.2) : 0.05
          }))
        };
      },
      hypothesisScoreBasis: 'test_poison_sensitive_engine_world_scorer',
      transport: {
        async submit() {
          poisonSubmitCalls += 1;
          throw new Error('the development-shadow release lock must prevent submit()');
        }
      }
    });
    assert.equal(poisonTransportResult.status, 'shadow_only');
    assert.equal(poisonPayload.new_logs[0].details.formula.effect, 'Taunt',
      'the Engine callback demonstrably mutated the raw same-response Poison log');
    assert.ok(capturedPoisonEventEvidence);
    assert.ok(capturedPoisonHypothesisSet,
      'the real R245 callback must feed the typed same-response event into the maintained Poison provider; providerError='
        + JSON.stringify(capturedPoisonProviderError)
        + '; transportStatus=' + JSON.stringify(poisonTransportResult.decision?.liveHypothesisAnalysisStatus));
    const tauntTransportEvent = capturedPoisonEventEvidence.effectObservations
      .find(row => row.logId === 16);
    assert.equal(tauntTransportEvent?.effect, 'Taunt');
    assert.equal(tauntTransportEvent?.tauntSkill, 'Taunt',
      'R250 must derive the allowlisted discriminator from R246 row.skill.name; observed='
        + JSON.stringify(tauntTransportEvent));
    assert.equal(capturedPoisonHypothesisSet.coverage.hypothesisGroupCount, 1,
      'the recognized earlier Taunt event retains its independent caster-owned alternatives');
    assert.equal(capturedPoisonHypothesisSet.coverage.generatedScenarioCount, 3,
      'the incomplete same-recipient status blocks Poison worlds without suppressing the separate Taunt caster worlds');
    assert.equal(capturedPoisonHypothesisSet.coverage.theoreticalScenarioCount, 3);
    assert.deepEqual(capturedPoisonHypothesisSet.scenarios.map(scenario => {
      const caster = scenario.initialState.find(unit => unit.id === 'game-client:enemy:1');
      return [
        scenario.hypothesisTrace[0].groupId,
        scenario.hypothesisTrace[0].optionId,
        scenario.hypothesisTrace[0].evidenceClass,
        caster.tauntTurnsRemaining,
        caster.tauntSkipNextOwnerEnd,
        caster.tauntSource
      ];
    }), [
      ['taunt-caster-game-client:enemy:1-log-16', 'not-applied-or-expired-before-decision', 'simulator_assumption', 0, false, null],
      ['taunt-caster-game-client:enemy:1-log-16', 'active-caster-owned-one-action-taunt-fresh-latch', 'simulator_assumption', 1, true, 'Taunt'],
      ['taunt-caster-game-client:enemy:1-log-16', 'active-caster-owned-one-action-taunt-after-first-owner-end', 'simulator_assumption', 1, false, 'Taunt']
    ], 'only the Engine caster receives inactive, fresh-latch and consumed-latch Taunt alternatives');
    assert.ok(capturedPoisonHypothesisSet.scenarios.every(scenario => {
      const recipient = scenario.initialState.find(unit => unit.id === 'game-client:ally:2');
      return !Object.hasOwn(recipient, 'poisonTurns');
    }), 'the formula-less same-recipient status still blocks every speculative Poison counter patch');
    assert.equal(capturedPoisonHypothesisSet.coverage.truncated, false);
    assert.equal(capturedPoisonHypothesisSet.coverage.optionCoverageComplete, true);
    assert.equal(capturedPoisonHypothesisSet.coverage.mechanicCoverageComplete, false);
    assert.deepEqual(capturedPoisonHypothesisSet.coverage.unmodeledMechanics.map(row => [
      row.mechanic, row.sourceActorId, row.recipientId, row.disposition, row.eventLogIds
    ]), [
      ['Frostfire', 'game-client:enemy:1', 'game-client:ally:2',
        'application_total_damage_and_current_loadout_unresolved', [17]],
      ['Poison', 'game-client:enemy:1', 'game-client:ally:2', 'unbounded_application_or_refresh_clock', [14]],
      ['Taunt', 'game-client:enemy:1', 'game-client:ally:2', 'application_and_taunt_lifecycle_unresolved', [16]],
      ['Unclassified status', 'game-client:enemy:1', 'game-client:ally:2',
        'source_status_join_unresolved', [18]]
    ]);
    const baselinePoisonRecipient = capturedPoisonHypothesisSet.scenarios[0].initialState
      .find(unit => unit.id === 'game-client:ally:2');
    assert.equal(Object.hasOwn(baselinePoisonRecipient, 'poisonTurns'), false,
      'the incomplete same-recipient status evidence must not create an unsupported Poison counter patch');
    assert.equal(capturedPoisonHypothesisSet.hiddenStateSet.probabilitiesAssigned, false);
    assert.ok(capturedPoisonLegalActions && capturedPoisonLegalActions.length > 0,
      'the R245 callback uses the independently produced current-viewer legal candidate set');
    assert.equal(poisonTransportResult.decision.liveHypothesisAnalysisStatus.status, 'evaluated');
    assert.equal(poisonTransportResult.decision.liveHypothesisAnalysis.worldCount, 3);
    assert.equal(poisonTransportResult.decision.liveHypothesisAnalysis.candidateSetSource,
      'source_bound_native_provider_per_mechanics_world');
    assert.equal(poisonTransportResult.decision.liveHypothesisAnalysis.candidateSetUnchangedAcrossWorlds, true);
    assert.equal(poisonTransportResult.decision.liveHypothesisAnalysis.hypothesisSet.mechanicCoverage.complete, false);
    assert.equal(poisonTransportResult.decision.liveHypothesisAnalysis.hypothesisSet.mechanicCoverage.rankingScope,
      'enumerated_mechanics_only_unmodeled_states_remain');
    assert.deepEqual(poisonTransportResult.decision.liveHypothesisAnalysis.hypothesisSet.mechanicCoverage.unmodeledMechanics,
      capturedPoisonHypothesisSet.coverage.unmodeledMechanics);
    assert.equal(poisonTransportResult.decision.liveHypothesisAnalysis.recommendation.status,
      'conditional_candidate_with_unmodeled_mechanics');
    const conditionalRecommendation =
      poisonTransportResult.decision.liveHypothesisAnalysis.recommendation;
    assert.equal(typeof conditionalRecommendation.candidateHandle, 'string');
    assert.ok(Number.isFinite(conditionalRecommendation.conditionalModeledScore));
    assert.equal(conditionalRecommendation.mechanicCoverageComplete, false);
    assert.equal(conditionalRecommendation.modeledWorldCount, 3);
    assert.equal(conditionalRecommendation.qualification,
      'conditional_on_enumerated_mechanics_unmodeled_states_remain');
    assert.deepEqual(conditionalRecommendation.unmodeledMechanics,
      capturedPoisonHypothesisSet.coverage.unmodeledMechanics);
    assert.equal(Object.hasOwn(conditionalRecommendation, 'worstCaseScore'), false,
      'unmodeled Poison state must prevent any robust/worst-case score claim');
    assert.equal(conditionalRecommendation.liveSubmissionAuthorized, false);
    assert.equal(poisonTransportResult.decision.liveHypothesisAnalysis.rankedCandidates.every(row =>
      row.worstCaseScore === null), true);
    assert.deepEqual(poisonHypothesisWorldTurns, [null, null, null],
      'the real scorer sees all three Taunt worlds with the same unchanged, unclassified Poison recipient');
    assert.equal(poisonTransportResult.decision.liveHypothesisAnalysis.scenarioScoreBasis,
      'test_poison_sensitive_engine_world_scorer');
    assert.equal(poisonTransportResult.decision.liveHypothesisAnalysisStatus.scenarioScoreBasis,
      'test_poison_sensitive_engine_world_scorer');
    assert.deepEqual(poisonTransportResult.chosenAction, capturedPoisonLegalActions[0],
      'the displayed Shadow choice remains the baseline choice when mechanic coverage is incomplete');
    assert.equal(capturedPoisonEventEvidence.matchId, 7001);
    assert.equal(capturedPoisonEventEvidence.turnNo, 4);
    assert.equal(capturedPoisonEventEvidence.cursor.status, 'contiguous_response_batch_only');
    assert.equal(capturedPoisonEventEvidence.cursor.lastLogId, 18);
    assert.equal(capturedPoisonEventEvidence.effectObservations.length, 5);
    const formulaLessFrostfireEvent = capturedPoisonEventEvidence.effectObservations
      .find(row => row.logId === 18);
    assert.ok(formulaLessFrostfireEvent,
      'the parent status join retains formula-less status rows as unclassified evidence');
    assert.equal(formulaLessFrostfireEvent.kind, 'status');
    assert.equal(formulaLessFrostfireEvent.effect, null,
      'a formula-less Frostfire status row must not be promoted to the typed Frostfire event');
    assert.deepEqual(formulaLessFrostfireEvent.effectSource, {
      status: 'absent',
      field: null,
      fieldState: null,
      fieldStates: { effect: 'absent', curse: 'absent', status: 'absent' }
    });
    assert.equal(formulaLessFrostfireEvent.durationFullTurns, null);
    assert.deepEqual(formulaLessFrostfireEvent.durationFullTurnsSource, {
      status: 'absent',
      field: null,
      fieldState: null,
      fieldStates: { duration_full_turns: 'absent', duration_turns: 'absent' }
    });
    assert.deepEqual(formulaLessFrostfireEvent.actor, { key: 'enemy:1', side: 'enemy' });
    assert.deepEqual(formulaLessFrostfireEvent.target, { key: 'ally:2', side: 'ally' });
    assert.equal(Object.hasOwn(formulaLessFrostfireEvent, 'formula'), false);
    assert.equal(Object.hasOwn(formulaLessFrostfireEvent, 'rawDetails'), false);
    const formulaLessProjectionText = JSON.stringify(formulaLessFrostfireEvent);
    for (const secret of [
      'PRIVATE_FORMULA_LESS_FROSTFIRE_ACTOR',
      'PRIVATE_FORMULA_LESS_FROSTFIRE_TARGET',
      'PRIVATE_FORMULA_LESS_FROSTFIRE_SKILL',
      'private-formula-less-frostfire-event-content',
      'private-formula-less-frostfire-event-datetime'
    ]) {
      assert.equal(formulaLessProjectionText.includes(secret), false,
        'unclassified formula-less status evidence must omit raw server values');
    }
    const poisonEvent = capturedPoisonEventEvidence.effectObservations.find(row => row.logId === 14);
    assert.deepEqual({
      source: poisonEvent.source,
      kind: poisonEvent.kind,
      matchId: poisonEvent.matchId,
      logId: poisonEvent.logId,
      effect: poisonEvent.effect,
      durationFullTurns: poisonEvent.durationFullTurns,
      temporalScope: poisonEvent.temporalScope
    }, {
      source: 'pvp_battle_state.php',
      kind: 'status',
      matchId: 7001,
      logId: 14,
      effect: 'Poison',
      durationFullTurns: 3,
      temporalScope: 'event_application_or_refresh_requires_lifecycle_reducer'
    }, 'Poison event projection retains endpoint, event, match, cursor and event-time duration binding');
    assert.deepEqual(poisonEvent.effectSource, {
      status: 'single_field',
      field: 'effect',
      fieldState: 'nonempty_string',
      fieldStates: {
        effect: 'nonempty_string',
        curse: 'absent',
        status: 'absent'
      }
    });
    assert.deepEqual(poisonEvent.durationFullTurnsSource, {
      status: 'single_field',
      field: 'duration_full_turns',
      fieldState: 'number_positive',
      fieldStates: {
        duration_full_turns: 'number_positive',
        duration_turns: 'absent'
      }
    });
    assert.equal(Object.hasOwn(poisonEvent.effectSource, 'value'), false);
    assert.equal(Object.hasOwn(poisonEvent.durationFullTurnsSource, 'value'), false);
    assert.deepEqual(poisonEvent.actor, { key: 'enemy:1', side: 'enemy' });
    const tauntEvent = capturedPoisonEventEvidence.effectObservations.find(row => row.logId === 16);
    assert.ok(tauntEvent, 'same-response Taunt passive evidence must reach the R245 hypothesis callback');
    assert.equal(tauntEvent.kind, 'passive');
    assert.equal(tauntEvent.effect, 'Taunt');
    assert.equal(tauntEvent.tauntSkill, 'Taunt',
      'R250 carries only the exact allowlisted Taunt skill identity needed by the provider');
    assert.equal(tauntEvent.rampageHowl, false);
    assert.equal(Object.hasOwn(tauntEvent, 'skill'), false,
      'the minimized effect projection never retains the raw skill name');
    assert.deepEqual(tauntEvent.effectSource, {
      status: 'single_field', field: 'effect', fieldState: 'nonempty_string',
      fieldStates: { effect: 'nonempty_string', curse: 'absent', status: 'absent' }
    });
    assert.deepEqual(tauntEvent.actor, { key: 'enemy:1', side: 'enemy' });
    assert.deepEqual(tauntEvent.target, { key: 'ally:2', side: 'ally' });
    assert.equal(Object.hasOwn(tauntEvent, 'formula'), false);
    assert.equal(Object.hasOwn(tauntEvent, 'rawDetails'), false);
    const tauntProjectionText = JSON.stringify(tauntEvent);
    for (const secret of [
      'PRIVATE_TAUNT_ACTOR', 'PRIVATE_TAUNT_LOGGED_TARGET', 'PRIVATE_TAUNT_SKILL',
      'PRIVATE_TAUNT_FORMULA', 'private-taunt-event-content', 'private-taunt-event-datetime'
    ]) {
      assert.equal(tauntProjectionText.includes(secret), false,
        'the Taunt event projection must not retain ' + secret);
    }

    // Frostfire must cross the same real transport boundary as Poison/Bleed/
    // Burn/Taunt, while the provider keeps it explicitly unmodeled until
    // source-backed total damage and current-loadout confirmation exist.
    const frostfireEvent = capturedPoisonEventEvidence.effectObservations.find(row => row.logId === 17);
    assert.ok(frostfireEvent, 'the real R250 transport must preserve a same-response Frostfire event');
    assert.deepEqual({
      source: frostfireEvent.source,
      kind: frostfireEvent.kind,
      matchId: frostfireEvent.matchId,
      logId: frostfireEvent.logId,
      effect: frostfireEvent.effect,
      durationFullTurns: frostfireEvent.durationFullTurns,
      temporalScope: frostfireEvent.temporalScope
    }, {
      source: 'pvp_battle_state.php',
      kind: 'status',
      matchId: 7001,
      logId: 17,
      effect: 'Frostfire',
      durationFullTurns: null,
      temporalScope: 'event_application_or_refresh_requires_lifecycle_reducer'
    }, 'Frostfire must retain source, event, match and cursor identity without inventing an application clock');
    assert.deepEqual(frostfireEvent.effectSource, {
      status: 'single_field',
      field: 'effect',
      fieldState: 'nonempty_string',
      fieldStates: { effect: 'nonempty_string', curse: 'absent', status: 'absent' }
    });
    assert.deepEqual(frostfireEvent.durationFullTurnsSource, {
      status: 'absent',
      field: null,
      fieldState: null,
      fieldStates: { duration_full_turns: 'absent', duration_turns: 'absent' }
    });
    assert.deepEqual(frostfireEvent.actor, { key: 'enemy:1', side: 'enemy' });
    assert.deepEqual(frostfireEvent.target, { key: 'ally:2', side: 'ally' });
    assert.equal(Object.hasOwn(frostfireEvent, 'formula'), false);
    assert.equal(Object.hasOwn(frostfireEvent, 'rawDetails'), false);
    const frostfireProjectionText = JSON.stringify(frostfireEvent);
    for (const secret of [
      'PRIVATE_FROSTFIRE_ACTOR', 'PRIVATE_FROSTFIRE_TARGET', 'PRIVATE_FROSTFIRE_SKILL',
      'PRIVATE_FROSTFIRE_FORMULA', 'private-frostfire-event-content',
      'private-frostfire-event-datetime'
    ]) {
      assert.equal(frostfireProjectionText.includes(secret), false,
        'the Frostfire event projection must not retain ' + secret);
    }
    assert.deepEqual(poisonEvent.target, { key: 'ally:2', side: 'ally' });
    assert.equal(Object.hasOwn(poisonEvent, 'formula'), false);
    assert.equal(Object.hasOwn(poisonEvent, 'rawDetails'), false);
    const poisonProjectionText = JSON.stringify(poisonEvent);
    for (const secret of [
      'PRIVATE_ACTOR_NAME', 'PRIVATE_TARGET_NAME', 'PRIVATE_SKILL_NAME',
      'PRIVATE_FORMULA_VALUE', 'private-event-content', 'private-event-datetime'
    ]) {
      assert.equal(poisonProjectionText.includes(secret), false,
        'the effect-observation transport projection must not retain ' + secret);
    }
    const unknownEffectEvent = capturedPoisonEventEvidence.effectObservations.find(row => row.logId === 15);
    assert.ok(unknownEffectEvent);
    assert.equal(unknownEffectEvent.effect, null,
      'only the exact supported Poison label is projected into the current live hypothesis input');
    assert.deepEqual(unknownEffectEvent.effectSource, {
      status: 'single_field',
      field: 'effect',
      fieldState: 'nonempty_string',
      fieldStates: {
        effect: 'nonempty_string',
        curse: 'absent',
        status: 'absent'
      }
    });
    const unknownEffectText = JSON.stringify(unknownEffectEvent);
    for (const secret of [
      'PRIVATE_UNKNOWN_EFFECT_SENTINEL', 'PRIVATE_UNKNOWN_ACTOR',
      'PRIVATE_UNKNOWN_TARGET', 'PRIVATE_UNKNOWN_SKILL',
      'PRIVATE_UNKNOWN_FORMULA', 'private-unknown-effect-content',
      'private-unknown-effect-datetime'
    ]) {
      assert.equal(unknownEffectText.includes(secret), false,
        'unknown effect projection must omit arbitrary server values: ' + secret);
    }
    assert.equal(poisonTransportResult.submission.requestSent, false);
    assert.equal(poisonTransportResult.submission.status, 'disabled');
    assert.equal(poisonSubmitCalls, 0);

    // Isolate the source-present Poison negative controls from the independent
    // Taunt event above; otherwise Taunt would correctly keep the overall
    // mechanics set non-null even when Poison itself is already source-present.
    const sourcePresentPoisonEvidence = {
      ...capturedPoisonOptions.eventEvidence,
      cursor: {
        assessed: true, status: 'contiguous_response_batch_only',
        sinceLogId: 13, lastLogId: 14, expectedLogCount: 1,
        observedLogCount: 1, missingLogIds: []
      },
      logRows: capturedPoisonOptions.eventEvidence.logRows.filter(row => row.logId === 14),
      effectObservations: capturedPoisonOptions.eventEvidence.effectObservations
        .filter(row => row.logId === 14)
    };

    // Source-present Poison fields, including malformed/null/accessor metadata,
    // suppress event-time duration hypotheses rather than allowing a patch to
    // overwrite observed state. The positive baseline above is genuinely absent.
    for (const sourceVariant of [
      {
        turns: 2, poisoned: true,
        states: { poisonTurns: 'number_positive', poisoned: 'boolean_true' }
      },
      {
        turns: null, poisoned: false,
        states: { poisonTurns: 'null', poisoned: 'boolean_false' }
      },
      {
        turns: undefined, poisoned: undefined,
        states: { poisonTurns: 'accessor', poisoned: 'absent' }
      }
    ]) {
      const sourcePresentRoster = structuredClone(capturedPoisonOptions.currentRoster);
      const sourceRecipient = sourcePresentRoster.find(unit =>
        capturedPoisonOptions.nativeIdToBattleKey[unit.id] === 'ally:2');
      assert.ok(sourceRecipient);
      sourceRecipient.sourceFieldStates = {
        ...sourceRecipient.sourceFieldStates,
        ...sourceVariant.states
      };
      if (sourceVariant.turns !== undefined) sourceRecipient.poisonTurns = sourceVariant.turns;
      if (sourceVariant.poisoned !== undefined) sourceRecipient.poisoned = sourceVariant.poisoned;
      const sourcePresentHypotheses = LiveMechanicsHypothesisProvider.buildLiveMechanicsHypothesisSet({
        ...capturedPoisonOptions,
        currentRoster: sourcePresentRoster,
        eventEvidence: sourcePresentPoisonEvidence,
        decisionModule: LiveHypothesisDecision
      });
      assert.equal(sourcePresentHypotheses, null,
        'source-present Poison state must not be overwritten by event-duration alternatives');
    }

    // Conflicting alias fields remain visible as finite source-state enums,
    // while the convenience identity/duration stay unresolved. That prevents
    // the live Poison hypothesis consumer from guessing an alias precedence.
    const ambiguousPoisonPayload = structuredClone(poisonPayload);
    ambiguousPoisonPayload.last_log_id = 16;
    ambiguousPoisonPayload.new_logs = [{
      id: 15,
      datetime: 'private-valid-poison-event-datetime',
      content: 'private-valid-poison-event-content',
      details: {
        kind: 'status',
        actor: { key: 'enemy:1', side: 'enemy', name: 'PRIVATE_VALID_POISON_ACTOR' },
        target: { key: 'ally:2', side: 'ally', name: 'PRIVATE_VALID_POISON_TARGET' },
        skill: { name: 'PRIVATE_VALID_POISON_SKILL' },
        formula: {
          effect: 'Poison',
          duration_full_turns: 3,
          privateFormulaField: 'PRIVATE_VALID_POISON_FORMULA'
        }
      }
    }, {
      id: 16,
      datetime: 'private-ambiguous-event-datetime',
      content: 'private-ambiguous-event-content',
      details: {
        kind: 'status',
        actor: { key: 'enemy:1', side: 'enemy', name: 'PRIVATE_AMBIGUOUS_ACTOR' },
        target: { key: 'ally:2', side: 'ally', name: 'PRIVATE_AMBIGUOUS_TARGET' },
        skill: { name: 'PRIVATE_AMBIGUOUS_SKILL' },
        formula: {
          effect: null,
          curse: 'Poison',
          duration_full_turns: 0,
          duration_turns: 3,
          privateFormulaField: 'PRIVATE_AMBIGUOUS_FORMULA'
        }
      }
    }];
    let ambiguousPoisonEventEvidence = null;
    let ambiguousPoisonHypothesisSet = undefined;
    let ambiguousPoisonSubmitCalls = 0;
    const ambiguousPoisonTransportResult = await actionTransport.runGameClientEngineTurn({
      payload: ambiguousPoisonPayload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 16,
      sinceLogId: 14,
      expectedTurnNo: 4,
      engineInputProvider: ({ payload: state, pageUserId, myBattleSide }) =>
        gameClientState.buildGameClientNativeEngineInput({
          payload: state, pageUserId, myBattleSide
        }),
      legalActionsProvider: (roster, actorId, context) => provider(roster, actorId, context),
      hypothesisAnalysisProvider(options) {
        ambiguousPoisonEventEvidence = options.eventEvidence;
        ambiguousPoisonHypothesisSet = LiveMechanicsHypothesisProvider.buildLiveMechanicsHypothesisSet({
          ...options,
          decisionModule: LiveHypothesisDecision
        });
        return ambiguousPoisonHypothesisSet;
      },
      chooseMove({ legalActions }) {
        return { chosenAction: legalActions[0] };
      },
      transport: {
        async submit() {
          ambiguousPoisonSubmitCalls += 1;
          throw new Error('the development-shadow release lock must prevent submit()');
        }
      }
    });
    assert.equal(ambiguousPoisonTransportResult.status, 'shadow_only');
    assert.ok(ambiguousPoisonEventEvidence);
    assert.equal(ambiguousPoisonEventEvidence.effectObservations.length, 2);
    assert.equal(ambiguousPoisonEventEvidence.logRows.length, 2);
    const validPoisonEvent = ambiguousPoisonEventEvidence.effectObservations
      .find(row => row.logId === 15);
    assert.ok(validPoisonEvent);
    assert.equal(validPoisonEvent.effect, 'Poison');
    assert.equal(validPoisonEvent.durationFullTurns, 3);
    assert.equal(validPoisonEvent.effectSource.status, 'single_field');
    const ambiguousPoisonEvent = ambiguousPoisonEventEvidence.effectObservations
      .find(row => row.logId === 16);
    assert.ok(ambiguousPoisonEvent);
    assert.equal(ambiguousPoisonEvent.effect, null);
    assert.equal(ambiguousPoisonEvent.durationFullTurns, null);
    assert.deepEqual(ambiguousPoisonEvent.effectSource, {
      status: 'ambiguous_multiple_fields',
      field: null,
      fieldState: null,
      fieldStates: {
        effect: 'null',
        curse: 'nonempty_string',
        status: 'absent'
      }
    });
    assert.deepEqual(ambiguousPoisonEvent.durationFullTurnsSource, {
      status: 'ambiguous_multiple_fields',
      field: null,
      fieldState: null,
      fieldStates: {
        duration_full_turns: 'number_zero',
        duration_turns: 'number_positive'
      }
    });
    assert.equal(Object.hasOwn(ambiguousPoisonEvent.effectSource, 'value'), false);
    assert.equal(Object.hasOwn(ambiguousPoisonEvent.durationFullTurnsSource, 'value'), false);
    assert.deepEqual(Object.keys(ambiguousPoisonEvent.effectSource).sort(),
      ['field', 'fieldState', 'fieldStates', 'status']);
    assert.deepEqual(Object.keys(ambiguousPoisonEvent.durationFullTurnsSource).sort(),
      ['field', 'fieldState', 'fieldStates', 'status']);
    assert.ok(ambiguousPoisonHypothesisSet,
      'a mapped ambiguous status remains source-linked diagnostic evidence instead of disappearing');
    assert.equal(ambiguousPoisonHypothesisSet.coverage.hypothesisGroupCount, 0,
      'an ambiguous same-recipient status blocks the valid Poison event from creating a partial world set');
    assert.equal(ambiguousPoisonHypothesisSet.coverage.generatedScenarioCount, 1);
    assert.equal(ambiguousPoisonHypothesisSet.coverage.theoreticalScenarioCount, 1);
    assert.equal(ambiguousPoisonHypothesisSet.coverage.truncated, false);
    assert.equal(ambiguousPoisonHypothesisSet.coverage.optionCoverageComplete, true);
    assert.equal(ambiguousPoisonHypothesisSet.coverage.mechanicCoverageComplete, false);
    assert.deepEqual(ambiguousPoisonHypothesisSet.coverage.unmodeledMechanics.map(row => [
      row.mechanic, row.sourceActorId, row.recipientId, row.disposition, row.eventLogIds
    ]), [
      ['Poison', 'game-client:enemy:1', 'game-client:ally:2',
        'unbounded_application_or_refresh_clock', [15]],
      ['Unclassified status', 'game-client:enemy:1', 'game-client:ally:2',
        'source_status_classification_ambiguous', [16]]
    ]);
    const ambiguousBaselineRecipient = ambiguousPoisonHypothesisSet.scenarios[0].initialState
      .find(unit => unit.id === 'game-client:ally:2');
    assert.equal(Object.hasOwn(ambiguousBaselineRecipient, 'poisonTurns'), false,
      'ambiguous effect/duration aliases must not be resolved into a guessed Poison counter patch');
    const ambiguousProjectionText = JSON.stringify(ambiguousPoisonEvent);
    for (const secret of [
      'PRIVATE_AMBIGUOUS_ACTOR', 'PRIVATE_AMBIGUOUS_TARGET', 'PRIVATE_AMBIGUOUS_SKILL',
      'PRIVATE_AMBIGUOUS_FORMULA', 'private-ambiguous-event-content',
      'private-ambiguous-event-datetime'
    ]) {
      assert.equal(ambiguousProjectionText.includes(secret), false,
        'ambiguous event projection must omit ' + secret);
    }
    assert.equal(ambiguousPoisonTransportResult.submission.requestSent, false);
    assert.equal(ambiguousPoisonTransportResult.submission.status, 'disabled');
    assert.equal(ambiguousPoisonSubmitCalls, 0);
  }

  // End-to-end current-viewer Revive composition. This is a synthetic same-response
  // fixture to exercise maintained wiring, not a historical candidate receipt:
  // R244 builds the complete same-response roster; R420 binds me.skills;
  // R385 evaluates the R189 no-resource rule; R423 enumerates the defeated ally;
  // R442 (through R443/R445) supplies the exact Revive token/expiry envelope;
  // R553 validates the full candidate; R245 only builds a request object below.
  // No transport is created and no POST is sent.
  function currentGetReviveCase(deadTargetOverrides = {}, deadTargetSlots = [2], mutatePayload = null, mutateAfterSnapshot = null) {
    const deadTargetSlotSet = new Set(deadTargetSlots);
    const payload = battlePayload();
    const allies = {};
    for (let slot = 1; slot <= 5; slot += 1) {
      const actor = slot === 1;
      const deadTarget = deadTargetSlotSet.has(slot);
      allies[String(slot)] = {
        key: 'ally:' + slot,
        ...(actor ? { user_id: 'u-1' } : {}),
        alive: deadTarget ? false : true,
        hp: deadTarget ? 0 : 100,
        hp_max: 100,
        shield: 0,
        role: actor ? 'Cleric' : 'Warrior',
        ...(actor ? {
          advanced_class_name: 'Cleric',
          tokens: 40,
          tokens_max: 40,
          advanced_resource: 0,
          advanced_resource_max: 100,
          advanced_resource_name: 'Grace'
        } : {}),
        ...(deadTarget ? deadTargetOverrides : {})
      };
    }
    const enemies = {};
    for (let slot = 1; slot <= 5; slot += 1) {
      enemies[String(slot)] = {
        key: 'enemy:' + slot,
        alive: true,
        hp: 100,
        hp_max: 100,
        shield: 0,
        role: 'Warrior',
        advanced_class_name: 'Warrior'
      };
    }
    payload.me = {
      ...payload.me,
      user_id: 'u-1',
      in_match: true,
      alive: true,
      tokens: 40,
      advanced_resource: 0,
      advanced_resource_max: 100,
      skills: [{
        id: 'live-revive-0',
        name: 'Revive',
        type: 'revive',
        target: 'ally_dead',
        cost: 10,
        resource_cost: 0,
        requires_full_resource: 0
      }]
    };
    payload.turn = { user_id: 'u-1', side: 'ally', key: 'ally:1' };
    payload.teams = {
      ally: { players_by_num: allies },
      enemy: { players_by_num: enemies }
    };
    if (typeof mutatePayload === 'function') mutatePayload(payload);

    // Match the maintained readBattleState() contract: R244 receives the
    // unmodified graph produced by JSON.parse / native Response.json().
    const parsedPayload = JSON.parse(JSON.stringify(payload));
    const state = gameClientState.normalizeGameClientBattleState(parsedPayload, {
      pageUserId: 'u-1', myBattleSide: 'ally'
    });
    gameClientState.freezeNormalizedR244State(state);
    const root = {
      matchId: state.match.matchId,
      lastLogId: state.stream.lastLogId,
      turnNo: state.match.turnNo,
      actorBattleKey: state.turn.key,
      viewerUserId: state.me.userId,
      viewerSide: state.turn.side
    };
    const bridge = gameClientState.buildGameClientNativeEngineInput({
      payload: parsedPayload, pageUserId: 'u-1', myBattleSide: 'ally'
    });
    if (typeof mutateAfterSnapshot === 'function') mutateAfterSnapshot(parsedPayload);
    const descriptorBinding = R420.createCurrentViewerSkillDescriptorBinding({
      ...root,
      pageUserId: 'u-1',
      pageUserIdType: state.decision.pageUserIdType,
      skills: state.me.skills
    });
    const provider = CurrentViewerActionProvider.createCurrentViewerNativeLegalActionProvider();
    const providerContext = {
      ...bridge.context,
      gameClientNormalizedState: state,
      gameClientState: parsedPayload,
      gameClientBattleSide: 'ally',
      gameClientActorBattleKey: bridge.actorBattleKey,
      gameClientActorId: bridge.actorId,
      gameClientActorUserId: 'u-1',
      gameClientPageUserId: 'u-1',
      gameClientNativeIdToBattleKey: bridge.nativeIdToBattleKey,
      gameClientIsSoloBattle: false,
      rootConstruction: root,
      currentViewerSkillDescriptorBinding: descriptorBinding
    };
    const legalActions = provider(bridge.roster, bridge.actorId, providerContext);
    const deadTargetNativeIds = deadTargetSlots.map(slot =>
      Object.keys(bridge.nativeIdToBattleKey)
        .find(id => bridge.nativeIdToBattleKey[id] === 'ally:' + slot)
    );
    assert.equal(deadTargetNativeIds.every(Boolean), true,
      'every defeated same-side fixture row must bind to one native roster identity');
    return {
      payload: parsedPayload, state, bridge, legalActions, provider, providerContext,
      deadTargetNativeId: deadTargetNativeIds[0],
      deadTargetNativeIds
    };
  }

  const directR423ReviveTargetProvider = R423.createCurrentViewerR244TargetProviderR423({
    normalizeGameClientBattleState: gameClientState.normalizeGameClientBattleState,
    readNormalizedSourceFieldState: gameClientState.readNormalizedR244SourceFieldState,
    resolveCurrentViewerSkillDescriptorBinding: R420.resolveCurrentViewerSkillDescriptorBinding
  });
  function directR423ReviveProjection(fixture) {
    const actor = fixture.bridge.roster.find(unit => unit.id === fixture.bridge.actorId);
    return directR423ReviveTargetProvider({
      roster: fixture.bridge.roster,
      actor,
      skill: { name: 'Revive', kind: 'revive' },
      context: {
        ...fixture.providerContext,
        runtimeProviderCallbackBinding: { callbackKind: 'targetProvider' }
      }
    });
  }
  function assertIncompleteR423ReviveProjection(fixture, label) {
    const result = directR423ReviveProjection(fixture);
    assert.equal(result.status, 'unresolved',
      label + ': the missing prior recipient-owner-turn clock remains a blocker');
    const projection = result.reviveRecipientStateProjection;
    assert.ok(projection, label + ': malformed provenance retains an explicit diagnostic projection');
    assert.equal(projection.completeness, 'incomplete',
      label + ': uninspectable source metadata cannot produce a complete recipient projection');
    assert.ok(projection.recipients.some(row => [
      row.hpSourceState, row.aliveSourceState, row.maxHpSourceState, row.shieldSourceState
    ].includes('uninspectable')),
    label + ': the affected recipient source state is explicitly uninspectable');
    return projection;
  }

  // The normalized R244 row preserves source-member types from the same
  // parsed response. This internal null-prototype map is the provenance source
  // R423 must use; Engine-roster metadata is only an identity/value bridge.
  {
    const fixture = currentGetReviveCase();
    const responseTarget = fixture.state.teams.ally.find(unit => unit.key === 'ally:2');
    assert.ok(responseTarget && responseTarget.sourceFieldStates);
    assert.equal(Object.getPrototypeOf(responseTarget.sourceFieldStates), null,
      'R244 source member types are held in an internal null-prototype map');
    assert.equal(Object.isFrozen(responseTarget.sourceFieldStates), true,
      'R244 source member types are immutable after normalization');
    assert.deepEqual({ ...responseTarget.sourceFieldStates }, {
      hp: 'number_zero',
      alive: 'boolean_false',
      hp_max: 'number_positive',
      shield: 'number_zero',
      reviveShieldAmount: 'absent',
      reviveShieldTurns: 'absent'
    });
    assert.equal(gameClientState.readNormalizedR244SourceFieldState(responseTarget, 'hp'), 'number_zero',
      'the trusted reader recognizes the exact R244 normalized row');
    assert.equal(gameClientState.readNormalizedR244SourceFieldState(
      structuredClone(responseTarget), 'hp'
    ), 'uninspectable',
    'a structurally identical clone cannot inherit response-provenance identity');
    const forgedResponseRow = new Proxy(responseTarget, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'sourceFieldStates') {
          return {
            configurable: true, enumerable: true, writable: true,
            value: { hp: 'number_positive' }
          };
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
      getPrototypeOf() { return null; }
    });
    assert.equal(gameClientState.readNormalizedR244SourceFieldState(forgedResponseRow, 'hp'), 'uninspectable',
      'a Proxy cannot forge R244 response identity with a plausible descriptor or prototype report');
  }

  function assertResponseBoundIncompleteProjection(fixture, expectedHpState, label) {
    const result = directR423ReviveProjection(fixture);
    assert.equal(result.status, 'unresolved',
      label + ': the prior Revive recipient-owner-turn clock remains unresolved');
    const projection = result.reviveRecipientStateProjection;
    assert.ok(projection, label + ': malformed response provenance retains a diagnostic projection');
    assert.equal(projection.completeness, 'incomplete',
      label + ': a non-JSON-number HP observation cannot be promoted to a complete target domain');
    assert.ok(projection.recipients.some(row => row.hpSourceState === expectedHpState),
      label + ': projection must retain the source type from the parsed same-response roster');
    return projection;
  }

  // A page-supplied Engine-input adapter can fabricate a plausible own-data
  // sourceFieldStates descriptor, get value and has answer. The actual response
  // contains numeric-string HP, so R244's trusted same-response map says
  // nonempty_string. R423 must ignore every Engine-roster source-map trap.
  {
    const fixture = currentGetReviveCase({ hp: '0' });
    const responseTarget = fixture.state.teams.ally.find(unit => unit.key === 'ally:2');
    assert.equal(responseTarget.sourceFieldStates.hp, 'nonempty_string');
    assert.equal(responseTarget.hp, 0,
      'R244 may keep the numeric display projection without changing wire type');

    const targetIndex = fixture.bridge.roster.findIndex(unit =>
      fixture.bridge.nativeIdToBattleKey[unit.id] === 'ally:2');
    const target = fixture.bridge.roster[targetIndex];
    const fabricatedMap = Object.assign(Object.create(null), target.sourceFieldStates, {
      hp: 'number_zero'
    });
    let descriptorCalls = 0;
    let getCalls = 0;
    let hasCalls = 0;
    let prototypeCalls = 0;
    fixture.bridge.roster[targetIndex] = new Proxy(target, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'sourceFieldStates') {
          descriptorCalls += 1;
          return {
            configurable: true, enumerable: true, writable: true, value: fabricatedMap
          };
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
      get(target, key, receiver) {
        if (key === 'sourceFieldStates') {
          getCalls += 1;
          return fabricatedMap;
        }
        return Reflect.get(target, key, receiver);
      },
      has(target, key) {
        if (key === 'sourceFieldStates') {
          hasCalls += 1;
          return false;
        }
        return Reflect.has(target, key);
      },
      getPrototypeOf(target) {
        prototypeCalls += 1;
        return Reflect.getPrototypeOf(target);
      }
    });

    const projection = assertResponseBoundIncompleteProjection(
      fixture, 'nonempty_string', 'fabricated own Engine source-map descriptor'
    );
    assert.equal(projection.recipients.some(row => row.hpSourceState === 'number_zero'), false,
      'fabricated Engine metadata cannot overwrite the original parsed-response source type');
    assert.equal(descriptorCalls, 0,
      'R423 never asks the Engine roster for a sourceFieldStates descriptor');
    assert.equal(getCalls, 0,
      'R423 never reads Engine roster sourceFieldStates through Proxy get');
    assert.equal(hasCalls, 0,
      'R423 never reads Engine roster sourceFieldStates through Proxy has');
    assert.equal(prototypeCalls, 0,
      'R423 does not inspect Engine roster prototype ancestry for source evidence');
  }

  // An inherited Engine-roster map is equally untrusted. A Proxy that reports
  // null from getPrototypeOf can hide the inherited fabricated field state;
  // R423 must still use the original response-derived nonempty_string type.
  {
    const fixture = currentGetReviveCase({ hp: '0' });
    const responseTarget = fixture.state.teams.ally.find(unit => unit.key === 'ally:2');
    assert.equal(responseTarget.sourceFieldStates.hp, 'nonempty_string');

    const targetIndex = fixture.bridge.roster.findIndex(unit =>
      fixture.bridge.nativeIdToBattleKey[unit.id] === 'ally:2');
    const target = fixture.bridge.roster[targetIndex];
    const originalPrototype = Object.getPrototypeOf(target);
    const inheritedPrototype = Object.create(originalPrototype);
    const fabricatedMap = Object.assign(Object.create(null), target.sourceFieldStates, {
      hp: 'number_zero'
    });
    Object.defineProperty(inheritedPrototype, 'sourceFieldStates', {
      configurable: true, enumerable: true, writable: true, value: fabricatedMap
    });
    delete target.sourceFieldStates;
    Object.setPrototypeOf(target, inheritedPrototype);

    let descriptorCalls = 0;
    let getCalls = 0;
    let hasCalls = 0;
    let prototypeCalls = 0;
    fixture.bridge.roster[targetIndex] = new Proxy(target, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'sourceFieldStates') {
          descriptorCalls += 1;
          return undefined;
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
      get(target, key, receiver) {
        if (key === 'sourceFieldStates') {
          getCalls += 1;
          return fabricatedMap;
        }
        return Reflect.get(target, key, receiver);
      },
      has(target, key) {
        if (key === 'sourceFieldStates') {
          hasCalls += 1;
          return false;
        }
        return Reflect.has(target, key);
      },
      getPrototypeOf() {
        prototypeCalls += 1;
        return null;
      }
    });

    const projection = assertResponseBoundIncompleteProjection(
      fixture, 'nonempty_string', 'hidden inherited Engine source map'
    );
    assert.equal(projection.recipients.some(row => row.hpSourceState === 'number_zero'), false,
      'an inherited Engine source map cannot certify the raw response type');
    assert.equal(descriptorCalls, 0,
      'R423 never queries the Engine roster source-map descriptor');
    assert.equal(getCalls, 0,
      'R423 never reads the inherited Engine source map');
    assert.equal(hasCalls, 0,
      'R423 never invokes the Engine Proxy has trap');
    assert.equal(prototypeCalls, 0,
      'R423 does not depend on a Proxy prototype answer for response provenance');
  }

  // An exhaustive empty Revive target partition is complete without
  // demanding prior shield values from living allies. The empty set remains
  // empty and the full source roster is still accounted for.
  {
    const emptyRevive = currentGetReviveCase({}, []);
    const emptyTargetSet = directR423ReviveProjection(emptyRevive);
    assert.equal(emptyTargetSet.complete, true,
      'an empty defeated-ally partition is a complete R423 target set');
    assert.deepEqual(emptyTargetSet.targets, [],
      'empty Revive target enumeration must not create a synthetic target');
    assert.deepEqual(emptyTargetSet.coverage.eligibleUnitIds, []);
    assert.equal(emptyTargetSet.coverage.evaluatedUnitIds.length, emptyRevive.bridge.roster.length,
      'the empty partition still accounts for the complete same-response roster');
    assert.equal(emptyTargetSet.coverage.excludedUnits.length, emptyRevive.bridge.roster.length);
    assert.equal(emptyTargetSet.reviveRecipientStateProjection.completeness, 'complete',
      'an exhaustive empty target partition is complete without requiring prior state on living allies');
    const emptyDisposition = emptyRevive.legalActions._nativeDecisionMetadata.skillDispositionReport
      .find(row => row.skillName === 'Revive');
    assert.equal(emptyRevive.legalActions.some(action => action.skill?.name === 'Revive'), false,
      'an empty eligible recipient set must not manufacture a native Revive action');
    assert.equal(emptyDisposition.status, 'excluded',
      'a complete empty recipient set is excluded for having no candidates, not unresolved');
    assert.equal(emptyDisposition.reasonCode, 'no_target_candidates');
    assert.equal(emptyDisposition.targetCandidateCount, 0);
    assert.deepEqual(emptyDisposition.targetCoverage.eligibleUnitIds, []);
    assert.equal(emptyDisposition.reviveRecipientStateProjection.completeness, 'complete',
      'the complete empty recipient projection remains separate from R489 candidate coverage');
    assert.equal(Object.hasOwn(emptyDisposition, 'reviveRecipientStateCoverage'), false,
      'the empty candidate set does not become an R489 prior-state coverage receipt');
  }

  {
    const traps = { get: 0, ownKeys: 0, getOwnPropertyDescriptor: 0, getPrototypeOf: 0, has: 0 };
    const replacementSkills = new Proxy([], {
      get() { traps.get += 1; throw new Error('post-callback raw me.skills must not be read'); },
      ownKeys() { traps.ownKeys += 1; throw new Error('post-callback raw me.skills ownKeys must not run'); },
      getOwnPropertyDescriptor() {
        traps.getOwnPropertyDescriptor += 1;
        throw new Error('post-callback raw me.skills descriptors must not be read');
      },
      getPrototypeOf() {
        traps.getPrototypeOf += 1;
        throw new Error('post-callback raw me.skills prototype must not be read');
      },
      has() { traps.has += 1; throw new Error('post-callback raw me.skills has trap must not run'); }
    });
    const postCallbackMutation = currentGetReviveCase({}, [2], null, payload => {
      Object.defineProperty(payload.me, 'skills', {
        configurable: true, enumerable: true, writable: true, value: replacementSkills
      });
    });
    assert.ok(postCallbackMutation.state.me.skills.some(skill => skill.name === 'Revive'));
    assert.equal(Object.isFrozen(postCallbackMutation.state), true);
    const sealedInventoryDisposition = postCallbackMutation.legalActions._nativeDecisionMetadata
      .skillDispositionReport.find(row => row.skillName === 'Revive');
    assert.ok(sealedInventoryDisposition,
      'the Native catalog retains the original pre-callback Revive inventory row');
    assert.equal(sealedInventoryDisposition.status, 'unresolved',
      'the original Revive row remains visible and unresolved when prior shield-clock evidence is absent');
    assert.equal(sealedInventoryDisposition.reasonCode, 'target_set_input_unknown',
      'R423 consumes the same pre-callback R244 roster while retaining the unrelated missing prior-state blocker');
    assert.deepEqual(traps, { get: 0, ownKeys: 0, getOwnPropertyDescriptor: 0, getPrototypeOf: 0, has: 0 },
      'no Native consumer may inspect the callback-replaced raw me.skills graph');
  }

  const currentGetRevive = currentGetReviveCase();
  const currentGetReviveActor = currentGetRevive.bridge.roster
    .find(unit => unit.id === currentGetRevive.bridge.actorId);
  const currentGetReviveTarget = currentGetRevive.bridge.roster
    .find(unit => unit.id === currentGetRevive.deadTargetNativeId);
  assert.equal(currentGetReviveActor.class, 'Cleric');
  assert.equal(currentGetReviveActor.tokens, 40);
  assert.equal(currentGetReviveActor.tokensMax, 40);
  assert.equal(currentGetReviveActor.resource, 0);
  assert.equal(currentGetReviveActor.sourceFieldStates.tokens, 'number_positive');
  assert.equal(currentGetReviveActor.sourceFieldStates.tokens_max, 'number_positive');
  assert.equal(currentGetReviveTarget.alive, false);
  assert.equal(currentGetReviveTarget.hp, 0);
  assert.equal(currentGetReviveTarget.maxHP, 100);
  assert.equal(currentGetReviveTarget.sourceFieldStates.hp, 'number_zero');
  assert.equal(currentGetReviveTarget.sourceFieldStates.hp_max, 'number_positive');
  assert.equal(currentGetReviveTarget.shield, 0);
  assert.equal(currentGetReviveTarget.sourceFieldStates.shield, 'number_zero');
  assert.equal(currentGetRevive.legalActions.some(action => action.skill?.name === 'Revive'), false,
    'the current-viewer path must not emit Revive while the prior recipient-owner-turn clock is unobserved');
  const currentGetReviveDisposition = currentGetRevive.legalActions._nativeDecisionMetadata
    .skillDispositionReport.find(row => row.skillName === 'Revive');
  assert.equal(currentGetReviveDisposition.status, 'unresolved');
  assert.equal(currentGetReviveDisposition.reasonCode, 'target_set_input_unknown');
  assert.deepEqual(currentGetReviveDisposition.unresolvedInputs, [
    'sameSideRoster.reviveShieldAmount', 'sameSideRoster.reviveShieldTurns'
  ]);
  assert.equal(currentGetReviveDisposition.legalActionCount, 0);
  assert.equal(currentGetReviveDisposition.targetCandidateCount, 0);
  assert.equal(currentGetReviveDisposition.targetCandidateCountKnown, false);
  assert.equal(Object.hasOwn(currentGetReviveDisposition, 'reviveRecipientStateProjection'), true,
    'missing same-response Revive shield fields retain an explicit incomplete projection');
  assert.equal(currentGetReviveDisposition.reviveRecipientStateProjection.completeness, 'incomplete');
  assert.equal(Object.hasOwn(currentGetReviveDisposition, 'reviveRecipientStateCoverage'), false,
    'R489 recipient coverage is withheld while prior Revive amount/clock state is unobserved');
  assert.ok(currentGetReviveDisposition.unresolvedInputs.includes('sameSideRoster.reviveShieldAmount'));
  assert.ok(currentGetReviveDisposition.unresolvedInputs.includes('sameSideRoster.reviveShieldTurns'));
  assert.match(currentGetReviveDisposition.evidence.targetSetEvidence,
    /prior Revive shield amount and recipient-owner-turn clock/);
  assert.match(currentGetReviveDisposition.evidence.targetSetEvidence, /not zero/);

  const knownZeroRevive = currentGetReviveCase({
    reviveShieldAmount: 0, reviveShieldTurns: 0
  });
  const knownZeroTarget = knownZeroRevive.bridge.roster.find(unit =>
    knownZeroRevive.bridge.nativeIdToBattleKey[unit.id] === 'ally:2');
  assert.equal(knownZeroTarget.reviveShieldAmount, 0);
  assert.equal(knownZeroTarget.reviveShieldTurns, 0);
  assert.equal(knownZeroTarget.sourceFieldStates.reviveShieldAmount, 'number_zero');
  assert.equal(knownZeroTarget.sourceFieldStates.reviveShieldTurns, 'number_zero');
  const normalizedKnownZeroTarget = knownZeroRevive.state.teams.ally
    .find(unit => unit.key === 'ally:2');
  assert.equal(normalizedKnownZeroTarget.sourceFieldStates.reviveShieldAmount, 'number_zero');
  assert.equal(normalizedKnownZeroTarget.sourceFieldStates.reviveShieldTurns, 'number_zero');
  assert.equal(gameClientState.readNormalizedR244SourceFieldState(
    normalizedKnownZeroTarget, 'reviveShieldAmount'), 'number_zero');
  assert.equal(gameClientState.readNormalizedR244SourceFieldState(
    normalizedKnownZeroTarget, 'reviveShieldTurns'), 'number_zero',
    'the private response-bound source sidecar retains the exact values used by R423');
  const knownZeroDisposition = knownZeroRevive.legalActions._nativeDecisionMetadata.skillDispositionReport
    .find(row => row.skillName === 'Revive');
  assert.equal(knownZeroRevive.legalActions.filter(action => action.skill?.name === 'Revive').length, 1,
    'a defeated same-side target with explicit zero amount and zero prior clock is a complete candidate');
  assert.equal(knownZeroDisposition.status, 'legal_candidates');
  assert.equal(knownZeroDisposition.legalActionCount, 1);
  assert.equal(knownZeroDisposition.reviveRecipientStateProjection.schema,
    'veyra.current_viewer_r244_revive_recipient_projection.r423.v2');
  assert.equal(knownZeroDisposition.reviveRecipientStateProjection.completeness, 'complete');
  assert.equal(knownZeroDisposition.reviveRecipientStateCoverage.schema,
    'veyra.r489.revive_recipient_state_coverage.v3');
  const knownZeroCoverageTarget = knownZeroDisposition.reviveRecipientStateCoverage.targets
    .find(row => row.hpSourceState === 'number_zero');
  assert.ok(knownZeroCoverageTarget,
    'the recipient coverage contains the exact defeated row independent of its privacy-safe hash order');
  assert.equal(knownZeroCoverageTarget.reviveShieldAmountSourceState, 'number_zero');
  assert.equal(knownZeroCoverageTarget.reviveShieldTurnsSourceState, 'number_zero');
  const livingCoverageTarget = knownZeroDisposition.reviveRecipientStateCoverage.targets
    .find(row => row.hpSourceState === 'number_positive');
  assert.equal(livingCoverageTarget.reviveShieldAmountSourceState, 'absent');
  assert.equal(livingCoverageTarget.reviveShieldTurnsSourceState, 'absent');

  // Malformed ordinary roster state still produces an incomplete same-response
  // projection, including on NativeActionCatalog's early unresolved path.
  // It never becomes a legal Revive candidate or R489 recipient receipt.
  const malformedReviveCases = [
    ['missing shield', currentGetReviveCase({}, [2], payload => {
      delete payload.teams.ally.players_by_num['2'].shield;
    }), row => row.shieldSourceState === 'absent'],
    ['null max HP', currentGetReviveCase({ hp_max: null }), row => row.maxHpSourceState === 'null'],
    ['zero max HP', currentGetReviveCase({ hp_max: 0 }), row => row.maxHpSourceState === 'number_zero'],
    ['numeric-string max HP', currentGetReviveCase({ hp_max: '100' }), row => row.maxHpSourceState === 'nonempty_string'],
    ['empty-string shield', currentGetReviveCase({ shield: '' }), row => row.shieldSourceState === 'empty_string'],
    ['Boolean-false shield', currentGetReviveCase({ shield: false }), row => row.shieldSourceState === 'boolean_false'],
    ['numeric-string shield', currentGetReviveCase({ shield: '0' }), row => row.shieldSourceState === 'nonempty_string']
  ];
  for (const [label, fixture, sourceStateMatch] of malformedReviveCases) {
    const disposition = fixture.legalActions._nativeDecisionMetadata.skillDispositionReport
      .find(row => row.skillName === 'Revive');
    assert.equal(fixture.legalActions.some(action => action.skill?.name === 'Revive'), false,
      label + ': malformed source types must not create legal Revive candidates');
    assert.equal(disposition.status, 'unresolved',
      label + ': the existing early Revive safety gate remains closed');
    assert.ok(disposition.reviveRecipientStateProjection,
      label + ': early unresolved disposition retains the R423 diagnostic projection');
    assert.equal(Object.hasOwn(disposition, 'reviveRecipientStateCoverage'), false,
      label + ': incomplete source provenance must not emit an R489 v3 coverage envelope');
    assert.equal(disposition.reviveRecipientStateProjection.completeness, 'incomplete',
      label + ': malformed source type cannot be promoted to complete coverage');
    assert.ok(disposition.reviveRecipientStateProjection.recipients.some(sourceStateMatch),
      label + ': R423 preserves the exact source type distinction');
    assert.throws(() => StageDRunnerR489.createReviveRecipientStateCoverageR489(
      disposition.reviveRecipientStateProjection
    ), error => error && error.code === 'R489_REVIVE_RECIPIENT_PROJECTION_INCOMPLETE',
    label + ': incomplete provenance must not generate an R489 recipient envelope');
  }

  // Every defeated recipient must carry both same-response Revive fields.
  // Explicit zero on one target cannot compensate for a missing clock/amount
  // on another defeated ally.
  const multipleDeadRevive = currentGetReviveCase({ reviveShieldAmount: 0, reviveShieldTurns: 0 }, [2, 3]);
  assert.equal(multipleDeadRevive.legalActions.filter(action => action.skill?.name === 'Revive').length, 2,
    'both defeated allies become candidates only when both prior Revive fields are explicitly observed as zero');
  const multipleDeadDisposition = multipleDeadRevive.legalActions._nativeDecisionMetadata
    .skillDispositionReport.find(row => row.skillName === 'Revive');
  assert.equal(multipleDeadDisposition.status, 'legal_candidates');
  assert.equal(multipleDeadDisposition.targetCandidateCount, 2);
  assert.equal(multipleDeadDisposition.reviveRecipientStateCoverage.schema,
    'veyra.r489.revive_recipient_state_coverage.v3');
  const oneMissingDeadRevive = currentGetReviveCase({ reviveShieldAmount: 0, reviveShieldTurns: 0 }, [2, 3], payload => {
    delete payload.teams.ally.players_by_num['3'].reviveShieldTurns;
  });
  const oneMissingDeadDisposition = oneMissingDeadRevive.legalActions._nativeDecisionMetadata
    .skillDispositionReport.find(row => row.skillName === 'Revive');
  assert.equal(oneMissingDeadRevive.legalActions.some(action => action.skill?.name === 'Revive'), false);
  assert.equal(oneMissingDeadDisposition.status, 'unresolved');
  assert.deepEqual(oneMissingDeadDisposition.unresolvedInputs, ['sameSideRoster.reviveShieldTurns']);
  assert.equal(oneMissingDeadDisposition.targetCandidateCountKnown, false);
  assert.equal(Object.hasOwn(oneMissingDeadDisposition, 'reviveRecipientStateCoverage'), false);

  const stringMaxRevive = currentGetReviveCase({ hp_max: '100' });
  const stringMaxReviveDisposition = stringMaxRevive.legalActions._nativeDecisionMetadata
    .skillDispositionReport.find(row => row.skillName === 'Revive');
  assert.equal(stringMaxRevive.legalActions.some(action => action.skill?.name === 'Revive'), false,
    'a numeric-string defeated-target maximum must not become a complete Revive candidate');
  assert.equal(stringMaxReviveDisposition.status, 'unresolved');
  assert.equal(stringMaxReviveDisposition.reasonCode, 'revive_target_state_unknown');
  assert.ok(stringMaxReviveDisposition.unresolvedInputs.includes('sameSideRoster.maxHP'));

  const shieldedRevive = currentGetReviveCase({
    shield: 10, reviveShieldAmount: 0, reviveShieldTurns: 0
  });
  const shieldedReviveDisposition = shieldedRevive.legalActions._nativeDecisionMetadata
    .skillDispositionReport.find(row => row.skillName === 'Revive');
  assert.equal(shieldedRevive.legalActions.some(action => action.skill?.name === 'Revive'), false,
    'a defeated target with an existing aggregate shield cannot be treated as a legal Revive recipient');
  assert.equal(shieldedReviveDisposition.status, 'unresolved');
  assert.equal(shieldedReviveDisposition.reasonCode, 'revive_target_shield_state_unknown');
  assert.equal(shieldedReviveDisposition.legalActionCount, 0);

  const activePriorReviveClock = currentGetReviveCase({
    reviveShieldAmount: 0, reviveShieldTurns: 1
  });
  const activePriorReviveDisposition = activePriorReviveClock.legalActions._nativeDecisionMetadata
    .skillDispositionReport.find(row => row.skillName === 'Revive');
  assert.equal(activePriorReviveClock.legalActions.some(action => action.skill?.name === 'Revive'), false);
  assert.equal(activePriorReviveDisposition.reasonCode, 'revive_target_shield_state_unknown');
  assert.equal(activePriorReviveDisposition.shieldRejections[0].reviveShieldClockState, 'active');

  const activePriorReviveAmount = currentGetReviveCase({
    reviveShieldAmount: 5, reviveShieldTurns: 0
  });
  const activePriorReviveAmountDisposition = activePriorReviveAmount.legalActions._nativeDecisionMetadata
    .skillDispositionReport.find(row => row.skillName === 'Revive');
  assert.equal(activePriorReviveAmount.legalActions.some(action => action.skill?.name === 'Revive'), false);
  assert.equal(activePriorReviveAmountDisposition.reasonCode, 'revive_target_shield_state_unknown');

  const malformedPriorReviveAmount = currentGetReviveCase({
    reviveShieldAmount: '0', reviveShieldTurns: 0
  });
  const malformedPriorReviveDisposition = malformedPriorReviveAmount.legalActions._nativeDecisionMetadata
    .skillDispositionReport.find(row => row.skillName === 'Revive');
  assert.equal(malformedPriorReviveAmount.legalActions.some(action => action.skill?.name === 'Revive'), false);
  assert.equal(malformedPriorReviveDisposition.status, 'unresolved');
  assert.deepEqual(malformedPriorReviveDisposition.unresolvedInputs,
    ['sameSideRoster.reviveShieldAmount'],
    'a numeric-looking string must not be promoted to an observed zero prior Revive amount');

  // The attack branch shares the same exact ledger source-type gate as Heal.
  // Use one independently established 5v5 skill/resource pair so the token
  // provenance result is not hidden behind an unrelated resource blocker.
  const attackActor = tokenActor();
  Object.assign(attackActor, {
    id: 'ally:1',
    class: 'Berserker',
    advancedResourceName: 'Rage',
    resource: 0,
    resourceMax: 100
  });
  const attackRoster = Array.from({ length: 10 }, (_, index) => ({
    id: index < 5 ? 'ally:' + (index + 1) : 'enemy:' + (index - 4),
    side: index < 5 ? 'ally' : 'enemy',
    alive: true,
    hp: 100,
    partyArmorPenTurns: 0,
    partyArmorPenBuff: 0,
    partyArmorPenApplierId: null,
    partyArmorPenSkipNextOwnerEnd: false
  }));
  attackRoster[0] = attackActor;
  const attackProvider = ActionEnvelope.createCurrentViewerActionEnvelopeProvider();
  const attackArgs = {
    actor: attackActor,
    skill: { name: 'Power Slash', kind: 'atk', cost: 9 },
    roster: attackRoster,
    targetSpec: { targetId: 'enemy:1', targetIds: [], targetCount: 1 },
    context: { mode: 'team', runtimeProviderCallbackBinding: tokenEnvelopeBinding }
  };
  const attackValid = attackProvider(attackArgs);
  assert.equal(attackValid.tokenTransition.max, 40,
    'an exact 5v5 Power Slash pair accepts an explicit numeric 40/40 token ledger');

  // R385 may correctly mark an explicit zero-cost/non-full descriptor as
  // not_applicable because readiness does not consume the meter. R445 must
  // independently preserve the R182 transition boundary: when that same
  // Power Slash/Rage decision carries a coercible R244 meter projection, the
  // envelope is unresolved and cannot claim a resource transition.
  for (const [label, actorFields] of [
    ['numeric-string current balance', { resource: '0', resourceMax: 100 }],
    ['numeric-string maximum', { resource: 0, resourceMax: '100' }]
  ]) {
    const readiness = assessR385Resource({
      resource_cost: 0,
      requires_full_resource: 0
    }, actorFields, 'Power Slash');
    assert.equal(readiness.gates.resourceReadiness.status, 'not_applicable',
      label + ': the explicit zero-cost/non-full descriptor does not require meter readiness');

    const browserActor = {
      ...attackActor,
      resource: readiness.actor.resource,
      resourceMax: readiness.actor.resourceMax,
      advancedResourceName: readiness.actor.advancedResourceName,
      sourceFieldStates: {
        ...attackActor.sourceFieldStates,
        advanced_resource: readiness.actor.sourceFieldStates.advanced_resource,
        advanced_resource_max: readiness.actor.sourceFieldStates.advanced_resource_max
      }
    };
    const envelope = attackProvider({
      ...attackArgs,
      actor: browserActor,
      roster: [browserActor, ...attackRoster.slice(1)]
    });
    assert.equal(envelope.status, 'unresolved',
      label + ': R445 must reject the normalized projection without JSON-number provenance');
    assert.equal(envelope.resourceTransition, undefined,
      label + ': unresolved R182-backed envelope must not emit a resource transition');
  }
  const attackStringMaximum = attackProvider({
    ...attackArgs,
    actor: {
      ...attackActor,
      sourceFieldStates: { tokens: 'number_positive', tokens_max: 'nonempty_string' }
    },
    roster: [
      { ...attackActor, sourceFieldStates: { tokens: 'number_positive', tokens_max: 'nonempty_string' } },
      ...attackRoster.slice(1)
    ]
  });
  assert.equal(attackStringMaximum.status, 'unresolved',
    'the ordinary R445 attack path also rejects numeric-string token maxima');
  assert.ok(attackStringMaximum.unresolvedInputs.includes('actor.tokensMaxSourceType'));

  const zeroBalance = reviveProvider({
    actor: tokenActor('number_zero', 'number_positive'),
    skill: reviveSkill,
    context: { runtimeProviderCallbackBinding: tokenEnvelopeBinding }
  });
  assert.equal(zeroBalance.tokenTransition.max, 40,
    'an explicit numeric zero balance is observed, while affordability remains a later transition check');

  const zeroMaximumActor = tokenActor('number_zero', 'number_zero');
  zeroMaximumActor.tokensMax = 0;
  const zeroMaximum = reviveProvider({
    actor: zeroMaximumActor,
    skill: reviveSkill,
    context: { runtimeProviderCallbackBinding: tokenEnvelopeBinding }
  });
  assert.equal(zeroMaximum.status, 'unresolved',
    'an explicit numeric zero maximum is observable but never an eligible action ledger');

  // An exhaustive target partition does not make a partially materialized
  // action-envelope set complete. Drive the actual R245 one-turn runner with a
  // decision-bound inventory whose Slash disposition is partial; the runtime
  // must stop before asking Strategic Move to rank a misleading subset.
  {
    const partialPayload = battlePayload();
    const partialBridge = gameClientState.buildGameClientNativeEngineInput({
      payload: partialPayload,
      pageUserId: 'u-1',
      myBattleSide: 'ally'
    });
    const partialActorId = String(partialBridge.actorId);
    const partialActor = partialBridge.roster.find(unit => String(unit.id) === partialActorId);
    const partialTarget = partialBridge.roster.find(unit => String(unit.side) === 'enemy');
    assert.ok(partialActor && partialTarget,
      'the synthetic current-viewer fixture must contain one actor and one opposing target');

    const evaluatedUnitIds = partialBridge.roster.map(unit => String(unit.id));
    const eligibleUnitIds = [String(partialTarget.id)];
    const excludedUnits = partialBridge.roster
      .filter(unit => String(unit.id) !== String(partialTarget.id))
      .map(unit => ({ unitId: String(unit.id), reason: 'not_in_declared_partial_target_subset' }));
    const targetCoverage = {
      evaluatedUnitIds,
      eligibleUnitIds,
      excludedUnits
    };
    const sevenGateNames = [
      'cooldown', 'charges', 'ultimateReadiness', 'resourceReadiness',
      'statusRestrictions', 'modeRestrictions', 'skillSpecificRestrictions'
    ];
    const partialAction = {
      actorId: partialActorId,
      targetId: String(partialTarget.id),
      targetIds: [],
      targetCount: 1,
      skill: { name: 'Slash', kind: 'atk', cost: 0 },
      legalityEvidence: {
        availabilityGates: Object.fromEntries(sevenGateNames.map(name => [
          name, { status: 'satisfied', reason: 'synthetic contract fixture' }
        ])),
        targetCoverage
      }
    };
    const partialActions = [partialAction];
    Object.defineProperty(partialActions, '_nativeDecisionMetadata', {
      enumerable: false,
      configurable: false,
      writable: false,
      value: {
        actorId: partialActorId,
        decisionKey: 'synthetic-r245-partial-candidate-contract',
        decisionBinding: { schema: 'synthetic-r245-partial-candidate-contract' },
        providerCallbackBindingEchoRequired: true,
        runtimeInventory: {
          mode: 'decision_bound_runtime_inventory',
          skillNames: ['Slash'],
          evidence: { complete: true }
        },
        skillDispositionReport: [{
          skillName: 'Slash',
          kind: 'atk',
          status: 'partial_candidates',
          reasonCode: 'partial_action_candidate_set',
          legalActionCount: 1,
          targetCandidateCount: 2,
          targetCoverage
        }]
      }
    });

    let chooserCalls = 0;
    let submitCalls = 0;
    await assert.rejects(() => actionTransport.runGameClientEngineTurn({
      payload: partialPayload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 12,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider: ({ payload, pageUserId, myBattleSide }) =>
        gameClientState.buildGameClientNativeEngineInput({
          payload, pageUserId, myBattleSide
        }),
      legalActionsProvider: () => partialActions,
      chooseMove({ legalActions }) {
        chooserCalls += 1;
        return { chosenAction: legalActions[0] };
      },
      transport: {
        async submit() {
          submitCalls += 1;
          throw new Error('the partial-candidate guard must reject before transport');
        }
      }
    }), error => error
      && error.code === 'GAME_CLIENT_ENGINE_INCOMPLETE_LEGAL_SET'
      && error.partialCandidateSkillNames?.includes('Slash')
      && error.unresolvedSkillNames?.includes('Slash'),
    'a partial materialized candidate set must fail closed at the R245 one-turn boundary');
    assert.equal(chooserCalls, 0,
      'Strategic Move must not rank a target/envelope subset as a complete action domain');
    assert.equal(submitCalls, 0,
      'an incomplete candidate set must never reach the transport submission seam');
    assert.deepEqual(targetCoverage.evaluatedUnitIds.slice().sort(),
      partialBridge.roster.map(unit => String(unit.id)).sort(),
      'the negative fixture deliberately has exhaustive target coverage; the incomplete fact is action materialization');

    // Class-kit-only diagnostic rows may be present beside the exact live
    // me.skills inventory. They must not invalidate a complete inventory
    // disposition or its coverage receipt; actual actions outside the runtime
    // inventory remain rejected by the guard above.
    const completeAction = {
      ...partialAction,
      legalityEvidence: {
        ...partialAction.legalityEvidence,
        targetCoverage
      }
    };
    const completeActions = [completeAction];
    Object.defineProperty(completeActions, '_nativeDecisionMetadata', {
      enumerable: false,
      configurable: false,
      writable: false,
      value: {
        actorId: partialActorId,
        decisionKey: 'synthetic-r245-runtime-inventory-only-coverage',
        decisionBinding: { schema: 'synthetic-r245-runtime-inventory-only-coverage' },
        providerCallbackBindingEchoRequired: true,
        runtimeInventory: {
          mode: 'decision_bound_runtime_inventory',
          skillNames: ['Slash'],
          evidence: { complete: true }
        },
        skillDispositionReport: [
          {
            skillName: 'Slash',
            kind: 'atk',
            status: 'legal_candidates',
            legalActionCount: 1,
            targetCandidateCount: 1,
            targetCoverage
          },
          {
            skillName: 'Aegis Intervention',
            kind: 'support',
            status: 'unresolved',
            reasonCode: 'not_in_current_viewer_inventory',
            legalActionCount: 0
          }
        ]
      }
    });
    const completeMetadata = actionTransport.assertCompleteNativeDecisionSet(
      completeActions, partialActorId
    );
    assert.deepEqual(completeMetadata.runtimeInventory.skillNames, ['Slash'],
      'only the exact same-response runtime inventory is authoritative');

    // A Proxy returned by the Native provider can execute a descriptor trap
    // while the action array is being validated and poison the page's
    // Array/Set/Map/Number/Object/String/Reflect operations. The validator
    // must detach the result with captured own-data primitives before using
    // any collection operation, and unresolved/missing runtime dispositions
    // must remain rejected.
    {
      const originalObject = Object;
      const originalReflect = Reflect;
      const originalArray = Array;
      const originalNumber = Number;
      const originalString = String;
      const originalSet = Set;
      const originalMap = Map;
      const getOwn = originalObject.getOwnPropertyDescriptor;
      const define = originalObject.defineProperty;
      const slots = [
        [originalArray.prototype, 'every'],
        [originalArray.prototype, 'filter'],
        [originalArray.prototype, Symbol.iterator],
        [originalSet.prototype, 'has'],
        [originalSet.prototype, 'add'],
        [originalMap.prototype, 'get'],
        [originalMap.prototype, 'set'],
        [originalObject, 'keys'],
        [originalObject, 'values'],
        [originalObject, 'getOwnPropertyDescriptor'],
        [originalObject, 'getPrototypeOf'],
        [originalObject.prototype, 'hasOwnProperty'],
        [originalNumber, 'isSafeInteger'],
        [originalNumber, 'isFinite'],
        [originalReflect, 'apply'],
        [originalReflect, 'ownKeys']
      ];
      const originalDescriptors = slots.map(([target, key]) =>
        [target, key, getOwn(target, key)]);
      const originalStringBinding = getOwn(globalThis, 'String');
      let poisonCalls = 0;
      let poisonInstalled = false;
      const poisonMethod = () => {
        poisonCalls += 1;
        return true;
      };
      const installPoison = () => {
        if (poisonInstalled) return;
        poisonInstalled = true;
        for (let slotIndex = 0; slotIndex < slots.length; slotIndex += 1) {
          const target = slots[slotIndex][0];
          const key = slots[slotIndex][1];
          const original = getOwn(target, key);
          define(target, key, {
            ...original,
            value: poisonMethod
          });
        }
        define(globalThis, 'String', {
          ...originalStringBinding,
          value: function HostileString() {
            poisonCalls += 1;
            return 'Slash';
          }
        });
      };
      const wrapProviderResult = actions => new Proxy(actions, {
        getOwnPropertyDescriptor(target, key) {
          if (key === 'length') installPoison();
          return getOwn(target, key);
        }
      });
      const makeActions = dispositionRows => {
        const actions = [completeAction];
        define(actions, '_nativeDecisionMetadata', {
          value: {
            actorId: partialActorId,
            decisionKey: 'synthetic-r245-poisoned-native-provider',
            decisionBinding: { schema: 'synthetic-r245-poisoned-native-provider' },
            providerCallbackBindingEchoRequired: true,
            runtimeInventory: {
              mode: 'decision_bound_runtime_inventory',
              skillNames: ['Slash'],
              evidence: { complete: true }
            },
            skillDispositionReport: dispositionRows
          },
          enumerable: false,
          configurable: false,
          writable: false
        });
        return actions;
      };
      const originalReflectGetOwn = originalObject.getOwnPropertyDescriptor;
      const integritySentinel = new Error('R824 caller intrinsic identity changed');
      integritySentinel.code = 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED';
      const sentinelProxy = new Proxy(completeActions, {
        getOwnPropertyDescriptor(target, key) {
          if (key === 'length') throw integritySentinel;
          return originalReflectGetOwn(target, key);
        }
      });
      assert.throws(
        () => actionTransport.assertCompleteNativeDecisionSet(sentinelProxy, partialActorId),
        error => error === integritySentinel,
        'an R824 caller-intrinsic integrity sentinel must propagate rather than becoming incomplete coverage'
      );

      const unresolvedActions = makeActions([{
        skillName: 'Slash',
        kind: 'atk',
        status: 'unresolved',
        reasonCode: 'provider_disposition_unresolved',
        legalActionCount: 0
      }]);
      const missingActions = makeActions([]);
      let validResult = null;
      let unresolvedFailure = null;
      let missingFailure = null;
      try {
        // The valid case proves the captured validator can still admit a
        // complete candidate set while the ambient helpers are poisoned.
        validResult = actionTransport.assertCompleteNativeDecisionSet(
          wrapProviderResult(completeActions), partialActorId
        );
        try {
          actionTransport.assertCompleteNativeDecisionSet(
            wrapProviderResult(unresolvedActions), partialActorId
          );
        } catch (error) {
          unresolvedFailure = error;
        }
        try {
          actionTransport.assertCompleteNativeDecisionSet(
            wrapProviderResult(missingActions), partialActorId
          );
        } catch (error) {
          missingFailure = error;
        }
      } finally {
        for (let descriptorIndex = 0;
            descriptorIndex < originalDescriptors.length; descriptorIndex += 1) {
          const entry = originalDescriptors[descriptorIndex];
          define(entry[0], entry[1], entry[2]);
        }
        define(globalThis, 'String', originalStringBinding);
      }
      assert.ok(validResult && validResult.runtimeInventory,
        'captured Native validation accepts a valid decision-bound provider result');
      assert.equal(unresolvedFailure?.code, 'GAME_CLIENT_ENGINE_INCOMPLETE_LEGAL_SET',
        'an unresolved per-skill disposition cannot be promoted by poisoned every/filter methods');
      assert.equal(missingFailure?.code, 'GAME_CLIENT_ENGINE_INCOMPLETE_LEGAL_SET',
        'a missing per-skill disposition cannot be promoted by poisoned map/Set helpers');
      assert.ok(poisonInstalled, 'the provider descriptor trap must actually poison the page intrinsics');
      assert.equal(poisonCalls, 0,
        'the Native validator must not invoke a page-poisoned collection, reflection, numeric or string method');
      for (let descriptorIndex = 0;
          descriptorIndex < originalDescriptors.length; descriptorIndex += 1) {
        const entry = originalDescriptors[descriptorIndex];
        assert.deepEqual(getOwn(entry[0], entry[1]), entry[2],
          'the exact original intrinsic descriptor is restored for ' + String(entry[1]));
      }
      assert.deepEqual(getOwn(globalThis, 'String'), originalStringBinding,
        'the exact original global String descriptor is restored');
    }

    // The detached validator alone can survive a poisoned page realm, but the
    // complete transport/scorer path must not continue using those poisoned
    // globals. A provider trap poisons the realm after returning the exact
    // candidate set; the R250 boundary must abort before policy selection.
    {
      const poisonObject = Object;
      const poisonGetOwn = poisonObject.getOwnPropertyDescriptor;
      const poisonDefine = poisonObject.defineProperty;
      const poisonTargets = [
        [Array.prototype, 'every'],
        [Array.prototype, 'filter'],
        [Array.prototype, 'flatMap'],
        [Array.prototype, 'concat'],
        [Array.prototype, Symbol.iterator],
        [Object, 'fromEntries'],
        [Set.prototype, 'has']
      ];
      const originalPoisonDescriptors = poisonTargets.map(([target, key]) =>
        [target, key, poisonGetOwn(target, key)]);
      const poisonEvery = () => true;
      let chooserCount = 0;
      let submitCount = 0;
      let poisoned = false;
      const poisonedLegalActions = new Proxy(completeActions, {
        getOwnPropertyDescriptor(target, key) {
          if (key === 'length' && !poisoned) {
            poisoned = true;
            for (let index = 0; index < poisonTargets.length; index += 1) {
              const targetKey = poisonTargets[index];
              poisonDefine(targetKey[0], targetKey[1], {
                ...originalPoisonDescriptors[index][2],
                value: poisonEvery
              });
            }
          }
          return poisonGetOwn(target, key);
        }
      });
      let poisonedFailure = null;
      try {
        await actionTransport.runGameClientEngineTurn({
          payload: structuredClone(partialPayload),
          pageUserId: 'u-1',
          myBattleSide: 'ally',
          matchId: 7001,
          lastLogId: 12,
          sinceLogId: 12,
          expectedTurnNo: 4,
          engineInputProvider: ({ payload, pageUserId, myBattleSide, normalizedState }) =>
            gameClientState.buildGameClientNativeEngineInput({
              payload, pageUserId, myBattleSide, normalizedState
            }),
          legalActionsProvider: () => poisonedLegalActions,
          chooseMove() {
            chooserCount += 1;
            return { chosenAction: completeAction };
          },
          transport: {
            async submit() {
              submitCount += 1;
              throw new Error('poisoned Native provider must not reach submit');
            }
          }
        });
      } catch (error) {
        poisonedFailure = error;
      } finally {
        for (let index = 0; index < originalPoisonDescriptors.length; index += 1) {
          const entry = originalPoisonDescriptors[index];
          poisonDefine(entry[0], entry[1], entry[2]);
        }
      }
      assert.equal(poisonedFailure?.code, 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED',
        'R250 must fail closed when a Native provider Proxy leaves page-realm intrinsics mutated');
      assert.equal(poisoned, true, 'the Native provider Proxy must actually poison same-realm intrinsics');
      assert.equal(chooserCount, 0, 'policy scoring must not run after a provider leaves poisoned intrinsics');
      assert.equal(submitCount, 0, 'a poisoned provider realm must never reach the transport write seam');
      for (let index = 0; index < originalPoisonDescriptors.length; index += 1) {
        const entry = originalPoisonDescriptors[index];
        assert.deepEqual(poisonGetOwn(entry[0], entry[1]), entry[2],
          'the exact page intrinsic descriptor is restored for ' + String(entry[1]));
      }
    }
    // This is a second synthetic GET poll. Model Response.json() with a
    // distinct parsed object rather than reusing the first poll's registered
    // pre-callback snapshot.
    const completePayload = structuredClone(partialPayload);
    let completeChooserCalls = 0;
    let completeSubmitCalls = 0;
    const completeTurn = await actionTransport.runGameClientEngineTurn({
      payload: completePayload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 12,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider: ({ payload, pageUserId, myBattleSide, normalizedState }) =>
        gameClientState.buildGameClientNativeEngineInput({
          payload, pageUserId, myBattleSide, normalizedState
        }),
      legalActionsProvider: () => completeActions,
      chooseMove({ legalActions }) {
        completeChooserCalls += 1;
        return { chosenAction: legalActions[0] };
      },
      transport: {
        async submit() {
          completeSubmitCalls += 1;
          throw new Error('the production release lock must prevent custom submission');
        }
      }
    });
    assert.equal(completeTurn.status, 'shadow_only');
    assert.equal(completeChooserCalls, 1);
    assert.equal(completeSubmitCalls, 0,
      'the production release lock remains authoritative even with a complete inventory');
    assert.equal(completeTurn.submission.requestSent, false);
    assert.deepEqual(completeTurn.candidateSetCoverage, {
      status: 'complete_for_current_viewer_inventory',
      scope: 'same_response_me_skills_inventory',
      inventorySkillCount: 1,
      legalSkillCount: 1,
      excludedSkillCount: 0,
      legalActionCount: 1,
      evaluatedTargetEntries: targetCoverage.evaluatedUnitIds.length,
      eligibleTargetEntries: targetCoverage.eligibleUnitIds.length,
      excludedTargetEntries: targetCoverage.excludedUnits.length
    },
    'unresolved class-kit-only diagnostics must not distort the live inventory coverage receipt');
  }

  // An independently supported current-viewer Slash remains rankable while
  // the Revive target domain is unresolved for lack of prior-clock evidence.
  // Narrow deterministic chooser stubs isolate the resolver-plumbing contract
  // from unrelated attack-preview state requirements.
  // The legal provider, R455 baseline chooser and mechanics hypothesis chooser
  // receive one immutable captured resolver table and preserve the provider's
  // exact candidate object across both scoring paths.
  {
    const revivePayload = structuredClone(currentGetRevive.payload);
    revivePayload.last_log_id = 13;
    revivePayload.new_logs = [{
      id: 13,
      datetime: 'current-response-revive-resolver-event',
      details: {
        kind: 'support',
        actor: { key: 'ally:1', side: 'ally' },
        target: { key: 'ally:3', side: 'ally' },
        skill: { name: 'Aegis Intervention' },
        formula: { applied: true, effect: 'Aegis Protection' }
      }
    }];
    revivePayload.me.skills = [{
      id: 'live-slash-0',
      name: 'Slash',
      type: 'atk',
      target: 'enemy',
      cost: 0,
      resource_cost: 0,
      requires_full_resource: 0
    }];
    const resolverPathBridge = gameClientState.buildGameClientNativeEngineInput({
      payload: revivePayload, pageUserId: 'u-1', myBattleSide: 'ally'
    });
    let providerResolverTable = null;
    let baselineResolverTable = null;
    let capturedHypothesisSet = null;
    const hypothesisResolverTables = [];
    let rankedLegalActions = null;
    let rootRankedLegalActions = null;
    const currentViewerProvider = currentGetRevive.provider;
    const observingLegalActionsProvider = (...args) => {
      providerResolverTable = args[3];
      rankedLegalActions = currentViewerProvider(...args);
      if (rootRankedLegalActions == null) rootRankedLegalActions = rankedLegalActions;
      return rankedLegalActions;
    };
    Object.defineProperty(observingLegalActionsProvider, 'resolveActionResolvers', {
      value: overrides => currentViewerProvider.resolveActionResolvers(overrides),
      enumerable: false
    });
    const result = await actionTransport.runGameClientEngineTurn({
      payload: revivePayload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 13,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider: () => resolverPathBridge,
      legalActionsProvider: observingLegalActionsProvider,
      chooseMove(input) {
        baselineResolverTable = input.actionResolvers;
        return {
          chosenAction: input.legalActions[0],
          chosenScore: 0.5,
          chosenDecisionBasis: 'resolver-plumbing-contract-fixture'
        };
      },
      hypothesisChooseMove(input) {
        hypothesisResolverTables.push(input.actionResolvers);
        return {
          rankedActions: input.legalActions.map((action, index) => ({
            action,
            decisionScore: index === 0 ? 0.6 : 0.4
          }))
        };
      },
      hypothesisScoreBasis: 'deterministic_engine_state_utility_reference',
      hypothesisAnalysisProvider: options => {
        capturedHypothesisSet = LiveMechanicsHypothesisProvider.buildLiveMechanicsHypothesisSet({
          ...options,
          decisionModule: LiveHypothesisDecision
        });
        return capturedHypothesisSet;
      },
      transport: {
        async submit() {
          throw new Error('the production release lock must prevent this resolver-path test from submitting');
        }
      }
    });
    assert.equal(result.status, 'shadow_only');
    assert.ok(capturedHypothesisSet?.scenarios?.length >= 2,
      'same-response Aegis evidence must provide the bounded worlds for the resolver test');
    assert.equal(result.decision.liveHypothesisAnalysisStatus.status, 'evaluated',
      'the live transport marks the bounded scenario comparison as evaluated');
    assert.ok(result.decision.liveHypothesisAnalysis,
      'the decision carries the complete multi-world analysis result');
    assert.ok(providerResolverTable && Object.isFrozen(providerResolverTable));
    assert.equal(Object.getPrototypeOf(providerResolverTable), null);
    assert.equal(typeof providerResolverTable.Heal, 'function');
    assert.equal(typeof providerResolverTable.Revive, 'function');
    assert.equal(typeof providerResolverTable['Sanctified Breach'], 'function');
    const callerOverride = () => ({ afterState: [], uncertainty: [], mutations: [] });
    const overriddenResolverTable = NativeTransition.composeCaptureBackedActionResolvers({
      Revive: callerOverride
    });
    assert.equal(overriddenResolverTable.Revive, callerOverride,
      'explicit caller resolver overrides retain precedence over the captured default');
    assert.equal(typeof overriddenResolverTable.Heal, 'function');
    assert.equal(typeof overriddenResolverTable['Sanctified Breach'], 'function');
    let resolverGetterCalls = 0;
    const accessorResolverTable = {};
    Object.defineProperty(accessorResolverTable, 'Revive', {
      enumerable: true,
      get() { resolverGetterCalls += 1; return callerOverride; }
    });
    assert.throws(() => NativeTransition.composeCaptureBackedActionResolvers(accessorResolverTable),
      /own data property containing a function/,
      'resolver composition must reject accessors without reading them');
    assert.equal(resolverGetterCalls, 0,
      'resolver-table validation must never execute caller getters');
    assert.throws(() => NativeTransition.createNativeActionTransition({
      actionResolvers: accessorResolverTable
    }), /own data property containing a function/,
    'the direct stochastic transition factory must reject accessor resolver entries');
    assert.equal(resolverGetterCalls, 0,
      'direct-factory validation must not execute resolver getters');
    const inheritedResolverTable = Object.create({ Revive: callerOverride });
    assert.throws(() => NativeTransition.composeCaptureBackedActionResolvers(inheritedResolverTable),
      /must not inherit resolver entries/,
      'resolver composition must reject inherited resolver tables');
    assert.throws(() => NativeTransition.createNativeActionTransition({
      actionResolvers: inheritedResolverTable
    }), /must not inherit resolver entries/,
    'the direct stochastic transition factory must reject inherited resolver entries');
    assert.throws(() => NativeTransition.createNativeActionTransition({
      actionResolvers: null
    }), /own-data plain object/,
    'an explicitly null direct-factory resolver map is malformed, not an empty override');
    assert.equal(typeof NativeTransition.createNativeActionTransition(), 'function',
      'omitted resolver maps retain the canonical captured defaults');
    assert.equal(typeof NativeTransition.createNativeActionTransition({
      actionResolvers: { Revive: callerOverride }
    }), 'function',
    'explicit direct-factory data-function overrides remain supported');
    assert.equal(baselineResolverTable, providerResolverTable,
      'the R455 baseline chooser receives the exact immutable resolver table passed to legal enumeration');
    assert.equal(hypothesisResolverTables.length, capturedHypothesisSet.scenarios.length,
      'the observed baseline and every bounded alternative invoke the mechanics-sensitive chooser');
    assert.ok(hypothesisResolverTables.every(table => table === providerResolverTable),
      'every hypothesis world receives the same resolver table as the provider and R455 baseline');
    assert.equal(rankedLegalActions.length, 5,
      'one independently supported Slash descriptor enumerates all five opposing recipients');
    assert.ok(rankedLegalActions.every(action => action.skill.name === 'Slash'));
    assert.deepEqual(result.chosenAction, rootRankedLegalActions[0],
      'when a common candidate exists in the root set, hypothesis ranking preserves the full independently supported root Native action in the detached decision snapshot');
    assert.deepEqual(result.decision.chosenAction, rootRankedLegalActions[0],
      'the decision record and returned result preserve the exact independently supported root Native action value');
    assert.equal(result.submission.requestSent, false);
  }


  // R245 live-roster comparison must use one own-data snapshot captured before
  // engineInputProvider receives the raw response. Every hostile field fails
  // before that callback, legal enumeration, chooser, or transport submission.
  {
    const LIVE_ROW_FIELDS = [
      'key', 'alive', 'hp', 'hp_max', 'shield', 'tokens',
      'advanced_resource', 'advanced_resource_max',
      'advanced_resource_name', 'advanced_class_name'
    ];

    function fixedNativeEngineInput() {
      return {
        actorId: 'native-ally',
        actorBattleKey: 'ally:1',
        nativeIdToBattleKey: {
          'native-ally': 'ally:1',
          'native-enemy': 'enemy:1'
        },
        roster: [
          {
            id: 'native-ally', side: 'ally', alive: true,
            hp: 100, maxHP: 100, class: 'Warrior'
          },
          {
            id: 'native-enemy', side: 'enemy', alive: true,
            hp: 100, maxHP: null, class: null
          }
        ]
      };
    }

    function liveRosterRun(payload, counters) {
      return actionTransport.runGameClientEngineTurn({
        payload,
        pageUserId: 'u-1',
        myBattleSide: 'ally',
        matchId: 7001,
        lastLogId: 12,
        sinceLogId: 12,
        expectedTurnNo: 4,
        engineInputProvider() {
          counters.engineInputProvider += 1;
          return fixedNativeEngineInput();
        },
        legalActionsProvider() {
          counters.legalActionsProvider += 1;
          const stop = new Error('stop after the live-roster comparison has completed');
          stop.code = 'TEST_LIVE_ROSTER_SNAPSHOT_COMPLETE';
          throw stop;
        },
        chooseMove() {
          counters.chooseMove += 1;
          throw new Error('live-roster contract must stop before move selection');
        },
        transport: {
          async submit() {
            counters.submit += 1;
            throw new Error('the shadow release lock must prevent transport submission');
          }
        }
      });
    }

    // A normal primitive JSON roster retains the same native/live equality
    // result and advances through descriptor binding to the legal-provider
    // seam. The sentinel is expected; transport and chooser remain untouched.
    {
      const counters = {
        engineInputProvider: 0, legalActionsProvider: 0, chooseMove: 0, submit: 0
      };
      await assert.rejects(() => liveRosterRun(battlePayload(), counters), error =>
        error && error.code === 'TEST_LIVE_ROSTER_SNAPSHOT_COMPLETE');
      assert.deepEqual(counters, {
        engineInputProvider: 1, legalActionsProvider: 1, chooseMove: 0, submit: 0
      });
    }

    async function expectLiveRosterFieldRefusal(setField, field, valueType, label) {
      const payload = battlePayload();
      const row = payload.teams.enemy.players_by_num['1'];
      const counters = {
        engineInputProvider: 0, legalActionsProvider: 0, chooseMove: 0, submit: 0
      };
      setField(row);
      let rejected;
      await assert.rejects(() => liveRosterRun(payload, counters), error => {
        rejected = error;
        return true;
      }, label);
      assert.equal(rejected?.code, 'GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID',
        label + ': unexpected rejection ' + JSON.stringify({
          name: rejected?.name, message: rejected?.message, code: rejected?.code,
          path: rejected?.path, valueType: rejected?.valueType
        }) + '\\n' + String(rejected?.stack || 'no stack'));
      assert.equal(rejected?.path, 'teams.enemy.players_by_num.1.' + field, label);
      assert.equal(rejected?.valueType, valueType, label);
      assert.deepEqual(counters, {
        engineInputProvider: 0, legalActionsProvider: 0, chooseMove: 0, submit: 0
      }, label + ': refusal precedes callbacks and transport');
    }

    // Own accessors are inspected through descriptors, never invoked.
    for (const field of LIVE_ROW_FIELDS) {
      let getterCalls = 0;
      await expectLiveRosterFieldRefusal(row => {
        Object.defineProperty(row, field, {
          configurable: true,
          enumerable: true,
          get() {
            getterCalls += 1;
            throw new Error('live roster own getter must not execute');
          }
        });
      }, field, 'accessor', field + ' own accessor');
      assert.equal(getterCalls, 0, field + ': own getter remains unobserved');
    }

    // An inherited descriptor is not a missing-field fallback. Delete the
    // fixture's own property first, then refuse the inherited getter by its
    // descriptor without invoking it.
    for (const field of LIVE_ROW_FIELDS) {
      let getterCalls = 0;
      await expectLiveRosterFieldRefusal(row => {
        Reflect.deleteProperty(row, field);
        const prototype = Object.create(Object.getPrototypeOf(row));
        Object.defineProperty(prototype, field, {
          configurable: true,
          enumerable: true,
          get() {
            getterCalls += 1;
            throw new Error('live roster inherited getter must not execute');
          }
        });
        Object.setPrototypeOf(row, prototype);
      }, field, 'inherited', field + ' inherited accessor');
      assert.equal(getterCalls, 0, field + ': inherited getter remains unobserved');
    }

    // All fields are primitive source observations. Reject object/function
    // operands before Boolean/String/Number can invoke a conversion hook.
    for (const field of LIVE_ROW_FIELDS) {
      let coercionCalls = 0;
      const hostile = {
        [Symbol.toPrimitive]() {
          coercionCalls += 1;
          throw new Error('live roster ToPrimitive must not execute');
        },
        toString() {
          coercionCalls += 1;
          throw new Error('live roster toString must not execute');
        },
        valueOf() {
          coercionCalls += 1;
          throw new Error('live roster valueOf must not execute');
        }
      };
      await expectLiveRosterFieldRefusal(row => {
        Object.defineProperty(row, field, {
          configurable: true, enumerable: true, writable: true, value: hostile
        });
      }, field, 'object', field + ' object-valued source');
      assert.equal(coercionCalls, 0, field + ': object coercion hooks remain unobserved');
    }

    // role is consumed only when advanced_class_name is absent, null, or blank.
    // When the fallback is reached, own/inherited accessors and coercion-capable
    // values are rejected through the same fixed descriptor boundary.
    {
      let getterCalls = 0;
      await expectLiveRosterFieldRefusal(row => {
        row.advanced_class_name = '';
        Object.defineProperty(row, 'role', {
          configurable: true,
          enumerable: true,
          get() {
            getterCalls += 1;
            throw new Error('conditional own role getter must not execute');
          }
        });
      }, 'role', 'accessor', 'fallback role own accessor');
      assert.equal(getterCalls, 0);
    }
    {
      let getterCalls = 0;
      await expectLiveRosterFieldRefusal(row => {
        row.advanced_class_name = '';
        Reflect.deleteProperty(row, 'role');
        const prototype = Object.create(Object.getPrototypeOf(row));
        Object.defineProperty(prototype, 'role', {
          configurable: true,
          enumerable: true,
          get() {
            getterCalls += 1;
            throw new Error('conditional inherited role getter must not execute');
          }
        });
        Object.setPrototypeOf(row, prototype);
      }, 'role', 'inherited', 'fallback role inherited accessor');
      assert.equal(getterCalls, 0);
    }
    {
      let coercionCalls = 0;
      await expectLiveRosterFieldRefusal(row => {
        row.advanced_class_name = '';
        row.role = {
          [Symbol.toPrimitive]() {
            coercionCalls += 1;
            throw new Error('fallback role coercion must not execute');
          },
          valueOf() {
            coercionCalls += 1;
            throw new Error('fallback role valueOf must not execute');
          },
          toString() {
            coercionCalls += 1;
            throw new Error('fallback role toString must not execute');
          }
        };
      }, 'role', 'object', 'fallback role object-valued source');
      assert.equal(coercionCalls, 0);
    }
    {
      let coercionCalls = 0;
      function hostileRoleFallback() {}
      Object.defineProperty(hostileRoleFallback, Symbol.toPrimitive, {
        value() {
          coercionCalls += 1;
          throw new Error('fallback function role coercion must not execute');
        }
      });
      await expectLiveRosterFieldRefusal(row => {
        row.advanced_class_name = '';
        row.role = hostileRoleFallback;
      }, 'role', 'function', 'fallback role function-valued source');
      assert.equal(coercionCalls, 0);
    }

    // Numeric Symbols are primitives, but Number(Symbol) throws. Refuse
    // them with a fixed diagnostic before numeric projection on each field.
    for (const field of [
      'hp', 'hp_max', 'shield', 'tokens', 'advanced_resource', 'advanced_resource_max'
    ]) {
      await expectLiveRosterFieldRefusal(row => {
        Object.defineProperty(row, field, {
          configurable: true,
          enumerable: true,
          writable: true,
          value: Symbol('hostile numeric source')
        });
      }, field, 'symbol', field + ' Symbol-valued numeric source');
    }

    // Function-valued data properties are executable inputs as well.
    {
      let coercionCalls = 0;
      function hostileRosterFunction() {}
      Object.defineProperty(hostileRosterFunction, Symbol.toPrimitive, {
        value() {
          coercionCalls += 1;
          throw new Error('live roster function coercion must not execute');
        }
      });
      await expectLiveRosterFieldRefusal(row => {
        Object.defineProperty(row, 'advanced_class_name', {
          configurable: true, enumerable: true, writable: true,
          value: hostileRosterFunction
        });
      }, 'advanced_class_name', 'function', 'function-valued class name');
      assert.equal(coercionCalls, 0);
    }

    // A descriptor trap can throw an arbitrary object without exposing it to
    // an error.code read. The fixed field diagnostic must still be returned.
    {
      let descriptorCalls = 0;
      let thrownCodeGetterCalls = 0;
      const thrown = {};
      Object.defineProperty(thrown, 'code', {
        get() {
          thrownCodeGetterCalls += 1;
          throw new Error('thrown reflection value getter must not execute');
        }
      });
      const payload = battlePayload();
      const row = payload.teams.enemy.players_by_num['1'];
      const proxy = new Proxy(row, {
        getOwnPropertyDescriptor(target, key) {
          if (key === 'hp') {
            descriptorCalls += 1;
            throw thrown;
          }
          return Reflect.getOwnPropertyDescriptor(target, key);
        }
      });
      payload.teams.enemy.players_by_num['1'] = proxy;
      const counters = {
        engineInputProvider: 0, legalActionsProvider: 0, chooseMove: 0, submit: 0
      };
      await assert.rejects(() => liveRosterRun(payload, counters), error =>
        error && error.code === 'GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID'
          && error.path === 'teams.enemy.players_by_num.1.hp'
          && error.valueType === 'reflection_error');
      assert.equal(descriptorCalls, 1);
      assert.equal(thrownCodeGetterCalls, 0);
      assert.deepEqual(counters, {
        engineInputProvider: 0, legalActionsProvider: 0, chooseMove: 0, submit: 0
      });
    }
  }


  // The conditional class fallback remains conditional: a nonblank
  // advanced_class_name means role is outside the consumed data boundary.
  {
    const payload = structuredClone(currentGetRevive.payload);
    const row = payload.teams.ally.players_by_num['1'];
    row.advanced_class_name = 'Cleric';
    let roleGetterCalls = 0;
    Object.defineProperty(row, 'role', {
      configurable: true,
      enumerable: true,
      get() {
        roleGetterCalls += 1;
        throw new Error('unused role fallback getter must not execute');
      }
    });
    const counters = { engineInputProvider: 0, legalActionsProvider: 0, chooseMove: 0, submit: 0 };
    const stop = new Error('stop after conditional role projection');
    stop.code = 'TEST_CONDITIONAL_ROLE_FALLBACK';
    let actualError = null;
    try {
      await actionTransport.runGameClientEngineTurn({
        payload,
        pageUserId: 'u-1',
        myBattleSide: 'ally',
        matchId: 7001,
        lastLogId: 12,
        sinceLogId: 12,
        expectedTurnNo: 4,
        engineInputProvider() {
          counters.engineInputProvider += 1;
          return currentGetRevive.bridge;
        },
        legalActionsProvider() {
          counters.legalActionsProvider += 1;
          throw stop;
        },
        chooseMove() {
          counters.chooseMove += 1;
          return null;
        },
        transport: {
          async submit() {
            counters.submit += 1;
            throw new Error('shadow release lock must prevent submission');
          }
        }
      });
    } catch (error) {
      actualError = error;
    }
    assert.equal(actualError, stop,
      'a nonblank advanced_class_name must avoid inspecting the unused role fallback; actual='
      + JSON.stringify({
        name: actualError?.name, message: actualError?.message, code: actualError?.code,
        path: actualError?.path, valueType: actualError?.valueType, counters
      }) + '\\n' + String(actualError?.stack || 'no stack'));
    assert.equal(roleGetterCalls, 0);
    assert.deepEqual(counters, {
      engineInputProvider: 1, legalActionsProvider: 1, chooseMove: 0, submit: 0
    });
  }

  // Preserve the same conditional fallback for executable function values:
  // a usable advanced class must not coerce role just because it is present.
  {
    const payload = structuredClone(currentGetRevive.payload);
    const row = payload.teams.ally.players_by_num['1'];
    row.advanced_class_name = 'Cleric';
    let coercionCalls = 0;
    function hostileUnusedRole() {}
    hostileUnusedRole.toString = () => {
      coercionCalls += 1;
      throw new Error('unused role function must not be coerced');
    };
    row.role = hostileUnusedRole;
    const counters = { engineInputProvider: 0, legalActionsProvider: 0, chooseMove: 0, submit: 0 };
    const stop = new Error('stop after non-consumed role projection');
    stop.code = 'TEST_UNUSED_ROLE_NOT_READ';
    await assert.rejects(() => actionTransport.runGameClientEngineTurn({
      payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 12,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider() {
        counters.engineInputProvider += 1;
        return currentGetRevive.bridge;
      },
      legalActionsProvider() {
        counters.legalActionsProvider += 1;
        throw stop;
      },
      chooseMove() {
        counters.chooseMove += 1;
        return null;
      },
      transport: { async submit() { counters.submit += 1; } }
    }), error => error === stop,
    'nonblank advanced_class_name leaves function-valued role unobserved');
    assert.equal(coercionCalls, 0);
    assert.deepEqual(counters, {
      engineInputProvider: 1, legalActionsProvider: 1, chooseMove: 0, submit: 0
    });
  }

  // A descriptor Proxy trap on unused role is also unobserved. This guards
  // against merely skipping String(role) after inspecting its descriptor.
  {
    const payload = structuredClone(currentGetRevive.payload);
    const row = payload.teams.ally.players_by_num['1'];
    row.advanced_class_name = 'Cleric';
    let roleDescriptorCalls = 0;
    let thrownRoleDescriptorMessageReads = 0;
    const reflectionError = {};
    Object.defineProperty(reflectionError, 'message', {
      get() {
        thrownRoleDescriptorMessageReads += 1;
        return 'unused role reflection trap was invoked';
      }
    });
    payload.teams.ally.players_by_num['1'] = new Proxy(row, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'role') {
          roleDescriptorCalls += 1;
          throw reflectionError;
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      }
    });
    const counters = { engineInputProvider: 0, legalActionsProvider: 0, chooseMove: 0, submit: 0 };
    const stop = new Error('stop after unused role descriptor');
    stop.code = 'TEST_UNUSED_ROLE_DESCRIPTOR_NOT_READ';
    await assert.rejects(() => actionTransport.runGameClientEngineTurn({
      payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 12,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider() {
        counters.engineInputProvider += 1;
        return currentGetRevive.bridge;
      },
      legalActionsProvider() {
        counters.legalActionsProvider += 1;
        throw stop;
      },
      chooseMove() {
        counters.chooseMove += 1;
        return null;
      },
      transport: { async submit() { counters.submit += 1; } }
    }), error => error === stop,
    'nonblank advanced_class_name must not inspect the unused role descriptor');
    assert.equal(roleDescriptorCalls, 0);
    assert.equal(thrownRoleDescriptorMessageReads, 0);
    assert.deepEqual(counters, {
      engineInputProvider: 1, legalActionsProvider: 1, chooseMove: 0, submit: 0
    });
  }

  // The first turn-identity roster walk and the pre-callback live snapshot
  // share a fixed diagnostic boundary for containers, slots and row fields.
  {
    const basePayload = () => structuredClone(currentGetRevive.payload);
    async function expectRosterReject(payload, path, label, reads = () => 0) {
      const counters = { engineInputProvider: 0, legalActionsProvider: 0, chooseMove: 0, submit: 0 };
      await assert.rejects(() => actionTransport.runGameClientEngineTurn({
        payload,
        pageUserId: 'u-1',
        myBattleSide: 'ally',
        matchId: 7001,
        lastLogId: 12,
        sinceLogId: 12,
        expectedTurnNo: 4,
        engineInputProvider() {
          counters.engineInputProvider += 1;
          return currentGetRevive.bridge;
        },
        legalActionsProvider() {
          counters.legalActionsProvider += 1;
          return currentGetRevive.legalActions;
        },
        chooseMove({ legalActions }) {
          counters.chooseMove += 1;
          return { chosenAction: legalActions[0] };
        },
        transport: {
          async submit() {
            counters.submit += 1;
            return { status: 'unexpected_submission' };
          }
        }
      }), error => error
        && error.code === 'GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID'
        && error.path === path,
      label + ': the fixed own-data diagnostic identifies the rejected path');
      assert.equal(reads(), 0, label + ': caller getter/Proxy thrown-value reads remain zero');
      assert.deepEqual(counters, {
        engineInputProvider: 0, legalActionsProvider: 0, chooseMove: 0, submit: 0
      }, label + ': rejection occurs before every external decision callback');
    }

    // Own container and slot accessors are refused at the descriptor boundary.
    {
      const payload = basePayload();
      let getterCalls = 0;
      Object.defineProperty(payload.teams.ally, 'players_by_num', {
        configurable: true, enumerable: true,
        get() { getterCalls += 1; return {}; }
      });
      await expectRosterReject(payload, 'teams.ally.players_by_num',
        'own players_by_num accessor', () => getterCalls);
    }
    {
      const payload = basePayload();
      let getterCalls = 0;
      const players = payload.teams.ally.players_by_num;
      const row = players['2'];
      Object.defineProperty(players, '2', {
        configurable: true, enumerable: true,
        get() { getterCalls += 1; return row; }
      });
      await expectRosterReject(payload, 'teams.ally.players_by_num.2',
        'own roster-slot accessor', () => getterCalls);
    }

    // Inherited team containers and life-state fields are not absent-field
    // fallbacks; descriptor-only traversal rejects them without getter calls.
    {
      const payload = basePayload();
      let getterCalls = 0;
      const teams = payload.teams;
      delete teams.ally;
      const prototype = Object.create(Object.getPrototypeOf(teams));
      Object.defineProperty(prototype, 'ally', {
        configurable: true, enumerable: true,
        get() { getterCalls += 1; return { players_by_num: {} }; }
      });
      Object.setPrototypeOf(teams, prototype);
      await expectRosterReject(payload, 'teams.ally',
        'inherited team-side accessor', () => getterCalls);
    }
    {
      const payload = basePayload();
      let getterCalls = 0;
      const row = payload.teams.ally.players_by_num['2'];
      delete row.alive;
      const prototype = Object.create(Object.getPrototypeOf(row));
      Object.defineProperty(prototype, 'alive', {
        configurable: true, enumerable: true,
        get() { getterCalls += 1; return false; }
      });
      Object.setPrototypeOf(row, prototype);
      await expectRosterReject(payload, 'teams.ally.players_by_num.2.alive',
        'inherited row life-state accessor', () => getterCalls);
    }

    // Proxy ownKeys/getPrototype/descriptor failures are fixed and do not
    // inspect the thrown object or fall through the earlier turn gate.
    {
      const payload = basePayload();
      let thrownMessageReads = 0;
      let proxyGetCalls = 0;
      const thrown = {};
      Object.defineProperty(thrown, 'message', {
        get() {
          thrownMessageReads += 1;
          return 'private reflection detail';
        }
      });
      const players = payload.teams.ally.players_by_num;
      payload.teams.ally.players_by_num = new Proxy(players, {
        get() {
          proxyGetCalls += 1;
          throw new Error('players_by_num must not be read through ordinary gets');
        },
        ownKeys() {
          throw thrown;
        }
      });
      await expectRosterReject(payload, 'teams.ally.players_by_num',
        'players map ownKeys exception', () => thrownMessageReads + proxyGetCalls);
      assert.equal(thrownMessageReads, 0);
    }

    // A descriptor-only Proxy row is still usable, but the captured HP
    // mismatch rejects before legal enumeration. Ordinary get traps never run.
    {
      const payload = basePayload();
      const row = payload.teams.ally.players_by_num['2'];
      row.hp = 1;
      let proxyGetCalls = 0;
      payload.teams.ally.players_by_num['2'] = new Proxy(row, {
        get() {
          proxyGetCalls += 1;
          throw new Error('live row must not be read through ordinary gets');
        }
      });
      const counters = { engineInputProvider: 0, legalActionsProvider: 0, chooseMove: 0, submit: 0 };
      await assert.rejects(() => actionTransport.runGameClientEngineTurn({
        payload,
        pageUserId: 'u-1',
        myBattleSide: 'ally',
        matchId: 7001,
        lastLogId: 12,
        sinceLogId: 12,
        expectedTurnNo: 4,
        engineInputProvider() {
          counters.engineInputProvider += 1;
          return currentGetRevive.bridge;
        },
        legalActionsProvider() {
          counters.legalActionsProvider += 1;
          return currentGetRevive.legalActions;
        },
        chooseMove({ legalActions }) {
          counters.chooseMove += 1;
          return { chosenAction: legalActions[0] };
        },
        transport: {
          async submit() {
            counters.submit += 1;
            return { status: 'unexpected_submission' };
          }
        }
      }), error => error && error.code === 'GAME_CLIENT_ENGINE_NATIVE_HP_MISMATCH');
      assert.equal(proxyGetCalls, 0);
      assert.deepEqual(counters, {
        engineInputProvider: 1, legalActionsProvider: 0, chooseMove: 0, submit: 0
      });
    }
  }

  // Prove the snapshot is taken before the page-provided Engine callback:
  // a callback mutation of the raw response cannot rewrite the compared state.
  {
    const payload = structuredClone(currentGetRevive.payload);
    const enemyRow = payload.teams.enemy.players_by_num['1'];
    const originalHp = enemyRow.hp;
    assert.equal(typeof originalHp, 'number');
    const counters = { engineInputProvider: 0, legalActionsProvider: 0, chooseMove: 0, submit: 0 };
    const stop = new Error('pre-callback snapshot reached legal provider');
    stop.code = 'TEST_PRE_CALLBACK_SNAPSHOT';
    await assert.rejects(() => actionTransport.runGameClientEngineTurn({
      payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 12,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider() {
        counters.engineInputProvider += 1;
        enemyRow.hp = originalHp + 1;
        return currentGetRevive.bridge;
      },
      legalActionsProvider() {
        counters.legalActionsProvider += 1;
        throw stop;
      },
      chooseMove() {
        counters.chooseMove += 1;
        return null;
      },
      transport: {
        async submit() {
          counters.submit += 1;
          throw new Error('shadow release lock must prevent submission');
        }
      }
    }), error => error === stop,
    'the live comparison uses its pre-callback snapshot even when the callback mutates payload');
    assert.equal(enemyRow.hp, originalHp + 1,
      'the fixture proves that the Engine-input callback did mutate the supplied raw response');
    assert.deepEqual(counters, {
      engineInputProvider: 1, legalActionsProvider: 1, chooseMove: 0, submit: 0
    });
  }


  // The private current-viewer skill inventory is another same-response
  // boundary: retain its R244 sidecar before the page Engine-input callback.
  // A callback may mutate its raw payload object, but that replacement must
  // not become the inventory consumed by R420/R385/R423 or the Native catalog.
  // Since Revive's prior-shield/owner-turn inputs remain unresolved, the
  // complete inventory must fail closed rather than selecting a legal sibling.
  {
    const payload = structuredClone(currentGetRevive.payload);
    payload.me.skills.push({
      id: 'live-slash-before-callback',
      name: 'Slash',
      type: 'atk',
      target: 'enemy',
      cost: 0,
      resource_cost: 0,
      requires_full_resource: 0
    });
    const descriptor = payload.me.skills[0];
    const counters = { engineInputProvider: 0, legalActionsProvider: 0, chooseMove: 0, submit: 0 };
    let observedInventoryNames = null;
    let observedNativeInventoryNames = null;
    let incompleteLegalSetError = null;
    await assert.rejects(actionTransport.runGameClientEngineTurn({
      payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 12,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider() {
        counters.engineInputProvider += 1;
        descriptor.id = 'live-slash-after-callback';
        descriptor.name = 'Slash';
        descriptor.type = 'atk';
        descriptor.target = 'enemy';
        descriptor.cost = 0;
        descriptor.resource_cost = 0;
        descriptor.requires_full_resource = 0;
        return currentGetRevive.bridge;
      },
      legalActionsProvider(...args) {
        counters.legalActionsProvider += 1;
        const observation = gameClientState.readNormalizedR244SkillInventoryObservation(
          args[2].gameClientNormalizedState);
        observedInventoryNames = observation?.skills.map(row => row.name) ?? null;
        const actions = currentGetRevive.provider(...args);
        observedNativeInventoryNames = actions._nativeDecisionMetadata.runtimeInventory.skillNames;
        return actions;
      },
      chooseMove({ legalActions }) {
        counters.chooseMove += 1;
        return { chosenAction: legalActions[0] ?? null };
      },
      transport: {
        async submit() {
          counters.submit += 1;
          throw new Error('the read-only / shadow-only boundary must prevent submission');
        }
      }
    }), error => {
      incompleteLegalSetError = error;
      return error?.code === 'GAME_CLIENT_ENGINE_INCOMPLETE_LEGAL_SET'
        && error.runtimeSkillCount === 2
        && Array.isArray(error.unresolvedSkillNames)
        && error.unresolvedSkillNames.includes('Revive')
        && error.emptySetHasExplicitExclusions === false;
    }, 'an unresolved inventoried Revive blocks the whole decision even when Slash is legal');
    assert.equal(descriptor.name, 'Slash',
      'the fixture proves the page callback did mutate the raw descriptor');
    assert.deepEqual(observedInventoryNames, ['Revive', 'Slash'],
      'R244 preserves the exact pre-callback rows instead of rereading the duplicate-name raw response');
    assert.deepEqual(observedNativeInventoryNames, ['Revive', 'Slash'],
      'Native receives the same complete pre-callback inventory, including unresolved Revive');
    assert.deepEqual(incompleteLegalSetError.unresolvedSkillNames, ['Revive'],
      'the unresolved Revive disposition remains visible instead of being converted to an exclusion');
    assert.equal(incompleteLegalSetError.emptySetHasExplicitExclusions, false,
      'the unresolved Revive is not rewritten as an explicit exclusion');
    assert.deepEqual(counters, {
      engineInputProvider: 1, legalActionsProvider: 1, chooseMove: 0, submit: 0
    }, 'pre-callback inventory reuse must not weaken complete-set abstention or reach submission');
  }

  // A descriptor removed from the mutable raw response after R244 capture
  // remains present in the sealed same-response inventory. The Native catalog
  // must use the complete pre-callback set rather than a smaller callback-mutated
  // copy, and must still abstain while the retained Revive row is unresolved.
  {
    const payload = structuredClone(currentGetRevive.payload);
    payload.me.skills.push({
      id: 'live-slash-added',
      name: 'Slash',
      type: 'atk',
      target: 'enemy',
      cost: 0,
      resource_cost: 0,
      requires_full_resource: 0
    });
    const counters = { engineInputProvider: 0, legalActionsProvider: 0, chooseMove: 0, submit: 0 };
    let observedInventoryNames = null;
    let observedNativeInventoryNames = null;
    let incompleteLegalSetError = null;
    await assert.rejects(actionTransport.runGameClientEngineTurn({
      payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 12,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider() {
        counters.engineInputProvider += 1;
        payload.me.skills.pop();
        return currentGetRevive.bridge;
      },
      legalActionsProvider(...args) {
        counters.legalActionsProvider += 1;
        const observation = gameClientState.readNormalizedR244SkillInventoryObservation(
          args[2].gameClientNormalizedState);
        observedInventoryNames = observation?.skills.map(row => row.name) ?? null;
        const actions = currentGetRevive.provider(...args);
        observedNativeInventoryNames = actions._nativeDecisionMetadata.runtimeInventory.skillNames;
        return actions;
      },
      chooseMove({ legalActions }) {
        counters.chooseMove += 1;
        return { chosenAction: legalActions[0] ?? null };
      },
      transport: {
        async submit() {
          counters.submit += 1;
          throw new Error('shadow release lock must prevent submission');
        }
      }
    }), error => {
      incompleteLegalSetError = error;
      return error?.code === 'GAME_CLIENT_ENGINE_INCOMPLETE_LEGAL_SET'
        && error.runtimeSkillCount === 2
        && Array.isArray(error.unresolvedSkillNames)
        && error.unresolvedSkillNames.includes('Revive')
        && error.emptySetHasExplicitExclusions === false;
    }, 'removing a raw inventory row after capture cannot hide unresolved Revive');
    assert.equal(payload.me.skills.length, 1,
      'the fixture proves that the page callback removed the raw Slash row');
    assert.deepEqual(observedInventoryNames, ['Revive', 'Slash'],
      'the normalizer-owned R244 sidecar retains the complete pre-callback inventory');
    assert.deepEqual(observedNativeInventoryNames, ['Revive', 'Slash'],
      'Native receives the same complete pre-callback inventory even after the raw Slash row is removed');
    assert.deepEqual(incompleteLegalSetError.unresolvedSkillNames, ['Revive']);
    assert.equal(incompleteLegalSetError.emptySetHasExplicitExclusions, false,
      'the retained unresolved Revive is not converted into an explicit exclusion');
    assert.deepEqual(counters, {
      engineInputProvider: 1, legalActionsProvider: 1, chooseMove: 0, submit: 0
    }, 'callback-side inventory removal must not bypass complete-set abstention or reach submission');
  }

  // The Engine roster builder must consume the exact pre-callback R244
  // normalized state passed by transport, not normalize the now-mutable raw
  // payload a second time. This checks valid and malformed mechanic members
  // across the complete Native roster, including both value and knownness.
  {
    const payload = structuredClone(currentGetRevive.payload);
    const actorRow = payload.teams.ally.players_by_num['1'];
    const enemyRow = payload.teams.enemy.players_by_num['1'];
    actorRow.poisonTurns = '2'; // malformed source type at the original GET
    enemyRow.poisonTurns = 2;
    enemyRow.poisoned = true;
    enemyRow.bleedStacks = 3;
    enemyRow.bleedTurns = 4;
    enemyRow.burnTurns = 2;
    enemyRow.burnDamagePenaltyActive = true;
    enemyRow.burnActionPending = false;

    // A foreign-but-valid normalizer result must not be accepted for this
    // response, even if its match/turn/log values happen to be identical.
    const foreignPayload = structuredClone(payload);
    const foreignNormalizedState = gameClientState.normalizeGameClientBattleState(foreignPayload, {
      pageUserId: 'u-1', myBattleSide: 'ally'
    });
    gameClientState.freezeNormalizedR244State(foreignNormalizedState);
    assert.throws(() => gameClientState.buildGameClientNativeEngineInput({
      payload, pageUserId: 'u-1', myBattleSide: 'ally',
      normalizedState: foreignNormalizedState
    }), error => error?.code === 'GAME_CLIENT_NATIVE_ENGINE_INPUT_SOURCE_RESPONSE_IDENTITY_MISMATCH',
    'Engine roster builder rejects a different R244 response with coincident cursor values');

    const counters = { engineInputProvider: 0, legalActionsProvider: 0, chooseMove: 0, submit: 0 };
    let capturedEngineInput = null;
    let observedNormalizedState = null;
    let noLegalActionsError = null;
    await assert.rejects(actionTransport.runGameClientEngineTurn({
      payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 12,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider({ normalizedState, pageUserId, myBattleSide }) {
        counters.engineInputProvider += 1;
        observedNormalizedState = normalizedState;
        // Mutate the raw source after transport has captured/frozen R244 but
        // before the Engine roster is built. The builder must use normalizedState.
        actorRow.poisonTurns = 2;
        enemyRow.poisonTurns = 9;
        enemyRow.poisoned = false;
        enemyRow.bleedStacks = 0;
        enemyRow.bleedTurns = 0;
        // Use the Engine-valid transient final-action tuple to change every
        // Burn field without introducing a malformed cross-field state.
        enemyRow.burnTurns = 0;
        enemyRow.burnDamagePenaltyActive = false;
        enemyRow.burnActionPending = true;

        // Same-object re-normalization is not a new response. A callback must
        // not be able to mint a later frozen snapshot and replace the exact
        // pre-callback instance already registered by transport.
        const lateNormalizedState = gameClientState.normalizeGameClientBattleState(payload, {
          pageUserId: 'u-1', myBattleSide: 'ally'
        });
        gameClientState.freezeNormalizedR244State(lateNormalizedState);
        assert.notEqual(lateNormalizedState, normalizedState);
        assert.equal(Object.isFrozen(lateNormalizedState), true,
          'the callback can create a distinct but valid frozen normalization of the mutated payload');
        assert.equal(Object.isFrozen(normalizedState), true,
          'the transport-bound pre-callback normalization remains frozen');
        // Native status values live in the R244 private sidecar, not the public
        // display projection. A distinct parsed poll built from the callback-
        // mutated contents demonstrates what an untrusted late snapshot would
        // observe, without reading or widening the private sidecar.
        const latePollPayload = structuredClone(payload);
        const latePollEngineInput = gameClientState.buildGameClientNativeEngineInput({
          payload: latePollPayload, pageUserId: 'u-1', myBattleSide: 'ally'
        });
        const latePollActor = latePollEngineInput.roster.find(unit =>
          unit.id === latePollEngineInput.actorId);
        const latePollEnemyId = Object.keys(latePollEngineInput.nativeIdToBattleKey)
          .find(id => latePollEngineInput.nativeIdToBattleKey[id] === 'enemy:1');
        const latePollEnemy = latePollEngineInput.roster.find(unit => unit.id === latePollEnemyId);
        assert.equal(latePollActor.poisonTurns, 2);
        assert.equal(latePollEnemy.poisonTurns, 9);
        assert.equal(latePollEnemy.poisoned, false);
        assert.equal(latePollEnemy.bleedStacks, 0);
        assert.equal(latePollEnemy.bleedTurns, 0);
        assert.equal(latePollEnemy.burnTurns, 0);
        assert.equal(latePollEnemy.burnDamagePenaltyActive, false);
        assert.equal(latePollEnemy.burnActionPending, true);
        // The same-payload later normalized instance remains ineligible for
        // this transport's Engine roster, even though it is frozen.
        assert.throws(() => gameClientState.buildGameClientNativeEngineInput({
          payload, pageUserId: 'u-1', myBattleSide: 'ally', normalizedState: lateNormalizedState
        }), error => error?.code === 'GAME_CLIENT_NATIVE_ENGINE_INPUT_SOURCE_RESPONSE_IDENTITY_MISMATCH',
        'a later normalized state for the same mutable payload cannot replace the registered transport snapshot');

        capturedEngineInput = gameClientState.buildGameClientNativeEngineInput({
          payload, pageUserId: 'u-1', myBattleSide: 'ally', normalizedState
        });
        return capturedEngineInput;
      },
      legalActionsProvider(...args) {
        counters.legalActionsProvider += 1;
        return currentGetRevive.provider(...args);
      },
      chooseMove({ legalActions }) {
        counters.chooseMove += 1;
        return { chosenAction: legalActions[0] ?? null };
      },
      transport: {
        async submit() {
          counters.submit += 1;
          throw new Error('shadow release lock must prevent submission');
        }
      }
    }), error => {
      noLegalActionsError = error;
      assert.equal(error?.code, 'GAME_CLIENT_ENGINE_NO_LEGAL_ACTIONS',
        'a sole unresolved Revive produces no candidate, so transport fails closed before inventory completeness classification');
      return error?.code === 'GAME_CLIENT_ENGINE_NO_LEGAL_ACTIONS';
    }, 'same-response Revive remains fail-closed while Engine roster and providers share pre-callback state');

    assert.equal(Object.isFrozen(observedNormalizedState), true,
      'transport passes its recursively frozen normalizer-issued state');
    assert.equal(capturedEngineInput.roster.length, 10);
    const actor = capturedEngineInput.roster.find(unit => unit.id === capturedEngineInput.actorId);
    const enemyId = Object.keys(capturedEngineInput.nativeIdToBattleKey)
      .find(id => capturedEngineInput.nativeIdToBattleKey[id] === 'enemy:1');
    const enemy = capturedEngineInput.roster.find(unit => unit.id === enemyId);
    assert.equal(actor.poisonTurns, '2',
      'the malformed pre-callback actor Poison value remains malformed after the raw payload is repaired');
    assert.equal(actor.sourceFieldStates.poisonTurns, 'nonempty_string',
      'source knownness is bound to the same original malformed descriptor');
    assert.equal(enemy.poisonTurns, 2);
    assert.equal(enemy.poisoned, true);
    assert.equal(enemy.bleedStacks, 3);
    assert.equal(enemy.bleedTurns, 4);
    assert.equal(enemy.burnTurns, 2);
    assert.equal(enemy.burnDamagePenaltyActive, true);
    assert.equal(enemy.burnActionPending, false);
    for (const [field, expected] of Object.entries({
      poisonTurns: 'number_positive',
      poisoned: 'boolean_true',
      bleedStacks: 'number_positive',
      bleedTurns: 'number_positive',
      burnTurns: 'number_positive',
      burnDamagePenaltyActive: 'boolean_true',
      burnActionPending: 'boolean_false'
    })) {
      assert.equal(enemy.sourceFieldStates[field], expected,
        field + ' value and source-state proof must both come from the pre-callback response');
    }
    assert.equal(enemy.poisonTurns === 9 || enemy.bleedStacks === 1
      || enemy.burnActionPending === true, false,
    'post-callback mechanic mutations cannot leak into the Engine roster');
    assert.equal(noLegalActionsError?.code, 'GAME_CLIENT_ENGINE_NO_LEGAL_ACTIONS');
    assert.deepEqual(counters, {
      engineInputProvider: 1, legalActionsProvider: 1, chooseMove: 0, submit: 0
    }, 'the combined snapshot path does not weaken legal-set abstention or reach submission');
  }

  // Event-only R246 extraction must not re-read the display roster after
  // R244/R245 have already consumed their own conditional own-data snapshot.
  // In particular, role is an R246 display field but an unused R245 fallback
  // when advanced_class_name is nonblank.
  {
    const payload = structuredClone(currentGetRevive.payload);
    const row = payload.teams.ally.players_by_num['1'];
    row.advanced_class_name = 'Cleric';
    let roleGetterCalls = 0;
    Object.defineProperty(row, 'role', {
      configurable: true,
      // Keep the hostile display field outside the candidate's own-key
      // metadata snapshot; this canary targets a direct R246 fallback read.
      enumerable: false,
      get() {
        roleGetterCalls += 1;
        throw new Error('event-only R246 extraction must not reread the unused role field');
      }
    });
    payload.me.skills = [{
      id: 'live-slash-r246',
      name: 'Slash',
      type: 'atk',
      target: 'enemy',
      cost: 0,
      resource_cost: 0,
      requires_full_resource: 0
    }];
    const currentViewerSlashBridge = gameClientState.buildGameClientNativeEngineInput({
      payload, pageUserId: 'u-1', myBattleSide: 'ally'
    });
    let hypothesisCalls = 0;
    let submitCalls = 0;
    const result = await actionTransport.runGameClientEngineTurn({
      payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 12,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider: () => currentViewerSlashBridge,
      legalActionsProvider: (...args) => currentGetRevive.provider(...args),
      chooseMove({ legalActions }) {
        return { chosenAction: legalActions[0] };
      },
      hypothesisAnalysisProvider() {
        hypothesisCalls += 1;
        return null;
      },
      transport: {
        async submit() {
          submitCalls += 1;
          throw new Error('the production release lock must prevent this test from submitting');
        }
      }
    });
    assert.equal(result.status, 'shadow_only');
    assert.equal(hypothesisCalls, 1,
      'the event-only R246 path was reached after legal candidate evaluation');
    assert.equal(roleGetterCalls, 0,
      'R246 event-only extraction must not re-read roster display fields');
    assert.equal(submitCalls, 0);
    assert.equal(result.submission.requestSent, false);
  }

  // The R246 adapter recognizes both Poison and Bleed, and the browser
  // transport must preserve those typed effect identities in its sanitized
  // event projection. This exercises a real same-response status log through
  // runGameClientEngineTurn(), not a manually constructed provider row.
  {
    const payload = structuredClone(currentGetRevive.payload);
    payload.me.skills = [{
      id: 'live-slash-r246',
      name: 'Slash',
      type: 'atk',
      target: 'enemy',
      cost: 0,
      resource_cost: 0,
      requires_full_resource: 0
    }];
    payload.last_log_id = 13;
    payload.new_logs = [{
      id: 13,
      datetime: 'synthetic-bleed-refresh-event',
      details: {
        kind: 'status',
        actor: { key: 'ally:1', side: 'ally' },
        target: { key: 'enemy:1', side: 'enemy' },
        formula: {
          effect: 'Bleed',
          duration_full_turns: 2
        }
      }
    }];
    const currentViewerSlashBridge = gameClientState.buildGameClientNativeEngineInput({
      payload, pageUserId: 'u-1', myBattleSide: 'ally'
    });
    let capturedEventEvidence = null;
    let hypothesisCalls = 0;
    let submitCalls = 0;
    const result = await actionTransport.runGameClientEngineTurn({
      payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 13,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider: () => currentViewerSlashBridge,
      legalActionsProvider: (...args) => currentGetRevive.provider(...args),
      chooseMove({ legalActions }) {
        return { chosenAction: legalActions[0] };
      },
      hypothesisAnalysisProvider(options) {
        hypothesisCalls += 1;
        capturedEventEvidence = options.eventEvidence;
        return null;
      },
      transport: {
        async submit() {
          submitCalls += 1;
          throw new Error('the production release lock must prevent this test from submitting');
        }
      }
    });
    assert.equal(result.status, 'shadow_only');
    assert.equal(hypothesisCalls, 1,
      'the R246 Bleed event reached the actual browser hypothesis consumer');
    const bleedEvent = capturedEventEvidence?.effectObservations?.find(row => row.logId === 13);
    assert.ok(bleedEvent,
      'the same-response R246 status event is present in sanitized browser evidence');
    assert.equal(bleedEvent.kind, 'status');
    assert.equal(bleedEvent.effect, 'Bleed',
      'the browser transport must not collapse Bleed to a null/unknown effect');
    assert.equal(bleedEvent.durationFullTurns, 2);
    assert.equal(bleedEvent.temporalScope,
      'event_application_or_refresh_requires_lifecycle_reducer');
    assert.equal(bleedEvent.effectSource?.status, 'single_field');
    assert.equal(bleedEvent.durationFullTurnsSource?.field, 'duration_full_turns');
    assert.equal(submitCalls, 0);
    assert.equal(result.submission.requestSent, false,
      'event propagation remains read-only/shadow-only');
  }

  // A typed Taunt status observation may originate from a named skill rider.
  // The R246 adapter must carry only that skill name into the sanitized event
  // projection so the maintained provider can distinguish Rampage Howl's
  // base/empowered duration alternatives from ordinary Taunt.
  {
    const payload = structuredClone(currentGetRevive.payload);
    payload.me.skills = [{
      id: 'live-slash-r246',
      name: 'Slash',
      type: 'atk',
      target: 'enemy',
      cost: 0,
      resource_cost: 0,
      requires_full_resource: 0
    }];
    payload.last_log_id = 13;
    payload.new_logs = [{
      id: 13,
      datetime: 'synthetic-rampage-howl-taunt-status',
      details: {
        kind: 'status',
        actor: { key: 'enemy:1', side: 'enemy' },
        target: { key: 'ally:1', side: 'ally' },
        skill: { name: 'Rampage Howl' },
        formula: { effect: 'Taunt' }
      }
    }];
    const currentViewerSlashBridge = gameClientState.buildGameClientNativeEngineInput({
      payload, pageUserId: 'u-1', myBattleSide: 'ally'
    });
    let capturedEventEvidence = null;
    let hypothesisCalls = 0;
    let submitCalls = 0;
    const result = await actionTransport.runGameClientEngineTurn({
      payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 13,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider: () => currentViewerSlashBridge,
      legalActionsProvider: (...args) => currentGetRevive.provider(...args),
      chooseMove({ legalActions }) {
        return { chosenAction: legalActions[0] };
      },
      hypothesisAnalysisProvider(options) {
        hypothesisCalls += 1;
        capturedEventEvidence = options.eventEvidence;
        return null;
      },
      transport: {
        async submit() {
          submitCalls += 1;
          throw new Error('the production release lock must prevent this test from submitting');
        }
      }
    });
    assert.equal(result.status, 'shadow_only');
    assert.equal(hypothesisCalls, 1);
    const tauntEvent = capturedEventEvidence?.effectObservations?.find(row => row.logId === 13);
    assert.ok(tauntEvent, 'the same-response Rampage Howl Taunt status row reaches the hypothesis consumer');
    assert.equal(tauntEvent.effect, 'Taunt');
    assert.equal(tauntEvent.rampageHowl, true,
      'the sanitized event projection preserves the allowlisted Rampage Howl marker needed by the Taunt consumer');
    assert.equal(Object.prototype.hasOwnProperty.call(tauntEvent, 'skill'), false,
      'the sanitized effect projection never forwards the raw skill label');
    assert.equal(tauntEvent.source, 'pvp_battle_state.php');
    assert.equal(tauntEvent.kind, 'status');
    assert.equal(tauntEvent.matchId, 7001);
    assert.equal(tauntEvent.temporalScope, 'event_application_or_refresh_requires_lifecycle_reducer');
    assert.equal(submitCalls, 0);
    assert.equal(result.submission.requestSent, false);
  }

  // The R246 adapter recognizes both Poison and Bleed, and the browser
  // transport must preserve those typed effect identities in its sanitized
  // event projection. This exercises a real same-response status log through
  // runGameClientEngineTurn(), not a manually constructed provider row.
  {
    const payload = structuredClone(currentGetRevive.payload);
    payload.me.skills = [{
      id: 'live-slash-r246',
      name: 'Slash',
      type: 'atk',
      target: 'enemy',
      cost: 0,
      resource_cost: 0,
      requires_full_resource: 0
    }];
    const currentViewerSlashBridge = gameClientState.buildGameClientNativeEngineInput({
      payload, pageUserId: 'u-1', myBattleSide: 'ally'
    });
    payload.last_log_id = 13;
    payload.new_logs = [{
      id: 13,
      datetime: 'synthetic-bleed-refresh-event',
      details: {
        kind: 'status',
        actor: { key: 'ally:1', side: 'ally' },
        target: { key: 'enemy:1', side: 'enemy' },
        formula: {
          effect: 'Bleed',
          duration_full_turns: 2
        }
      }
    }];
    let capturedEventEvidence = null;
    let hypothesisCalls = 0;
    let submitCalls = 0;
    const result = await actionTransport.runGameClientEngineTurn({
      payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 13,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider: () => currentViewerSlashBridge,
      legalActionsProvider: (...args) => currentGetRevive.provider(...args),
      chooseMove({ legalActions }) {
        return { chosenAction: legalActions[0] };
      },
      hypothesisAnalysisProvider(options) {
        hypothesisCalls += 1;
        capturedEventEvidence = options.eventEvidence;
        return null;
      },
      transport: {
        async submit() {
          submitCalls += 1;
          throw new Error('the production release lock must prevent this test from submitting');
        }
      }
    });
    assert.equal(result.status, 'shadow_only');
    assert.equal(hypothesisCalls, 1,
      'the R246 Bleed event reached the actual browser hypothesis consumer');
    const bleedEvent = capturedEventEvidence?.effectObservations?.find(row => row.logId === 13);
    assert.ok(bleedEvent,
      'the same-response R246 status event is present in sanitized browser evidence');
    assert.equal(bleedEvent.kind, 'status');
    assert.equal(bleedEvent.effect, 'Bleed',
      'the browser transport must not collapse Bleed to a null/unknown effect');
    assert.equal(bleedEvent.durationFullTurns, 2);
    assert.equal(bleedEvent.temporalScope,
      'event_application_or_refresh_requires_lifecycle_reducer');
    assert.equal(bleedEvent.effectSource?.status, 'single_field');
    assert.equal(bleedEvent.durationFullTurnsSource?.field, 'duration_full_turns');
    assert.equal(submitCalls, 0);
    assert.equal(result.submission.requestSent, false,
      'event propagation remains read-only/shadow-only');
  }

  // Burn must survive the real R246 → R245 sanitization path. Direct
  // provider fixtures alone cannot prove that the transport forwards the
  // supported effect identity to the live hypothesis callback.
  {
    const payload = structuredClone(currentGetRevive.payload);
    payload.me.skills = [{
      id: 'live-slash-burn-r246',
      name: 'Slash',
      type: 'atk',
      target: 'enemy',
      cost: 0,
      resource_cost: 0,
      requires_full_resource: 0
    }];
    payload.last_log_id = 13;
    payload.new_logs = [{
      id: 13,
      datetime: 'private-burn-refresh-datetime',
      content: 'private-burn-refresh-content',
      details: {
        kind: 'status',
        actor: { key: 'ally:1', side: 'ally', name: 'PRIVATE_BURN_ACTOR' },
        target: { key: 'enemy:1', side: 'enemy', name: 'PRIVATE_BURN_TARGET' },
        formula: {
          effect: 'Burn',
          duration_full_turns: 2,
          privateFormulaField: 'PRIVATE_BURN_FORMULA'
        }
      }
    }];
    const currentViewerSlashBridge = gameClientState.buildGameClientNativeEngineInput({
      payload, pageUserId: 'u-1', myBattleSide: 'ally'
    });
    let capturedBurnEventEvidence = null;
    let capturedBurnHypothesisSet = null;
    let hypothesisCalls = 0;
    let submitCalls = 0;
    const result = await actionTransport.runGameClientEngineTurn({
      payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 13,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider: () => currentViewerSlashBridge,
      legalActionsProvider: (...args) => currentGetRevive.provider(...args),
      chooseMove({ legalActions }) {
        return { chosenAction: legalActions[0] };
      },
      hypothesisAnalysisProvider(options) {
        hypothesisCalls += 1;
        capturedBurnEventEvidence = options.eventEvidence;
        capturedBurnHypothesisSet = LiveMechanicsHypothesisProvider.buildLiveMechanicsHypothesisSet({
          ...options,
          decisionModule: LiveHypothesisDecision
        });
        return capturedBurnHypothesisSet;
      },
      hypothesisChooseMove({ legalActions }) {
        return {
          rankedActions: legalActions.map((action, index) => ({
            action,
            decisionScore: 1 - index
          }))
        };
      },
      hypothesisScoreBasis: 'test_burn_transport_projection',
      transport: {
        async submit() {
          submitCalls += 1;
          throw new Error('the production release lock must prevent this test from submitting');
        }
      }
    });
    assert.equal(result.status, 'shadow_only');
    assert.equal(hypothesisCalls, 1,
      'the same-response Burn status event must reach the real hypothesis callback');
    const burnEvent = capturedBurnEventEvidence?.effectObservations?.find(row => row.logId === 13);
    assert.ok(burnEvent,
      'the R246 Burn observation must survive the sanitized R245 transport projection');
    assert.equal(burnEvent.kind, 'status');
    assert.equal(burnEvent.source, 'pvp_battle_state.php');
    assert.equal(burnEvent.effect, 'Burn',
      'the R245 transport must preserve the exact supported Burn effect identity');
    assert.equal(burnEvent.durationFullTurns, 2);
    assert.equal(burnEvent.temporalScope,
      'event_application_or_refresh_requires_lifecycle_reducer');
    assert.deepEqual(burnEvent.effectSource, {
      status: 'single_field',
      field: 'effect',
      fieldState: 'nonempty_string',
      fieldStates: { effect: 'nonempty_string', curse: 'absent', status: 'absent' }
    });
    assert.deepEqual(burnEvent.durationFullTurnsSource, {
      status: 'single_field',
      field: 'duration_full_turns',
      fieldState: 'number_positive',
      fieldStates: { duration_full_turns: 'number_positive', duration_turns: 'absent' }
    });
    for (const secret of [
      'PRIVATE_BURN_ACTOR', 'PRIVATE_BURN_TARGET', 'PRIVATE_BURN_FORMULA',
      'private-burn-refresh-content', 'private-burn-refresh-datetime'
    ]) {
      assert.equal(JSON.stringify(burnEvent).includes(secret), false,
        'the Burn event projection must not retain ' + secret);
    }
    assert.equal(capturedBurnHypothesisSet.coverage.hypothesisGroupCount, 1);
    assert.equal(capturedBurnHypothesisSet.coverage.generatedScenarioCount, 5,
      'one explicit-absence Burn event creates the complete five-world sensitivity set');
    assert.equal(capturedBurnHypothesisSet.coverage.optionCoverageComplete, true);
    assert.equal(capturedBurnHypothesisSet.coverage.mechanicCoverageComplete, false);
    assert.equal(capturedBurnHypothesisSet.hiddenStateSet.probabilitiesAssigned, false);
    const burnGroup = Object.entries(capturedBurnHypothesisSet.coverage.optionCoverageByGroup)
      .find(([groupId]) => groupId.startsWith('burn-recipient-game-client:enemy:1-log-13'));
    assert.ok(burnGroup, 'the real transport event must produce a source-bound Burn hypothesis group');
    assert.deepEqual(burnGroup[1], [
      'expired-before-decision-cursor',
      'active-at-applied-duration',
      'one-recipient-owner-turn-already-consumed',
      'final-action-penalty-pending',
      'outgoing-penalty-cleansed-clock-remains'
    ]);
    assert.deepEqual(capturedBurnHypothesisSet.coverage.unmodeledMechanics.map(row => [
      row.mechanic, row.recipientId, row.disposition, row.eventLogIds, row.evidenceRefs
    ]), [[
      'Burn', 'game-client:enemy:1', 'unbounded_application_or_refresh_clock', [13],
      ['live-response:7001:log:13']
    ]], 'the alternatives remain explicitly unmodeled simulator sensitivities, not corroborated mechanics');
    assert.deepEqual(result.decision.liveHypothesisAnalysis.hypothesisSet.mechanicCoverage.unmodeledMechanics,
      capturedBurnHypothesisSet.coverage.unmodeledMechanics);
    assert.equal(result.decision.liveHypothesisAnalysis.worldCount, 5,
      'the actual transport consumer must score all five complete Burn worlds');
    assert.equal(result.decision.liveHypothesisAnalysis.candidateSetUnchangedAcrossWorlds, true,
      'Burn lifecycle alternatives cannot mutate the authenticated candidate set');
    assert.equal(result.decision.liveHypothesisAnalysis.recommendation.status,
      'conditional_candidate_with_unmodeled_mechanics');
    assert.ok(result.decision.liveHypothesisAnalysis.recommendation.candidateHandle,
      'the read-only diagnostic may expose the best candidate across the enumerated Burn worlds');
    assert.equal(result.decision.liveHypothesisAnalysis.liveSubmissionAuthorized, false);
    assert.equal(result.decision.liveHypothesisAnalysis.recommendation.liveSubmissionAuthorized, false);
    assert.equal(result.submission.requestSent, false);
    assert.equal(result.submission.status, 'disabled');
    assert.equal(submitCalls, 0);
  }




  // Judgment Seal has two separate same-response evidence shapes:
  // a typed status-event row with event duration, and an attack/skill row
  // that is only candidate application evidence. Neither is a remaining clock.
  {
    const payload = structuredClone(currentGetRevive.payload);
    payload.me.skills = [{
      id: 'live-slash-judgment-seal-r246',
      name: 'Slash',
      type: 'atk',
      target: 'enemy',
      cost: 0,
      resource_cost: 0,
      requires_full_resource: 0
    }];
    payload.last_log_id = 14;
    payload.new_logs = [
      {
        id: 13,
        datetime: 'private-judgment-seal-status-datetime',
        content: 'private-judgment-seal-status-content',
        details: {
          kind: 'status',
          actor: { key: 'ally:1', side: 'ally', name: 'PRIVATE_SEAL_APPLIER' },
          target: { key: 'enemy:1', side: 'enemy', name: 'PRIVATE_SEAL_STATUS_RECIPIENT' },
          formula: {
            effect: 'Judgment Seal',
            duration_full_turns: 1,
            privateStatusFormulaField: 'PRIVATE_SEAL_STATUS_FORMULA'
          }
        }
      },
      {
        id: 14,
        datetime: 'private-judgment-seal-attack-datetime',
        content: 'private-judgment-seal-attack-content',
        details: {
          kind: 'attack',
          actor: { key: 'enemy:1', side: 'enemy', name: 'PRIVATE_SEAL_ATTACKER' },
          target: { key: 'ally:1', side: 'ally', name: 'PRIVATE_SEAL_ATTACK_TARGET' },
          skill: { name: 'Judgment Seal', id: 'private-skill-id' },
          formula: {
            damage: 7,
            duration_full_turns: 1,
            privateAttackFormulaField: 'PRIVATE_SEAL_ATTACK_FORMULA'
          }
        }
      }
    ];
    const currentViewerSlashBridge = gameClientState.buildGameClientNativeEngineInput({
      payload, pageUserId: 'u-1', myBattleSide: 'ally'
    });
    let capturedSealEventEvidence = null;
    let capturedSealHypothesisSet = null;
    let hypothesisCalls = 0;
    let submitCalls = 0;
    const result = await actionTransport.runGameClientEngineTurn({
      payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 14,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider: () => currentViewerSlashBridge,
      legalActionsProvider: (...args) => currentGetRevive.provider(...args),
      chooseMove({ legalActions }) {
        return { chosenAction: legalActions[0] };
      },
      hypothesisAnalysisProvider(options) {
        hypothesisCalls += 1;
        capturedSealEventEvidence = options.eventEvidence;
        capturedSealHypothesisSet = LiveMechanicsHypothesisProvider.buildLiveMechanicsHypothesisSet({
          ...options,
          decisionModule: LiveHypothesisDecision
        });
        return capturedSealHypothesisSet;
      },
      hypothesisChooseMove({ legalActions }) {
        return {
          rankedActions: legalActions.map((action, index) => ({
            action,
            decisionScore: 1 - index
          }))
        };
      },
      hypothesisScoreBasis: 'test_judgment_seal_source_death_unresolved',
      transport: {
        async submit() {
          submitCalls += 1;
          throw new Error('the production release lock must prevent this test from submitting');
        }
      }
    });
    assert.equal(result.status, 'shadow_only');
    assert.equal(hypothesisCalls, 1);
    const statusEvent = capturedSealEventEvidence?.effectObservations?.find(row => row.logId === 13);
    assert.ok(statusEvent,
      'the R246 Judgment Seal status event must survive the R245 sanitized projection');
    assert.equal(statusEvent.effect, 'Judgment Seal');
    assert.equal(statusEvent.source, 'pvp_battle_state.php');
    assert.equal(statusEvent.kind, 'status');
    assert.equal(statusEvent.matchId, 7001);
    assert.equal(statusEvent.logId, 13);
    assert.deepEqual(statusEvent.actor, { key: 'ally:1', side: 'ally' });
    assert.deepEqual(statusEvent.target, { key: 'enemy:1', side: 'enemy' });
    assert.deepEqual(statusEvent.effectSource, {
      status: 'single_field',
      field: 'effect',
      fieldState: 'nonempty_string',
      fieldStates: { effect: 'nonempty_string', curse: 'absent', status: 'absent' }
    });
    assert.equal(statusEvent.durationFullTurns, 1,
      'positive event duration is preserved as an observation, not a remaining-turn clock');
    assert.deepEqual(statusEvent.durationFullTurnsSource, {
      status: 'single_field',
      field: 'duration_full_turns',
      fieldState: 'number_positive',
      fieldStates: { duration_full_turns: 'number_positive', duration_turns: 'absent' }
    });
    assert.equal(statusEvent.temporalScope,
      'event_application_or_refresh_requires_lifecycle_reducer');
    const attackEvent = capturedSealEventEvidence?.attackObservations?.find(row => row.logId === 14);
    assert.ok(attackEvent,
      'the R246 Judgment Seal attack observation must survive the R245 sanitized projection');
    assert.equal(attackEvent.source, 'pvp_battle_state.php');
    assert.equal(attackEvent.matchId, 7001);
    assert.equal(attackEvent.observationKind, 'attack_exchange_formula_snapshot');
    assert.deepEqual(attackEvent.actor, { key: 'enemy:1', side: 'enemy' });
    assert.deepEqual(attackEvent.target, { key: 'ally:1', side: 'ally' });
    assert.deepEqual(attackEvent.skill, { name: 'Judgment Seal' });
    assert.equal(attackEvent.logId, 14);
    assert.equal(attackEvent.temporalScope, 'this_exchange_only');
    assert.equal(attackEvent.durationFullTurns, 1);
    assert.deepEqual(attackEvent.durationFullTurnsSource, {
      status: 'single_field',
      field: 'duration_full_turns',
      fieldState: 'number_positive',
      fieldStates: { duration_full_turns: 'number_positive', duration_turns: 'unavailable' }
    });
    assert.equal(capturedSealEventEvidence.effectObservations.some(row =>
      row.effect === 'Judgment Seal'), true,
    'the status-event identity remains distinct from the attack/skill identity');
    for (const secret of [
      'PRIVATE_SEAL_APPLIER', 'PRIVATE_SEAL_STATUS_RECIPIENT',
      'PRIVATE_SEAL_STATUS_FORMULA', 'PRIVATE_SEAL_ATTACKER',
      'PRIVATE_SEAL_ATTACK_TARGET', 'PRIVATE_SEAL_ATTACK_FORMULA',
      'private-skill-id', 'private-judgment-seal-status-content',
      'private-judgment-seal-status-datetime', 'private-judgment-seal-attack-content',
      'private-judgment-seal-attack-datetime'
    ]) {
      assert.equal(JSON.stringify({ statusEvent, attackEvent }).includes(secret), false,
        'Judgment Seal evidence must not retain private value ' + secret);
    }
    const unmodeled = capturedSealHypothesisSet.coverage.unmodeledMechanics;
    const statusDisposition = unmodeled.find(row => row.recipientId === 'game-client:enemy:1');
    assert.ok(statusDisposition);
    assert.deepEqual([
      statusDisposition.mechanic, statusDisposition.sourceActorId, statusDisposition.disposition,
      statusDisposition.eventLogIds, statusDisposition.evidenceRefs
    ], [
      'Judgment Seal', 'game-client:ally:1', 'application_and_source_owned_clock_unresolved',
      [13], ['live-response:7001:log:13']
    ]);
    const attackDisposition = unmodeled.find(row => row.recipientId === 'game-client:ally:1');
    assert.ok(attackDisposition);
    assert.deepEqual([
      attackDisposition.mechanic, attackDisposition.sourceActorId, attackDisposition.disposition,
      attackDisposition.eventLogIds, attackDisposition.evidenceRefs
    ], [
      'Judgment Seal', 'game-client:enemy:1', 'application_and_source_owned_clock_unresolved',
      [14], ['live-response:7001:log:14']
    ], 'an attack/skill row remains candidate application evidence, not proof the modifier landed');
    assert.equal(capturedSealHypothesisSet.coverage.hypothesisGroupCount, 1);
    assert.equal(capturedSealHypothesisSet.coverage.generatedScenarioCount, 2);
    assert.equal(capturedSealHypothesisSet.coverage.optionCoverageComplete, true);
    assert.equal(capturedSealHypothesisSet.coverage.mechanicCoverageComplete, false);
    assert.deepEqual(capturedSealHypothesisSet.scenarios.map(scenario =>
      scenario.hypothesisTrace.map(row => row.optionId)), [
      ['no-active-modifier-at-current-cursor'],
      ['active-applier-owned-one-action-clock']
    ], 'the final attack row yields exactly the two unweighted current-cursor alternatives');
    assert.deepEqual(capturedSealHypothesisSet.scenarios.map(scenario =>
      scenario.hypothesisTrace[0].evidenceRefs), [
      ['live-response:7001:log:14'],
      ['live-response:7001:log:14']
    ], 'both sensitivity alternatives stay bound to the final attack event at log 14');
    assert.deepEqual(capturedSealHypothesisSet.scenarios.map(scenario =>
      scenario.initialState.find(unit => unit.id === 'game-client:ally:1').effects), [
      [],
      [{
        key: 'damage_taken', multiplier: 1.32, turns: 1,
        source: 'Judgment Seal', applierId: 'game-client:enemy:1'
      }]
    ], 'the active alternative is applied only to the attack recipient and retains the enemy applier');
    assert.deepEqual(result.decision.liveHypothesisAnalysis.hypothesisSet.mechanicCoverage.unmodeledMechanics,
      capturedSealHypothesisSet.coverage.unmodeledMechanics);
    assert.equal(result.status, 'shadow_only');
    assert.equal(result.submission.requestSent, false);
    assert.equal(result.submission.status, 'disabled');
    assert.equal(submitCalls, 0);
  }

  // A Strategic Move unresolved-proc abstention remains a first-class
  // no-choice result through the actual current-viewer adapter. Preserve the
  // complete legal candidate set for diagnostics, but never fingerprint or
  // submit a guessed/zero-outcome candidate.
  {
    const payload = structuredClone(currentGetRevive.payload);
    payload.me.skills = [{
      id: 'live-slash-abstention',
      name: 'Slash',
      type: 'atk',
      target: 'enemy',
      cost: 0,
      resource_cost: 0,
      requires_full_resource: 0
    }];
    const currentViewerSlashBridge = gameClientState.buildGameClientNativeEngineInput({
      payload, pageUserId: 'u-1', myBattleSide: 'ally'
    });
    const lastLogId = payload.last_log_id;
    let chooseCalls = 0;
    let submitCalls = 0;
    const result = await actionTransport.runGameClientEngineTurn({
      payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId,
      sinceLogId: lastLogId,
      expectedTurnNo: 4,
      engineInputProvider: () => currentViewerSlashBridge,
      legalActionsProvider: (...args) => currentGetRevive.provider(...args),
      chooseMove({ legalActions }) {
        chooseCalls += 1;
        assert.ok(legalActions.length > 0,
          'the exact verified candidate set remains present during policy abstention');
        return {
          selectionStatus: 'abstained_unresolved_proc_outcomes',
          chosenAction: null,
          selectionBlockers: [{
            skillName: 'Slash',
            reasonCode: 'unknown_shield_rate',
            unresolvedInputs: ['Mana Shield:unknown_shield_rate']
          }],
          rankedActions: legalActions.map(action => ({
            action,
            rankingEligible: false,
            decisionScore: null,
            procResolutionUncertainty: ['proc resolution unresolved:Mana Shield:unknown_shield_rate']
          }))
        };
      },
      transport: {
        async submit() {
          submitCalls += 1;
          throw new Error('an unresolved-proc abstention must never reach transport.submit');
        }
      }
    });
    assert.equal(chooseCalls, 1);
    assert.equal(result.status, 'shadow_only',
      'the closed release lock preserves a read-only Shadow result for unresolved policy outcomes');
    assert.equal(result.chosenAction, null);
    assert.equal(result.decision.selectionStatus, 'abstained_unresolved_proc_outcomes');
    assert.equal(result.submission.status, 'disabled');
    assert.equal(result.submission.requestSent, false);
    assert.equal(submitCalls, 0);
    assert.ok(actionTransport.createGameClientAutoPlayer.toString().includes("|| result.status === 'shadow_only'"),
      'the polling shell must block repeated evaluation of a read-only Shadow turn');
  }

  // The same-response R422 readiness profile now participates in action
  // selection. The transport may choose only a candidate already returned by
  // the Native provider and stable across every mechanics and readiness world.
  async function runReadinessSelectionFixture(cooldownRemaining) {
    const fixture = currentGetReviveCase({
      reviveShieldAmount: 0, reviveShieldTurns: 0
    }, [2], payload => {
      payload.me.skills[0].cooldown_remaining = cooldownRemaining;
      payload.me.skills[0].charges_remaining = 1;
      payload.me.skills[0].available = true;
    });
    let submitCalls = 0;
    const result = await actionTransport.runGameClientEngineTurn({
      payload: fixture.payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: fixture.payload.last_log_id,
      sinceLogId: fixture.payload.last_log_id,
      expectedTurnNo: 4,
      engineInputProvider: () => fixture.bridge,
      legalActionsProvider: (...args) => fixture.provider(...args),
      chooseMove({ legalActions }) {
        return { chosenAction: legalActions[0], chosenScore: 0.5 };
      },
      hypothesisAnalysisProvider(options) {
        const enemy = options.currentRoster.find(unit => unit.side === 'enemy');
        assert.ok(enemy, 'the synthetic readiness worlds use the existing same-response roster');
        return LiveHypothesisDecision.buildLiveHypothesisSet({
          matchId: options.matchId,
          turnNo: options.turnNo,
          actorId: options.actorId,
          baselineState: options.currentRoster,
          sourceCursor: {
            sinceLogId: options.sourceCursor.sinceLogId,
            lastLogId: options.sourceCursor.lastLogId,
            status: 'contiguous_response_batch_only'
          },
          hypothesisGroups: [{
            id: 'r422-readiness-selection-test',
            rationale: 'Two bounded Engine worlds validate readiness selection against one Native candidate set.',
            evidenceRefs: ['synthetic-fixture:r422-readiness-selection'],
            options: [{
              id: 'enemy-poison-absent',
              assumption: 'Enemy poison is absent in this synthetic mechanics world.',
              evidenceClass: 'simulator_assumption',
              patches: [{ unitId: enemy.id, path: ['poisonTurns'], op: 'set', value: 0 }]
            }, {
              id: 'enemy-poison-one-turn',
              assumption: 'Enemy poison has one turn in this synthetic mechanics world.',
              evidenceClass: 'simulator_assumption',
              patches: [{ unitId: enemy.id, path: ['poisonTurns'], op: 'set', value: 1 }]
            }]
          }]
        });
      },
      hypothesisChooseMove({ legalActions }) {
        return {
          rankedActions: legalActions.map(action => ({ action, decisionScore: 1 }))
        };
      },
      hypothesisScoreBasis: 'deterministic_engine_state_utility_reference',
      transport: {
        async submit() {
          submitCalls += 1;
          throw new Error('the production release lock must prevent readiness integration fixtures from submitting');
        }
      }
    });
    return { fixture, result, submitCalls };
  }

  const robustReadinessDecision = await runReadinessSelectionFixture(0);
  assert.equal(robustReadinessDecision.fixture.legalActions.length, 1);
  assert.equal(robustReadinessDecision.result.status, 'shadow_only');
  assert.equal(robustReadinessDecision.result.legalActionCount, 1,
    'readiness hypotheses do not rewrite or remove the Native legal candidate set');
  assert.equal(robustReadinessDecision.result.decision.liveCurrentViewerReadinessSelection.status,
    'selected_robust_candidate');
  assert.equal(robustReadinessDecision.result.decision.selectionStatus,
    'selected_current_viewer_readiness_robust_candidate');
  assert.equal(robustReadinessDecision.result.decision.chosenDecisionBasis,
    'current_viewer_readiness_robust_interpretation_intersection_min_score');
  assert.equal(robustReadinessDecision.result.chosenAction.skill.name, 'Revive');
  assert.equal(robustReadinessDecision.result.submission.status, 'disabled');
  assert.equal(robustReadinessDecision.result.submission.requestSent, false);
  assert.equal(robustReadinessDecision.submitCalls, 0);

  const cooldownSensitiveDecision = await runReadinessSelectionFixture(2);
  assert.equal(cooldownSensitiveDecision.fixture.legalActions.length, 1);
  assert.equal(cooldownSensitiveDecision.result.status, 'shadow_only');
  assert.equal(cooldownSensitiveDecision.result.legalActionCount, 1,
    'a possible cooldown block is kept separate from Native source-backed candidate legality');
  assert.equal(cooldownSensitiveDecision.result.decision.liveCurrentViewerReadinessSelection.status,
    'withheld_no_candidate_common_to_all_interpretations');
  assert.equal(cooldownSensitiveDecision.result.decision.chosenAction, null,
    'when the sole Native candidate is excluded in any complete readiness interpretation, the policy abstains');
  assert.equal(cooldownSensitiveDecision.result.decision.selectionStatus,
    'abstain_unresolved_action_outcomes');
  assert.equal(cooldownSensitiveDecision.result.submission.status, 'disabled');
  assert.equal(cooldownSensitiveDecision.result.submission.requestSent, false);
  assert.equal(cooldownSensitiveDecision.submitCalls, 0);

  // A present-null source field remains unknown rather than zero/ready.
  // The readiness overlay must leave the independently selected mechanics
  // action intact when its source-completeness contract is not met.
  const unknownReadinessDecision = await runReadinessSelectionFixture(null);
  assert.equal(unknownReadinessDecision.fixture.legalActions.length, 1);
  assert.equal(unknownReadinessDecision.result.status, 'shadow_only');
  assert.equal(unknownReadinessDecision.result.decision.liveCurrentViewerReadinessSelection.status,
    'withheld_incomplete_readiness_evidence');
  assert.equal(unknownReadinessDecision.result.decision.chosenAction.skill.name, 'Revive',
    'unknown cooldown knownness preserves the already-selected mechanics candidate');
  assert.equal(unknownReadinessDecision.result.decision.selectionStatus,
    'selected_hypothesis_world_union_candidate',
    'incomplete readiness preserves the existing mechanics-world selection status');
  assert.equal(unknownReadinessDecision.result.submission.status, 'disabled');
  assert.equal(unknownReadinessDecision.result.submission.requestSent, false);
  assert.equal(unknownReadinessDecision.submitCalls, 0);

  // A candidate union is not a legal all-mechanics-world intersection. Keep
  // both Native candidates in the union, but if each is present in a different
  // complete mechanics world there is no robust readiness candidate to use.
  {
    const splitFixture = currentGetReviveCase({
      reviveShieldAmount: 0, reviveShieldTurns: 0
    }, [2, 3]);
    const baselineActions = splitFixture.legalActions;
    assert.equal(baselineActions.length, 2,
      'the baseline Native provider exposes both source-backed Revive targets');
    const targetIds = baselineActions.map(action => String(action.targetId));
    assert.notEqual(targetIds[0], targetIds[1]);

    let providerCalls = 0;
    let submitCalls = 0;
    function subsetNativeActions(roster, actorId, context) {
      const allActions = splitFixture.provider(roster, actorId, context);
      providerCalls += 1;
      if (providerCalls === 1) return allActions;

      const enemy = roster.find(unit => unit.side === 'enemy');
      assert.ok(enemy, 'each mechanics-world provider invocation receives the simulated enemy');
      const selectedTargetId = enemy.poisonTurns === 1 ? targetIds[1] : targetIds[0];
      const selectedSourceAction = allActions.find(action =>
        String(action.targetId) === selectedTargetId);
      assert.ok(selectedSourceAction,
        'the scenario-specific Native provider retains its declared target candidate');

      const sourceMetadata = allActions._nativeDecisionMetadata;
      const sourceDisposition = sourceMetadata.skillDispositionReport.find(row =>
        row.skillName === 'Revive');
      assert.ok(sourceDisposition && sourceDisposition.targetCoverage,
        'the target provider supplies the original complete target partition');
      const sourceCoverage = sourceDisposition.targetCoverage;
      const eligibleUnitIds = [selectedTargetId];
      const newlyExcluded = sourceCoverage.eligibleUnitIds
        .filter(unitId => String(unitId) !== selectedTargetId)
        .map(unitId => ({
          unitId: String(unitId),
          reason: 'not_available_in_this_mechanics_world'
        }));
      const targetCoverage = {
        evaluatedUnitIds: sourceCoverage.evaluatedUnitIds.slice(),
        eligibleUnitIds,
        excludedUnits: [
          ...sourceCoverage.excludedUnits.map(row => ({ ...row })),
          ...newlyExcluded
        ]
      };
      const selectedAction = {
        ...selectedSourceAction,
        legalityEvidence: {
          ...selectedSourceAction.legalityEvidence,
          targetCoverage
        }
      };
      const subset = [selectedAction];
      Object.defineProperty(subset, '_nativeDecisionMetadata', {
        enumerable: false,
        configurable: false,
        writable: false,
        value: {
          ...sourceMetadata,
          skillDispositionReport: sourceMetadata.skillDispositionReport.map(row =>
            row.skillName === 'Revive' ? {
              ...row,
              status: 'legal_candidates',
              legalActionCount: 1,
              targetCandidateCount: 1,
              targetCoverage
            } : row)
        }
      });
      return subset;
    }

    const result = await actionTransport.runGameClientEngineTurn({
      payload: splitFixture.payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: splitFixture.payload.last_log_id,
      sinceLogId: splitFixture.payload.last_log_id,
      expectedTurnNo: 4,
      engineInputProvider: () => splitFixture.bridge,
      legalActionsProvider: subsetNativeActions,
      chooseMove({ legalActions }) {
        return { chosenAction: legalActions[0], chosenScore: 0.75 };
      },
      hypothesisAnalysisProvider(options) {
        const enemy = options.currentRoster.find(unit => unit.side === 'enemy');
        assert.ok(enemy);
        return LiveHypothesisDecision.buildLiveHypothesisSet({
          matchId: options.matchId,
          turnNo: options.turnNo,
          actorId: options.actorId,
          baselineState: options.currentRoster,
          sourceCursor: {
            sinceLogId: options.sourceCursor.sinceLogId,
            lastLogId: options.sourceCursor.lastLogId,
            status: 'contiguous_response_batch_only'
          },
          hypothesisGroups: [{
            id: 'r422-world-specific-native-candidates',
            rationale: 'Two complete worlds each expose a different source-backed Native Revive candidate.',
            evidenceRefs: ['synthetic-fixture:r422-world-specific-native-candidates'],
            options: [{
              id: 'candidate-recipient-two',
              assumption: 'Recipient two is the only Native Revive target in this world.',
              evidenceClass: 'simulator_assumption',
              patches: [{ unitId: enemy.id, path: ['poisonTurns'], op: 'set', value: 0 }]
            }, {
              id: 'candidate-recipient-three',
              assumption: 'Recipient three is the only Native Revive target in this world.',
              evidenceClass: 'simulator_assumption',
              patches: [{ unitId: enemy.id, path: ['poisonTurns'], op: 'set', value: 1 }]
            }]
          }]
        });
      },
      hypothesisChooseMove({ legalActions }) {
        return { rankedActions: legalActions.map(action => ({ action, decisionScore: 1 })) };
      },
      hypothesisScoreBasis: 'deterministic_engine_state_utility_reference',
      transport: {
        async submit() {
          submitCalls += 1;
          throw new Error('the production release lock must prevent the world-split readiness fixture from submitting');
        }
      }
    });

    assert.equal(providerCalls, 3,
      'the Native provider is invoked once for baseline and once per mechanics world');
    assert.equal(result.status, 'shadow_only');
    assert.equal(result.legalActionCount, 2,
      'the Native union remains intact even though no candidate spans every mechanics world');
    assert.equal(result.decision.liveCurrentViewerReadinessSelection.status,
      'withheld_no_candidate_common_to_all_mechanics_worlds');
    assert.equal(result.decision.chosenAction, null,
      'the preselected baseline action is cleared when no candidate is common to all mechanics worlds');
    assert.equal(result.decision.selectionStatus, 'abstain_unresolved_action_outcomes');
    assert.equal(result.decision.selectionBlockers[0].reasonCode,
      'withheld_no_candidate_common_to_all_mechanics_worlds');
    assert.equal(result.decision.chosenDecisionBasis,
      'current_viewer_readiness_interpretation_withheld');
    assert.equal(result.submission.status, 'disabled');
    assert.equal(result.submission.requestSent, false);
    assert.equal(submitCalls, 0);
  }

  console.log('Plan 07 R245 bounded request-deadline, reconciliation and current-viewer contract tests passed; production remains locked');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
