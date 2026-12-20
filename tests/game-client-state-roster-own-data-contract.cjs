'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const path = require('node:path');

global.__require = id => require(path.resolve(__dirname, '..', id));

const gameClientState = require('../runtime/adapters/game_client_state_adapter.js');
const NativeTransition = global.__require('src/core/native_transition.js');
const skillRules = global.__require('src/core/skill_rules.js');
const SourceResponseIdentity = require('../runtime/adapters/source_response_identity.js');
const currentViewerSkillDescriptorMetadata = require('../src/actions/current_viewer_skill_descriptor_metadata.js');
const currentViewerTargetProvider = require('../src/actions/current_viewer_target_provider.js');
const advancedResource = global.__require('src/core/advanced_resource.js');
const effects = global.__require('src/core/effects.js');
const combatEngine = global.__require('src/core/engine.js');
const { RandomStream } = global.__require('src/core/random_triggers.js');
const combatMath = require('../src/core/combat_math.js');
const strategicPolicy = global.__require('src/strategy/strategic_policy.js');
const StrategicObservation = global.__require('src/strategy/strategic_observation.js');
const PolicyRuntime = global.__require('src/strategy/policy_runtime.js');

function battlePayload() {
  return {
    ok: true,
    match_id: 7001,
    match: { match_id: 7001, turn_no: 4, ended: false },
    me: {
      user_id: 'u-1',
      in_match: true,
      alive: true,
      skills: [{
        id: 'live-skill-1',
        name: 'Slash',
        target: 'enemy',
        cost: 0,
        resource_cost: 0,
        requires_full_resource: 0
      }]
    },
    turn: { user_id: 'u-1', side: 'ally', key: 'ally:1' },
    teams: {
      ally: {
        players_by_num: {
          '1': {
            key: 'ally:1',
            user_id: 'u-1',
            alive: true,
            hp: 100,
            hp_max: 100,
            tokens: 0,
            tokens_max: 40,
            advanced_resource: 0,
            advanced_resource_max: 100,
            advanced_class_name: 'Warrior',
            advanced_resource_name: 'Rage',
            effects: []
          }
        }
      },
      enemy: {
        players_by_num: {
          '1': { key: 'enemy:1', user_id: 'enemy-1', alive: true, hp: 90, hp_max: 100, role: 'Mage' }
        }
      }
    },
    last_log_id: 12,
    new_logs: []
  };
}

function normalize(payload, pageUserId = 'u-1') {
  return gameClientState.normalizeGameClientBattleState(payload, {
    pageUserId,
    myBattleSide: 'ally'
  });
}

const normalizeMetadata = descriptor =>
  currentViewerSkillDescriptorMetadata.normalizeDescriptorMetadata(descriptor, 0);

// R422 preserves exact readiness descriptor wire states on the normalized
// same-response skill metadata. These values are informational, not legality.
{
  const explicitStates = normalizeMetadata({
    cooldown_remaining: null,
    charges_remaining: undefined,
    available: ''
  });
  assert.equal(explicitStates.readinessSourceStates.cooldownRemaining, 'null');
  assert.equal(explicitStates.readinessSourceStates.chargesRemaining, 'undefined');
  assert.equal(explicitStates.readinessSourceStates.available, 'empty_string');
  assert.equal(explicitStates.cooldownRemaining, null);
  assert.equal(explicitStates.chargesRemaining, null);
  assert.equal(explicitStates.available, null);

  const primitiveStates = normalizeMetadata({
    cooldown_remaining: 0,
    charges_remaining: 2,
    available: false
  });
  assert.deepEqual(primitiveStates.readinessSourceStates, {
    cooldownRemaining: 'number_zero',
    chargesRemaining: 'number_positive',
    available: 'boolean_false'
  });

  const coercedStates = normalizeMetadata({
    cooldown_remaining: '0',
    charges_remaining: '2',
    available: '1'
  });
  assert.deepEqual(coercedStates.readinessSourceStates, {
    cooldownRemaining: 'numeric_string_zero',
    chargesRemaining: 'numeric_string_positive',
    available: 'numeric_string_positive'
  });
  assert.equal(coercedStates.cooldownRemaining, 0);
  assert.equal(coercedStates.chargesRemaining, 2);
  assert.equal(coercedStates.available, true);

  const duplicateAliases = normalizeMetadata({
    cooldown_remaining: 1,
    cooldownRemaining: 2
  });
  assert.equal(duplicateAliases.readinessSourceStates.cooldownRemaining, 'multiple_aliases');

  let inheritedGetterCalls = 0;
  const inheritedPrototype = {};
  Object.defineProperty(inheritedPrototype, 'cooldown_remaining', {
    enumerable: true,
    get() {
      inheritedGetterCalls += 1;
      throw new Error('inherited cooldown descriptor getter must not execute');
    }
  });
  const inheritedDescriptor = Object.create(inheritedPrototype);
  const inheritedMetadata = normalizeMetadata(inheritedDescriptor);
  assert.equal(inheritedMetadata.readinessSourceStates.cooldownRemaining, 'inherited');
  assert.equal(inheritedMetadata.cooldownRemaining, null);
  assert.equal(inheritedGetterCalls, 0,
    'inherited readiness descriptors are classified without executing getters');

  const repeatedAliasParent = Object.create(null);
  Object.defineProperty(repeatedAliasParent, 'cooldown_remaining', {
    value: 9, enumerable: true
  });
  const repeatedAliasChild = Object.create(repeatedAliasParent);
  Object.defineProperty(repeatedAliasChild, 'cooldown_remaining', {
    value: 4, enumerable: true
  });
  const repeatedAlias = normalizeMetadata(Object.create(repeatedAliasChild));
  assert.equal(repeatedAlias.readinessSourceStates.cooldownRemaining, 'inherited',
    'the same inherited alias at multiple prototype depths remains inherited, not conflicting');

  const splitAliasParent = Object.create(null);
  Object.defineProperty(splitAliasParent, 'cooldown_remaining', {
    value: 9, enumerable: true
  });
  const splitAliasChild = Object.create(splitAliasParent);
  Object.defineProperty(splitAliasChild, 'cooldownRemaining', {
    value: 4, enumerable: true
  });
  const splitAliases = normalizeMetadata(Object.create(splitAliasChild));
  assert.equal(splitAliases.readinessSourceStates.cooldownRemaining, 'multiple_aliases',
    'distinct inherited snake/camel aliases remain a conflict');

  let ownGetterCalls = 0;
  const accessorDescriptor = {};
  Object.defineProperty(accessorDescriptor, 'cooldown_remaining', {
    enumerable: true,
    get() {
      ownGetterCalls += 1;
      throw new Error('own cooldown descriptor getter must not execute');
    }
  });
  assert.throws(() => normalizeMetadata(accessorDescriptor),
    error => error?.code === 'R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID'
      && error.field === 'me.skills[0].cooldown_remaining'
      && error.valueType === 'accessor');
  assert.equal(ownGetterCalls, 0,
    'own readiness descriptor accessors are rejected without getter execution');
}

// Descriptor traps can mutate same-realm built-ins. The R422 primitive
// classifier must use its captured Number and String intrinsics after those
// callbacks rather than trusting mutable globals/prototypes.
{
  const originalStringTrim = String.prototype.trim;
  const originalNumber = global.Number;
  const originalNumberIsFinite = originalNumber.isFinite;
  const originalNumberIsSafeInteger = originalNumber.isSafeInteger;
  let trapTriggered = false;
  let poisonedCalls = 0;
  let result = null;
  const descriptor = new Proxy({
    skill_numeric_id: '7',
    cooldown_remaining: '  ',
    charges_remaining: '2',
    available: '1'
  }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'skill_numeric_id' && !trapTriggered) {
        trapTriggered = true;
        String.prototype.trim = function poisonedTrim() {
          poisonedCalls += 1;
          throw new Error('mutable String.prototype.trim must not be called');
        };
        originalNumber.isFinite = function poisonedIsFinite() {
          poisonedCalls += 1;
          throw new Error('mutable Number.isFinite must not be called');
        };
        originalNumber.isSafeInteger = function poisonedIsSafeInteger() {
          poisonedCalls += 1;
          throw new Error('mutable Number.isSafeInteger must not be called');
        };
        global.Number = function poisonedNumber() {
          poisonedCalls += 1;
          throw new Error('mutable global Number must not be called');
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  try {
    result = normalizeMetadata(descriptor);
  } finally {
    String.prototype.trim = originalStringTrim;
    originalNumber.isFinite = originalNumberIsFinite;
    originalNumber.isSafeInteger = originalNumberIsSafeInteger;
    global.Number = originalNumber;
  }
  assert.equal(trapTriggered, true);
  assert.equal(poisonedCalls, 0,
    'readiness normalization uses captured numeric and trim intrinsics after source descriptor callbacks');
  assert.equal(result.skillNumericId, 7,
    'captured integer validation must survive the same descriptor callback');
  assert.equal(result.cooldownRemaining, 0);
  assert.equal(result.chargesRemaining, 2);
  assert.equal(result.available, true);
  assert.equal(result.readinessSourceStates.cooldownRemaining, 'whitespace_string');
  assert.equal(result.readinessSourceStates.chargesRemaining, 'numeric_string_positive');
  assert.equal(result.readinessSourceStates.available, 'numeric_string_positive');
}

// R244 must remain usable after its same-realm caller has poisoned Array
// iteration. Exercise both the normalized decision snapshot and Native roster
// projection under a throwing iterator, then verify the exact original is
// restored before assertions continue.
{
  const payload = battlePayload();
  const originalIterator = Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator);
  let iteratorCalls = 0;
  let normalized = null;
  let bridge = null;
  let failure = null;
  try {
    Object.defineProperty(Array.prototype, Symbol.iterator, {
      ...originalIterator,
      value() {
        iteratorCalls += 1;
        throw new Error('R244 adapter dispatched the page Array iterator');
      }
    });
    normalized = normalize(payload);
    bridge = gameClientState.buildGameClientNativeEngineInput({
      payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally'
    });
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(Array.prototype, Symbol.iterator, originalIterator);
  }
  assert.equal(failure, null, 'R244 normalization and Native projection survive a poisoned page iterator');
  assert.equal(iteratorCalls, 0, 'R244 uses indexed data traversal rather than the page iterator');
  assert.equal(normalized?.teams?.ally?.length, 1);
  assert.equal(normalized?.teams?.enemy?.length, 1);
  assert.equal(bridge?.roster?.length, 2);
  assert.equal(bridge?.roster?.[0]?.slotVacant, false);
  assert.equal(bridge?.roster?.[1]?.slotVacant, false);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator), originalIterator);
}

// An effect-row descriptor trap can run after the R244 adapter has begun
// reading the response graph. The subsequent normalized source-knownness map
// must not resolve Object.defineProperty from the caller-mutated page realm.
{
  const payload = battlePayload();
  const effect = {
    key: 'poison',
    kind: 'status',
    label: 'Poison',
    turns: 2,
    value: 'poison'
  };
  const originalDefineProperty = Object.getOwnPropertyDescriptor(Object, 'defineProperty');
  const nativeDefineProperty = Object.defineProperty;
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  let poisonInstalled = false;
  let poisonedCalls = 0;
  let normalized = null;
  let failure = null;

  const effectProxy = new Proxy(effect, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'key' && !poisonInstalled) {
        poisonInstalled = true;
        Object.defineProperty = function poisonedDefineProperty() {
          poisonedCalls += 1;
          throw new Error('R244 must use its captured Object.defineProperty after effect descriptor traps');
        };
      }
      return nativeGetOwnPropertyDescriptor(target, field);
    }
  });
  payload.teams.ally.players_by_num['1'].effects = [effectProxy];

  try {
    normalized = normalize(payload);
  } catch (error) {
    failure = error;
  } finally {
    nativeDefineProperty(Object, 'defineProperty', originalDefineProperty);
  }

  assert.equal(failure, null,
    'R244 effect normalization and source-knownness projection survive Object.defineProperty poisoning');
  assert.equal(poisonInstalled, true,
    'the effect descriptor trap must install the hostile page intrinsic during normalization');
  assert.equal(poisonedCalls, 0,
    'all adapter property-definition paths must use the module-captured primitive');
  assert.equal(normalized.me.skills.length, 1,
    'the full R244 normalizer must continue through current-viewer skill metadata cloning after the effect descriptor trap');
  assert.equal(normalized.me.skills[0].name, 'Slash');
  assert.equal(normalized.me.skills[0].descriptorMetadata.rawDescriptor.id, 'live-skill-1',
    'the captured R420 clone writer must retain the exact source skill descriptor');
  assert.equal(normalized.me.skills[0].descriptorMetadata.rawDescriptor.name, 'Slash');
  const actor = normalized.teams.ally[0];
  assert.deepEqual(actor.effects[0], {
    key: 'poison',
    kind: 'status',
    label: 'Poison',
    turns: 2,
    value: 'poison'
  });
  const observation = actor.effectMemberFieldObservations[0];
  assert.equal(observation.unmodeledMemberCount, 0);
  for (const field of ['key', 'kind', 'label', 'turns', 'value']) {
    assert.equal(typeof observation.sourceFieldStates[field], 'string',
      field + ' must retain its source-field classification');
  }
  assert.deepEqual(
    nativeGetOwnPropertyDescriptor(Object, 'defineProperty'),
    originalDefineProperty,
    'the page intrinsic must be restored exactly after the regression'
  );
}

function assertRefused(payload, path, expectedValueType, expectedCode = 'GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID') {
  assert.throws(
    () => normalize(payload),
    error => error?.code === expectedCode
      && (path == null || error.path === path)
      && (expectedValueType == null || error.valueType === expectedValueType),
    path + ' must be rejected by its fixed own-data diagnostic'
  );
}

function attachGetter(record, field, counter, value = undefined) {
  Object.defineProperty(record, field, {
    configurable: true,
    enumerable: true,
    get() {
      counter.count += 1;
      return value;
    }
  });
}

function coercionSentinel(counter, label) {
  return {
    [Symbol.toPrimitive]() {
      counter.count += 1;
      throw new Error(label + ' coercion must not execute');
    },
    toString() {
      counter.count += 1;
      throw new Error(label + ' string conversion must not execute');
    },
    valueOf() {
      counter.count += 1;
      throw new Error(label + ' numeric conversion must not execute');
    }
  };
}

// A normal JSON-shaped roster keeps the existing normalized values and
// source-presence distinctions; the adapter does not mutate the response.
{
  const payload = battlePayload();
  const before = structuredClone(payload);
  payload.teams.ally.players_by_num['1'].effects = [{
    key: 'poison',
    kind: 'status',
    label: 'Poison',
    turns: 0,
    value: '0',
    extra: true
  }];
  const sourceBefore = structuredClone(payload);
  const state = normalize(payload);
  const actor = state.teams.ally[0];

  assert.equal(actor.key, 'ally:1');
  assert.equal(actor.alive, true);
  assert.equal(actor.hp, 100);
  assert.equal(actor.hpMax, 100);
  assert.equal(actor.tokens, 0);
  assert.equal(actor.tokensFieldPresent, true);
  assert.equal(actor.tokensFieldState, 'number_zero');
  assert.equal(actor.tokensMax, 40);
  assert.equal(actor.tokensMaxFieldState, 'number_positive');
  assert.equal(actor.advancedResource, 0);
  assert.equal(actor.advancedResourceMax, 100);
  assert.deepEqual(actor.effects, [{
    key: 'poison', kind: 'status', label: 'Poison', turns: 0, value: '0'
  }]);
  assert.deepEqual(actor.effectMemberFieldObservations, [{
    sourceFieldStates: {
      key: 'nonempty_string',
      kind: 'nonempty_string',
      label: 'nonempty_string',
      turns: 'number_zero',
      value: 'nonempty_string'
    },
    unmodeledMemberCount: 1
  }]);
  assert.deepEqual(payload, sourceBefore);
  assert.ok(before, 'the fixture is a JSON-shaped response');
}

// Current-viewer UI resource wire states are kept separate from per-unit
// Native ledgers, with the frontend's optimistic || defaults preserved.
{
  const payload = battlePayload();
  payload.me.tokens = 0;
  payload.me.advanced_resource = 0;
  payload.me.advanced_resource_max = 100;
  const normalized = normalize(payload);
  assert.deepEqual(normalized.me.sourceFieldStates, {
    tokens: 'number_zero',
    advanced_resource: 'number_zero',
    advanced_resource_max: 'number_positive',
    advanced_resource_name: 'absent'
  });
  assert.deepEqual(normalized.decision.clientActionChecks.uiFallbackApplied, {
    tokenBalance: true,
    advancedResource: true,
    advancedResourceMax: false
  }, 'the actual UI || fallback is marked even when the source value is explicit zero');
  assert.equal(normalized.clientActionCandidates[0].clientInputEvidence.tokenBalance.sourceState, 'number_zero');
  assert.equal(normalized.clientActionCandidates[0].clientInputEvidence.tokenBalance.fallbackApplied, true);
  assert.equal(normalized.clientActionCandidates[0].clientInputEvidence.tokenBalance.value, 0);
}

{
  const payload = battlePayload();
  payload.me.tokens = null;
  payload.me.advanced_resource = undefined;
  payload.me.advanced_resource_max = null;
  const normalized = normalize(payload);
  assert.deepEqual(normalized.me.sourceFieldStates, {
    tokens: 'null',
    advanced_resource: 'undefined',
    advanced_resource_max: 'null',
    advanced_resource_name: 'absent'
  });
  assert.deepEqual(normalized.decision.clientActionChecks.uiFallbackApplied, {
    tokenBalance: true,
    advancedResource: true,
    advancedResourceMax: true
  });
  assert.equal(normalized.clientActionCandidates[0].clientInputEvidence.advancedResource.sourceState, 'undefined');
  assert.equal(normalized.clientActionCandidates[0].clientInputEvidence.advancedResource.fallbackApplied, true);
  assert.equal(normalized.clientActionCandidates[0].clientInputEvidence.advancedResource.value, 0);
}

// Viewer-level UI precheck values and per-unit Native ledgers are distinct
// source scopes. Preserve both without asserting cross-path numeric equality.
{
  const payload = battlePayload();
  payload.me.tokens = 1;
  payload.me.advanced_resource = 8;
  payload.me.advanced_resource_max = 50;
  const row = payload.teams.ally.players_by_num['1'];
  row.tokens = 7;
  row.tokens_max = 40;
  row.advanced_resource = 2;
  row.advanced_resource_max = 100;

  const normalized = normalize(payload);
  assert.equal(normalized.decision.clientActionChecks.tokenBalance, 1);
  assert.equal(normalized.decision.clientActionChecks.advancedResource, 8);
  assert.equal(normalized.decision.clientActionChecks.advancedResourceMax, 50);
  assert.deepEqual(normalized.decision.clientActionChecks.sourceFieldStates, {
    tokens: 'number_positive',
    advanced_resource: 'number_positive',
    advanced_resource_max: 'number_positive',
    advanced_resource_name: 'absent'
  });
  const affordance = normalized.clientActionCandidates[0];
  assert.deepEqual(affordance.clientInputEvidence, {
    schema: 'veyra.current_viewer_ui_resource_precheck.r244.v1',
    responseBinding: {
      sourceEndpoint: 'pvp_battle_state.php',
      responseScope: 'same_normalized_response_object',
      matchId: 7001,
      turnNo: 4,
      lastLogId: 12,
      actorBindingStatus: 'verified_current_viewer_turn',
      actorUnitKey: 'ally:1',
      actorSide: 'ally',
      rosterUserIdSourcePath: 'teams.ally.players_by_num.1.user_id',
      rosterUserIdSourceState: 'nonempty_string',
      rosterUserIdMatchesPageUserId: true
    },
    tokenBalance: {
      sourcePath: 'me.tokens',
      sourceState: 'number_positive',
      value: 1,
      fallbackApplied: false,
      temporalScope: 'same_response_viewer_ui_precheck'
    },
    advancedResource: {
      sourcePath: 'me.advanced_resource',
      sourceState: 'number_positive',
      value: 8,
      fallbackApplied: false,
      temporalScope: 'same_response_viewer_ui_precheck'
    },
    advancedResourceMax: {
      sourcePath: 'me.advanced_resource_max',
      sourceState: 'number_positive',
      value: 50,
      preClampValue: 50,
      fallbackApplied: false,
      minimumClampApplied: false,
      temporalScope: 'same_response_viewer_ui_precheck'
    }
  });

  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const actor = engineInput.roster.find(unit => unit.id === engineInput.actorId);
  assert.equal(actor.tokens, 7);
  assert.equal(actor.tokensMax, 40);
  assert.equal(actor.resource, 2);
  assert.equal(actor.resourceMax, 100);
  assert.equal(actor.sourceFieldStates.tokens, 'number_positive');
  assert.equal(actor.sourceFieldStates.advanced_resource, 'number_positive');
}

// Current-client roster identity is an additional same-response consistency
// check. It is optional for old/partial responses, but an explicit owner value
// must agree with me.user_id and turn.user_id using strict page-ID equality.
{
  const payload = battlePayload();
  payload.me.user_id = 42;
  payload.turn.user_id = 42;
  payload.teams.ally.players_by_num['1'].user_id = 42;
  const normalized = normalize(payload, 42);
  assert.equal(normalized.decision.isViewerTurn, true);
  assert.equal(normalized.decision.canSubmitServerRequest, true);
  assert.deepEqual(normalized.decision.currentTurnRowUserId, {
    sourcePath: 'teams.ally.players_by_num.1.user_id',
    sourceState: 'number_positive',
    matchesPageUserId: true
  });
  assert.equal(
    normalized.clientActionCandidates[0].clientInputEvidence.responseBinding.rosterUserIdMatchesPageUserId,
    true
  );
}

{
  const payload = battlePayload();
  payload.me.user_id = 42;
  payload.turn.user_id = 42;
  payload.teams.ally.players_by_num['1'].user_id = '42';
  const normalized = normalize(payload, 42);
  assert.equal(normalized.decision.isViewerTurn, false,
    'text-identical numeric/string owner IDs are not one same-response account binding');
  assert.equal(normalized.decision.canSubmitServerRequest, false);
  assert.equal(normalized.decision.requestBlockReason, 'turn_roster_user_id_mismatch');
  assert.deepEqual(normalized.decision.currentTurnRowUserId, {
    sourcePath: 'teams.ally.players_by_num.1.user_id',
    sourceState: 'nonempty_string',
    matchesPageUserId: false
  });
  const binding = normalized.clientActionCandidates[0].clientInputEvidence.responseBinding;
  assert.equal(binding.actorBindingStatus, 'not_verified_current_viewer_turn');
  assert.equal(binding.actorUnitKey, null);
  assert.equal(binding.rosterUserIdMatchesPageUserId, false);
  assert.equal(gameClientState.readNormalizedR244CurrentViewerBinding(normalized), null);
  assert.equal(gameClientState.readNormalizedR244SkillInventoryObservation(normalized), null);
}

for (const userIdState of ['absent', 'null', 'undefined']) {
  const payload = battlePayload();
  const row = payload.teams.ally.players_by_num['1'];
  if (userIdState === 'absent') delete row.user_id;
  else row.user_id = userIdState === 'null' ? null : undefined;
  const normalized = normalize(payload);
  assert.equal(normalized.decision.isViewerTurn, true,
    userIdState + ' roster user_id remains unavailable, not an invented contradiction');
  assert.equal(normalized.decision.currentTurnRowUserId.matchesPageUserId, null);
  assert.equal(normalized.decision.currentTurnRowUserId.sourceState, userIdState);
  assert.equal(normalized.decision.canSubmitServerRequest, true);
}

// A turn key that resolves to multiple viewer-side roster rows is
// ambiguous even when the first row's owner ID matches. Do not let the public
// decision path pick a first match while the private capability path refuses it.
{
  const payload = battlePayload();
  payload.teams.ally.players_by_num['2'] = {
    ...payload.teams.ally.players_by_num['1']
  };
  assert.throws(() => normalize(payload), error =>
    error?.code === 'GAME_CLIENT_TURN_KEY_AMBIGUOUS_IN_TEAM_ROSTER'
      && error.turnKey === 'ally:1'
      && error.matchingRows === 2);
}

// Descriptor-only read of the selected row owner: an accessor is rejected
// without executing caller code while the current-viewer identity is checked.
{
  const payload = battlePayload();
  let getterCalls = 0;
  Object.defineProperty(payload.teams.ally.players_by_num['1'], 'user_id', {
    configurable: true,
    enumerable: true,
    get() { getterCalls += 1; return 'u-1'; }
  });
  assert.throws(() => normalize(payload), error =>
    error?.code === 'GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID'
      && error.path === 'teams.ally.players_by_num.1.user_id'
      && error.valueType === 'accessor');
  assert.equal(getterCalls, 0);
}

// Only the page panel that consumes Advanced Resource gets those inputs
// attached to its affordance. Heal-grid candidates still carry the global
// viewer token precheck, but do not claim to consume the attack-panel meter gate.
{
  const payload = battlePayload();
  payload.me.tokens = 3;
  payload.me.advanced_resource = 0;
  payload.me.advanced_resource_max = 100;
  payload.me.skills = [{
    id: 'heal-grid-1',
    name: 'Heal',
    target: 'ally_alive',
    cost: 2,
    resource_cost: 25,
    requires_full_resource: 1
  }];
  const normalized = normalize(payload);
  assert.equal(normalized.clientActionCandidates.length, 1);
  const candidate = normalized.clientActionCandidates[0];
  assert.equal(candidate.skillName, 'Heal');
  assert.deepEqual(candidate.clientInputEvidence, {
    schema: 'veyra.current_viewer_ui_resource_precheck.r244.v1',
    responseBinding: {
      sourceEndpoint: 'pvp_battle_state.php',
      responseScope: 'same_normalized_response_object',
      matchId: 7001,
      turnNo: 4,
      lastLogId: 12,
      actorBindingStatus: 'verified_current_viewer_turn',
      actorUnitKey: 'ally:1',
      actorSide: 'ally',
      rosterUserIdSourcePath: 'teams.ally.players_by_num.1.user_id',
      rosterUserIdSourceState: 'nonempty_string',
      rosterUserIdMatchesPageUserId: true
    },
    tokenBalance: {
      sourcePath: 'me.tokens',
      sourceState: 'number_positive',
      value: 3,
      fallbackApplied: false,
      temporalScope: 'same_response_viewer_ui_precheck'
    }
  });
  assert.equal(Object.hasOwn(candidate.clientInputEvidence, 'advancedResource'), false);
  assert.equal(Object.hasOwn(candidate.clientInputEvidence, 'advancedResourceMax'), false);
  assert.equal(candidate.clientDisableReasons.includes('client_requires_full_advanced_resource'), false,
    'the Heal panel does not use the skillsGrid full-meter UI check');
  assert.equal(candidate.clientDisableReasons.includes('client_advanced_resource_below_skill_cost'), false,
    'the Heal panel does not use the skillsGrid resource-cost UI check');
}

// The frontend's max-resource `Math.max(1, value || 100)` has two
// distinct transforms. A truthy numeric string "0" bypasses the || default but
// still triggers the minimum clamp; keep that separate from fallbackApplied.
{
  const payload = battlePayload();
  payload.me.advanced_resource_max = '0';
  const normalized = normalize(payload);
  const candidate = normalized.clientActionCandidates[0];
  assert.equal(candidate.clientInputEvidence.advancedResourceMax.sourceState, 'nonempty_string');
  assert.equal(candidate.clientInputEvidence.advancedResourceMax.preClampValue, 0);
  assert.equal(candidate.clientInputEvidence.advancedResourceMax.value, 1);
  assert.equal(candidate.clientInputEvidence.advancedResourceMax.fallbackApplied, false);
  assert.equal(candidate.clientInputEvidence.advancedResourceMax.minimumClampApplied, true);
}

// The viewer UI values can still describe the page's rendered affordances
// outside an authenticated own-turn decision, but their evidence must not
// claim a controlled-actor binding in that case.
{
  const payload = battlePayload();
  payload.turn.user_id = 'another-account';
  const normalized = normalize(payload);
  const binding = normalized.clientActionCandidates[0].clientInputEvidence.responseBinding;
  assert.equal(binding.actorBindingStatus, 'not_verified_current_viewer_turn');
  assert.equal(binding.actorUnitKey, null);
  assert.equal(binding.actorSide, null);
  assert.equal(binding.matchId, 7001);
  assert.equal(binding.turnNo, 4);
  assert.equal(binding.lastLogId, 12);
}

// R244 current effective combat values carry the exact normalized response
// capability into the actor-only feature projection. Self-declared profile
// watermarks or a profile object copied from another poll are not identity.
{
  const makeProfilePayload = () => {
    const payload = battlePayload();
    Object.assign(payload.teams.ally.players_by_num['1'], {
      shield: 0,
      attack_core_effective: 200,
      equipment_attack: 20,
      pet_attack_contribution: 5,
      defense_core_effective: 100,
      equipment_defense: 10,
      pet_defense_contribution: 4,
      pet_defense_raw_total: 2
    });
    return payload;
  };
  const projectProfile = engineInput => {
    const enemy = engineInput.roster.find(unit => unit.side === 'enemy');
    const legalAction = {
      actorId: engineInput.actorId,
      targetId: enemy.id,
      skill: 'Slash',
      kind: 'attack',
      targets: [enemy.id],
      targetCount: 1
    };
    const selectorInput = StrategicObservation.buildActorObservableSelectorInput({
      roster: engineInput.roster,
      actorId: engineInput.actorId,
      legalActions: [legalAction],
      perspectiveSide: 'ally',
      ply: 0
    });
    const observation = selectorInput.observation;
    const actorRow = observation.units.find(row => row.ref === observation.perspective.actorRef);
    const features = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
      observation, selectorInput.candidates[0]
    );
    return { observation, actorRow, features };
  };

  const firstPayload = makeProfilePayload();
  const firstEngineInput = gameClientState.buildGameClientNativeEngineInput({
    payload: firstPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const firstActor = firstEngineInput.roster.find(unit => unit.id === firstEngineInput.actorId);
  const firstBinding = gameClientState.readNativeR244CurrentViewerProfileBinding(
    firstActor, firstActor.currentCombatProfile
  );
  assert.ok(firstBinding && firstBinding.sourceResponseIdentity,
    'the Native actor row carries an opaque SourceResponseIdentity capability');
  assert.equal(firstBinding.matchId, 7001);
  assert.equal(firstBinding.turnNo, 4);
  assert.equal(firstBinding.lastLogId, 12);
  assert.equal(firstBinding.actorUnitKey, 'ally:1');
  assert.equal(firstBinding.actorSide, 'ally');
  assert.equal(firstBinding.position, 1);
  assert.equal(firstBinding.maxHpScaleSnapshot.sourceField, 'hp_max');
  assert.equal(firstBinding.maxHpScaleSnapshot.sourcePath,
    'teams.ally.players_by_num.1.hp_max');
  assert.equal(firstBinding.maxHpScaleSnapshot.state, 'number_positive');
  assert.equal(firstBinding.maxHpScaleSnapshot.value, 100);

  const firstProjection = projectProfile(firstEngineInput);
  assert.equal(firstProjection.actorRow.actorPrivateProfile.provenance, 'r244_same_response_declared');
  assert.equal(firstProjection.actorRow.actorPrivateProfile.channels.attackCore.value, 200);
  assert.equal(firstProjection.actorRow.actorPrivateProfile.channels.attackCore.stateCategory, 'known');
  assert.equal(firstProjection.actorRow.actorPrivateProfile.maxHpScale.stateCategory, 'known');
  assert.equal(firstProjection.actorRow.actorPrivateProfile.maxHpScale.provenance,
    'r244_same_response_declared');
  assert.equal(firstProjection.actorRow.actorPrivateProfile.maxHpScale.value, 100);
  assert.equal(firstProjection.features.actorPrivateR244_attackCoreProvenanceR244, 1);
  assert.equal(firstProjection.features.actorPrivateR244_attackCoreSourceFractionOfMaxHP, 2);
  assert.equal(firstProjection.features.actorPrivateR244_attackCoreEngineFractionOfMaxHP, 0);
  assert.equal(Object.prototype.hasOwnProperty.call(firstProjection.actorRow.public, 'attackCore'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(firstProjection.actorRow.actorPrivateProfile, 'sourceResponseIdentity'), false);

  // Separate normalized polls may retain every visible watermark. The private
  // response token and the exact profile-object pointer still differ.
  const secondPayload = makeProfilePayload();
  const secondEngineInput = gameClientState.buildGameClientNativeEngineInput({
    payload: secondPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const secondActor = secondEngineInput.roster.find(unit => unit.id === secondEngineInput.actorId);
  const secondBinding = gameClientState.readNativeR244CurrentViewerProfileBinding(
    secondActor, secondActor.currentCombatProfile
  );
  assert.notEqual(firstBinding.sourceResponseIdentity, secondBinding.sourceResponseIdentity,
    'two source polls with identical public watermarks have distinct opaque identities');
  secondActor.currentCombatProfile = firstActor.currentCombatProfile;
  assert.equal(gameClientState.readNativeR244CurrentViewerProfileBinding(
    secondActor, secondActor.currentCombatProfile
  ), null, 'copying a prior response profile onto a newer Native row cannot reuse its capability');
  const staleProjection = projectProfile(secondEngineInput);
  assert.equal(staleProjection.actorRow.actorPrivateProfile.provenance,
    'invalid_r244_profile_uninspectable');
  assert.equal(staleProjection.features.actorPrivateR244_attackCoreKnown, 0);
  assert.equal(staleProjection.features.actorPrivateR244_attackCoreProvenanceInvalid, 1);
  assert.equal(staleProjection.features.actorPrivateR244_attackCoreSourceFractionOfMaxHP, 0);

  // Each identity component is independently compared to the immutable
  // capability. Mutating a well-shaped old/current envelope cannot retain
  // same-response knownness.
  const mutations = [
    ['matchId', 8001],
    ['turnNo', 5],
    ['lastLogId', 13],
    ['actorUnitKey', 'ally:2']
  ];
  for (const [field, value] of mutations) {
    const payload = makeProfilePayload();
    const engineInput = gameClientState.buildGameClientNativeEngineInput({
      payload, pageUserId: 'u-1', myBattleSide: 'ally'
    });
    const actor = engineInput.roster.find(unit => unit.id === engineInput.actorId);
    actor.currentCombatProfile[field] = value;
    const projection = projectProfile(engineInput);
    assert.equal(projection.actorRow.actorPrivateProfile.provenance,
      'invalid_r244_profile_uninspectable', field + ' mismatch must invalidate the profile');
    assert.equal(projection.features.actorPrivateR244_attackCoreKnown, 0,
      field + ' mismatch must not emit a known source feature');
    assert.equal(projection.features.actorPrivateR244_attackCoreSourceFractionOfMaxHP, 0,
      field + ' mismatch must suppress the source numeric slot');
  }

  // The profile side cannot vouch for its own side by rewriting sourcePath to
  // match. The adapter-bound roster side remains authoritative.
  const transplantedPayload = makeProfilePayload();
  const transplantedInput = gameClientState.buildGameClientNativeEngineInput({
    payload: transplantedPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const transplantedActor = transplantedInput.roster.find(unit => unit.id === transplantedInput.actorId);
  transplantedActor.currentCombatProfile.actorSide = 'enemy';
  for (const field of transplantedActor.currentCombatProfile.fields) {
    field.sourcePath = field.sourcePath.replace('teams.ally.', 'teams.enemy.');
  }
  const sideProjection = projectProfile(transplantedInput);
  assert.equal(sideProjection.actorRow.actorPrivateProfile.provenance,
    'invalid_r244_profile_uninspectable');
  assert.equal(sideProjection.features.actorPrivateR244_attackCoreKnown, 0);
  assert.equal(sideProjection.features.actorPrivateR244_attackCoreProvenanceInvalid, 1);

  // The opaque capability also pins captured primitive values, not just the
  // response watermarks and profile object pointer. A caller cannot mutate
  // the mutable Engine row and its public source-state map together.
  const valueTamperedPayload = makeProfilePayload();
  const valueTamperedInput = gameClientState.buildGameClientNativeEngineInput({
    payload: valueTamperedPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const valueTamperedActor = valueTamperedInput.roster.find(unit => unit.id === valueTamperedInput.actorId);
  valueTamperedActor.attackCore = 999;
  const valueTamperedProjection = projectProfile(valueTamperedInput);
  assert.equal(valueTamperedProjection.actorRow.actorPrivateProfile.provenance,
    'invalid_r244_profile_uninspectable');
  assert.equal(valueTamperedProjection.features.actorPrivateR244_attackCoreKnown, 0);
  assert.equal(valueTamperedProjection.features.actorPrivateR244_attackCoreSourceFractionOfMaxHP, 0);

  // Matching a changed row value is insufficient when the original immutable
  // response snapshot says the source field had a different state.
  const stateTamperedPayload = makeProfilePayload();
  const stateTamperedInput = gameClientState.buildGameClientNativeEngineInput({
    payload: stateTamperedPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const stateTamperedActor = stateTamperedInput.roster.find(unit => unit.id === stateTamperedInput.actorId);
  stateTamperedActor.attackCore = 0;
  stateTamperedActor.sourceFieldStates.attack_core_effective = 'number_zero';
  const profileAttackCore = stateTamperedActor.currentCombatProfile.fields.find(field =>
    field.engineField === 'attackCore');
  profileAttackCore.state = 'number_zero';
  const stateTamperedProjection = projectProfile(stateTamperedInput);
  assert.equal(stateTamperedProjection.actorRow.actorPrivateProfile.provenance,
    'invalid_r244_profile_uninspectable');
  assert.equal(stateTamperedProjection.features.actorPrivateR244_attackCoreKnown, 0);
  assert.equal(stateTamperedProjection.features.actorPrivateR244_attackCoreSourceFractionOfMaxHP, 0);

  // Source hp_max is an independently pinned denominator. A changed
  // Engine/native maxHP must not rewrite it or invalidate the source channel.
  const maxHpTamperedPayload = makeProfilePayload();
  const maxHpTamperedInput = gameClientState.buildGameClientNativeEngineInput({
    payload: maxHpTamperedPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const maxHpTamperedActor = maxHpTamperedInput.roster.find(unit =>
    unit.id === maxHpTamperedInput.actorId);
  const pinnedProfileBinding = gameClientState.readNativeR244CurrentViewerProfileBinding(
    maxHpTamperedActor, maxHpTamperedActor.currentCombatProfile
  );
  assert.equal(Object.isFrozen(pinnedProfileBinding.maxHpScaleSnapshot), true);
  assert.equal(Reflect.set(pinnedProfileBinding.maxHpScaleSnapshot, 'value', 250), false);
  assert.equal(pinnedProfileBinding.maxHpScaleSnapshot.value, 100);
  maxHpTamperedActor.maxHP = 250;
  const maxHpTamperedProjection = projectProfile(maxHpTamperedInput);
  assert.equal(maxHpTamperedProjection.actorRow.actorPrivateProfile.provenance,
    'r244_same_response_declared');
  assert.equal(maxHpTamperedProjection.actorRow.actorPrivateProfile.maxHpScale.stateCategory,
    'known');
  assert.equal(maxHpTamperedProjection.actorRow.actorPrivateProfile.maxHpScale.value, 100);
  assert.equal(maxHpTamperedProjection.features.actorPrivateR244_attackCoreSourceFractionOfMaxHP, 2);
  assert.equal(maxHpTamperedProjection.features.actorPrivateR244_attackCoreProvenanceR244, 1);
  assert.equal(maxHpTamperedProjection.features.actorHpFraction,
    maxHpTamperedProjection.actorRow.public.hp / 250);

  // Rewriting the visible source-state tag does not rewrite the opaque snapshot.
  const hpMaxStateTamperedPayload = makeProfilePayload();
  const hpMaxStateTamperedInput = gameClientState.buildGameClientNativeEngineInput({
    payload: hpMaxStateTamperedPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const hpMaxStateTamperedActor = hpMaxStateTamperedInput.roster.find(unit =>
    unit.id === hpMaxStateTamperedInput.actorId);
  hpMaxStateTamperedActor.sourceFieldStates.hp_max = 'number_zero';
  const hpMaxStateTamperedProjection = projectProfile(hpMaxStateTamperedInput);
  assert.equal(hpMaxStateTamperedProjection.actorRow.actorPrivateProfile.provenance,
    'invalid_r244_profile_uninspectable');
  assert.equal(hpMaxStateTamperedProjection.actorRow.actorPrivateProfile.maxHpScale.stateCategory,
    'uninspectable');
  assert.equal(hpMaxStateTamperedProjection.features.actorPrivateR244_attackCoreProvenanceInvalid, 1);
  assert.equal(hpMaxStateTamperedProjection.features.actorPrivateR244_attackCoreSourceFractionOfMaxHP, 0);
}

// Unknown, null and malformed viewer-side copies do not fill or overwrite the
// Engine roster. Only its own same-response source row can seed native state.
{
  const payload = battlePayload();
  payload.me.tokens = 9;
  payload.me.advanced_resource = 25;
  payload.me.advanced_resource_max = 100;
  const row = payload.teams.ally.players_by_num['1'];
  delete row.tokens;
  delete row.advanced_resource;
  delete row.advanced_resource_max;
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const actor = engineInput.roster.find(unit => unit.id === engineInput.actorId);
  assert.equal(actor.sourceFieldStates.tokens, 'absent');
  assert.equal(actor.sourceFieldStates.advanced_resource, 'absent');
  assert.equal(actor.sourceFieldStates.advanced_resource_max, 'absent');
  assert.equal(Object.hasOwn(actor, 'tokens'), false);
  assert.equal(Object.hasOwn(actor, 'resource'), false);
  assert.equal(Object.hasOwn(actor, 'resourceMax'), false);
}

{
  const payload = battlePayload();
  payload.me.tokens = '0';
  const normalized = normalize(payload);
  assert.equal(normalized.me.sourceFieldStates.tokens, 'nonempty_string',
    'a numeric-looking viewer string remains distinguishable from a JSON number');
  assert.equal(normalized.teams.ally[0].tokensFieldState, 'number_zero',
    'the roster source state remains independently typed');
}

// The controlled skill inventory is exposed to the belief provider only
// through an R244-owned WeakMap sidecar on the exact normalized response object.
{
  const payload = battlePayload();
  const before = structuredClone(payload);
  const normalized = normalize(payload);
  const observation = gameClientState.readNormalizedR244SkillInventoryObservation(normalized);
  const viewerBinding = gameClientState.readNormalizedR244CurrentViewerBinding(normalized);
  assert.ok(observation, 'a verified living current-account turn owns a private skill snapshot');
  assert.deepEqual(viewerBinding, {
    source: 'r244_same_response_turn_binding',
    currentViewerTurnVerified: true,
    matchId: 7001,
    turnNo: 4,
    lastLogId: 12,
    unitKey: 'ally:1',
    side: 'ally',
    actorId: 'game-client:ally:1'
  });
  assert.equal(Object.isFrozen(viewerBinding), true,
    'the current-viewer identity is a normalizer-owned immutable capability');
  normalized.turn.key = 'enemy:1';
  normalized.turn.side = 'enemy';
  assert.equal(gameClientState.readNormalizedR244CurrentViewerBinding(normalized).unitKey, 'ally:1',
    'mutating the public normalized projection cannot rewrite the private actor binding');
  normalized.turn.key = 'ally:1';
  normalized.turn.side = 'ally';
  assert.deepEqual({
    schemaVersion: observation.schemaVersion,
    source: observation.source,
    sourceEndpoint: observation.sourceEndpoint,
    sourcePath: observation.sourcePath,
    temporalScope: observation.temporalScope,
    matchId: observation.matchId,
    turnNo: observation.turnNo,
    lastLogId: observation.lastLogId,
    actorUnitKey: observation.actorUnitKey,
    actorSide: observation.actorSide,
    sourceFieldState: observation.sourceFieldState
  }, {
    schemaVersion: '1.0.0',
    source: 'r244_normalized_me_skills',
    sourceEndpoint: 'pvp_battle_state.php',
    sourcePath: 'me.skills',
    temporalScope: 'current_same_response_actor_inventory',
    matchId: 7001,
    turnNo: 4,
    lastLogId: 12,
    actorUnitKey: 'ally:1',
    actorSide: 'ally',
    sourceFieldState: 'nonempty_array'
  });
  assert.equal(observation.skills[0].name, 'Slash');
  assert.deepEqual(payload, before, 'R244 sidecar construction must not mutate the raw response');
  assert.equal(Object.isFrozen(observation), true);
  assert.equal(Object.isFrozen(observation.skills), true);
  assert.equal(Object.isFrozen(observation.skills[0]), true);
  normalized.me.skills[0].name = 'caller-mutated-copy';
  assert.equal(observation.skills[0].name, 'Slash',
    'trusted inventory is an immutable snapshot, not the public mutable normalized row');

  const copiedState = { ...normalized };
  assert.equal(gameClientState.readNormalizedR244SkillInventoryObservation(copiedState), null,
    'copying visible normalized fields cannot forge the private R244 capability');
  assert.equal(gameClientState.readNormalizedR244EffectMemberObservations(copiedState), null,
    'copying visible normalized fields cannot forge public effect provenance');
  assert.equal(gameClientState.readNormalizedR244CurrentViewerBinding(copiedState), null,
    'copying visible normalized fields cannot forge the current-viewer identity capability');

  const wrongTurnPayload = battlePayload();
  wrongTurnPayload.turn.user_id = 'another-account';
  const wrongTurn = normalize(wrongTurnPayload);
  assert.equal(gameClientState.readNormalizedR244SkillInventoryObservation(wrongTurn), null,
    'a response that is not the page account own-turn cannot issue an inventory capability');
  assert.equal(gameClientState.readNormalizedR244EffectMemberObservations(wrongTurn), null,
    'a response that is not the page account own-turn cannot issue a response-bound roster capability');
  assert.equal(gameClientState.readNormalizedR244CurrentViewerBinding(wrongTurn), null,
    'a response that is not the page account own-turn cannot issue a current-viewer identity capability');

  const inventoryDisabled = gameClientState.normalizeGameClientBattleState(payload, {
    pageUserId: 'u-1',
    myBattleSide: 'ally',
    includeSkillInventory: false
  });
  assert.equal(gameClientState.readNormalizedR244SkillInventoryObservation(inventoryDisabled), null,
    'normalization that excludes skills cannot issue an inventory capability');
  const effects = gameClientState.readNormalizedR244EffectMemberObservations(inventoryDisabled);
  assert.ok(effects,
    'excluding private skills does not suppress public same-response roster effect provenance');
  assert.equal(effects.source, 'r244_normalized_roster_effect_members');
  assert.equal(effects.actors.find(row => row.actorUnitKey === 'ally:1').effectsFieldState,
    'empty_array');
  const inventoryDisabledBinding =
    gameClientState.readNormalizedR244CurrentViewerBinding(inventoryDisabled);
  assert.deepEqual(inventoryDisabledBinding, viewerBinding,
    'disabling optional private skill projection preserves the independent exact viewer-turn capability');
}

// A present R244 players_by_num entry is a real combatant row, not an
// empty initiative position. The Native bridge supplies an explicit own
// non-vacant disposition so downstream candidate enumerators do not infer
// occupancy from a missing caller property.
{
  const payload = battlePayload();
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload,
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  assert.equal(engineInput.roster.length, 2);
  for (let index = 0; index < engineInput.roster.length; index += 1) {
    const unit = engineInput.roster[index];
    assert.equal(Object.prototype.hasOwnProperty.call(unit, 'slotVacant'), true,
      unit.id + ' must carry explicit Native vacancy state');
    assert.equal(unit.slotVacant, false,
      unit.id + ' derives occupied state from its present R244 roster row');
  }
}

// R245 must use the same descriptor/value observation made by R244. A
// mutable Proxy descriptor cannot change a source field's knownness between
// normalization and Native projection, and the Native bridge must not invoke
// a second getter/read from the raw response row.
for (const [rawField, normalizedField, nativeField, sourceValue, expectedState] of [
  ['hp', 'hp', 'hp', 100, 'number_positive'],
  ['hp_max', 'hpMax', 'maxHP', 100, 'number_positive'],
  ['shield', 'shield', 'shield', 7, 'number_positive'],
  ['tokens', 'tokens', 'tokens', 0, 'number_zero'],
  ['tokens_max', 'tokensMax', 'tokensMax', 40, 'number_positive'],
  ['advanced_resource', 'advancedResource', 'resource', 0, 'number_zero'],
  ['advanced_resource_max', 'advancedResourceMax', 'resourceMax', 100, 'number_positive']
]) {
  const payload = battlePayload();
  const row = payload.teams.ally.players_by_num['1'];
  row[rawField] = sourceValue;
  let descriptorReads = 0;
  let getterReads = 0;
  const proxiedRow = new Proxy(row, {
    getOwnPropertyDescriptor(target, key) {
      if (key === rawField) {
        descriptorReads += 1;
        if (descriptorReads > 1) {
          return {
            configurable: true,
            enumerable: true,
            get() {
              getterReads += 1;
              return null;
            }
          };
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    get(target, key, receiver) {
      if (key === rawField) {
        getterReads += 1;
        throw new Error('Native projection must not re-read the raw source field');
      }
      return Reflect.get(target, key, receiver);
    }
  });
  payload.teams.ally.players_by_num['1'] = proxiedRow;
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const actor = engineInput.roster.find(unit => unit.id === engineInput.actorId);
  assert.equal(actor[nativeField], sourceValue,
    rawField + ' Native value must derive from the descriptor snapshot');
  assert.equal(actor.sourceFieldStates[rawField], expectedState,
    rawField + ' knownness must derive from the same descriptor snapshot');
  assert.equal(descriptorReads, 1, rawField + ' descriptor must be inspected once');
  assert.equal(getterReads, 0, rawField + ' raw getter must not execute');
}

// Missing current resource/max state must survive the R244 → Native bridge
// without either field being synthesized from the client-only UI fallback.
{
  const payload = battlePayload();
  const row = payload.teams.ally.players_by_num['1'];
  delete row.advanced_resource;
  delete row.advanced_resource_max;

  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const actor = engineInput.roster.find(unit => unit.id === engineInput.actorId);
  assert.equal(actor.sourceFieldStates.advanced_resource, 'absent');
  assert.equal(actor.sourceFieldStates.advanced_resource_max, 'absent');
  assert.equal(Object.prototype.hasOwnProperty.call(actor, 'resource'), false,
    'an absent resource source must not become a Native zero');
  assert.equal(Object.prototype.hasOwnProperty.call(actor, 'resourceMax'), false,
    'an absent maximum source must not become a Native 100');
  assert.throws(() => advancedResource.readAdvancedResource(actor), error =>
    error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownResourceFields.includes('resource'),
    'the Native resource reader must reject the bridged missing current value');
}

// A present zero current resource remains a real value, but it does not make
// a missing maximum known or eligible for a default.
{
  const payload = battlePayload();
  const row = payload.teams.ally.players_by_num['1'];
  row.advanced_resource = 0;
  delete row.advanced_resource_max;

  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const actor = engineInput.roster.find(unit => unit.id === engineInput.actorId);
  assert.equal(actor.sourceFieldStates.advanced_resource, 'number_zero');
  assert.equal(actor.sourceFieldStates.advanced_resource_max, 'absent');
  assert.equal(actor.resource, 0);
  assert.equal(Object.prototype.hasOwnProperty.call(actor, 'resourceMax'), false);
  assert.throws(() => advancedResource.readAdvancedResource(actor), error =>
    error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownResourceMaxFields.includes('resourceMax'),
    'the Native resource reader must reject a missing maximum despite an explicit zero current value');
}

// Explicit null is preserved as a distinct own observation; it is not
// collapsed into absence or a synthetic numeric default by the bridge.
{
  const payload = battlePayload();
  const row = payload.teams.ally.players_by_num['1'];
  row.advanced_resource = null;
  row.advanced_resource_max = null;

  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const actor = engineInput.roster.find(unit => unit.id === engineInput.actorId);
  assert.equal(actor.sourceFieldStates.advanced_resource, 'null');
  assert.equal(actor.sourceFieldStates.advanced_resource_max, 'null');
  assert.equal(Object.prototype.hasOwnProperty.call(actor, 'resource'), true);
  assert.equal(Object.prototype.hasOwnProperty.call(actor, 'resourceMax'), true);
  assert.equal(actor.resource, null);
  assert.equal(actor.resourceMax, null);
}

{
  const payload = battlePayload();
  const row = payload.teams.ally.players_by_num['1'];
  row.advanced_class_name = '';
  row.role = 'Warrior';
  let descriptorReads = 0;
  let getterReads = 0;
  const proxiedRow = new Proxy(row, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'role') {
        descriptorReads += 1;
        if (descriptorReads > 1) return undefined;
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    get(target, key, receiver) {
      if (key === 'role') {
        getterReads += 1;
        throw new Error('Native projection must not re-read the role source field');
      }
      return Reflect.get(target, key, receiver);
    }
  });
  payload.teams.ally.players_by_num['1'] = proxiedRow;
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const actor = engineInput.roster.find(unit => unit.id === engineInput.actorId);
  assert.equal(actor.class, 'Warrior');
  assert.equal(actor.sourceFieldStates.role, 'nonempty_string');
  assert.equal(descriptorReads, 1, 'fallback role descriptor must be inspected once');
  assert.equal(getterReads, 0, 'fallback role getter must not execute');
}

// Native-only state evidence must not widen the stable R244 public status map.
{
  const normalized = normalize(battlePayload());
  const actor = normalized.teams.ally.find(unit => unit.key === 'ally:1');
  assert.ok(actor && actor.sourceFieldStates);
  assert.deepEqual({ ...actor.sourceFieldStates }, {
    hp: 'number_positive',
    alive: 'boolean_true',
    hp_max: 'number_positive',
    shield: 'absent',
    reviveShieldAmount: 'absent',
    reviveShieldTurns: 'absent'
  });
  assert.equal(gameClientState.readNormalizedR244SourceFieldState(actor, 'tokens'),
    'uninspectable',
    'Native-only token provenance stays outside the public R244 status capability');
}

// The native bridge uses role only as a fallback when no advanced class
// is available. A populated advanced_class_name must prevent role reads in
// both normalization and source-field provenance construction.
{
  const payload = battlePayload();
  const row = payload.teams.ally.players_by_num['1'];
  const counter = { count: 0 };
  attachGetter(row, 'role', counter, 'unused-role');
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload,
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  const actor = engineInput.roster.find(unit => unit.id === engineInput.actorId);
  assert.equal(actor.class, 'Warrior');
  assert.equal(Object.prototype.hasOwnProperty.call(actor, 'role'), false);
  assert.equal(counter.count, 0, 'unused role accessor must remain unobserved by the native bridge');
}

// Slot accessors previously executed in Object.entries(players_by_num).
{
  const payload = battlePayload();
  const counter = { count: 0 };
  const row = payload.teams.ally.players_by_num['1'];
  delete payload.teams.ally.players_by_num['1'];
  attachGetter(payload.teams.ally.players_by_num, '1', counter, row);
  assertRefused(payload, 'teams.ally.players_by_num.1', 'accessor');
  assert.equal(counter.count, 0);
}

// Required row identity and life state are read from descriptors, never
// through ordinary property access.
for (const field of ['key', 'alive']) {
  const payload = battlePayload();
  const counter = { count: 0 };
  attachGetter(payload.teams.ally.players_by_num['1'], field, counter,
    field === 'key' ? 'ally:1' : true);
  assertRefused(payload, 'teams.ally.players_by_num.1.' + field, 'accessor');
  assert.equal(counter.count, 0, field + ' own getter must not execute');
}

// An inherited optional field is not treated as an observed value or as a
// trustworthy absence; prototype inspection must not evaluate the getter.
for (const field of ['hp', 'role', 'effects']) {
  const payload = battlePayload();
  const row = payload.teams.ally.players_by_num['1'];
  // role is a consumed fallback only when advanced_class_name is absent or
  // blank; make that condition explicit before testing its inherited form.
  if (field === 'role') row.advanced_class_name = '';
  const inheritedValue = row[field];
  delete row[field];
  const prototype = Object.create(Object.getPrototypeOf(row));
  const counter = { count: 0 };
  attachGetter(prototype, field, counter, inheritedValue);
  Object.setPrototypeOf(row, prototype);
  assertRefused(payload, 'teams.ally.players_by_num.1.' + field, 'inherited');
  assert.equal(counter.count, 0, field + ' inherited getter must not execute');
}

// A nonblank advanced class makes role an unconsumed fallback, so even an
// accessor descriptor must remain unobserved by ordinary normalization.
{
  const payload = battlePayload();
  const row = payload.teams.ally.players_by_num['1'];
  const counter = { count: 0 };
  attachGetter(row, 'role', counter, 'unused-role');
  const normalized = normalize(payload);
  assert.equal(normalized.teams.ally[0].advancedClassName, 'Warrior');
  assert.equal(normalized.teams.ally[0].role, null);
  assert.equal(counter.count, 0, 'unused role accessor must remain unobserved');
}

// Own optional accessors and effect-member accessors are refused before the
// normalized value can be consumed.
for (const field of ['hp', 'username', 'advanced_resource', 'effects']) {
  const payload = battlePayload();
  const counter = { count: 0 };
  attachGetter(payload.teams.enemy.players_by_num['1'], field, counter,
    field === 'effects' ? [] : 7);
  assertRefused(payload, 'teams.enemy.players_by_num.1.' + field, 'accessor');
  assert.equal(counter.count, 0, field + ' own getter must not execute');
}
{
  const payload = battlePayload();
  const counter = { count: 0 };
  payload.teams.enemy.players_by_num['1'].effects = [{
    key: 'poison',
    kind: 'status',
    label: 'Poison',
    value: '2'
  }];
  attachGetter(payload.teams.enemy.players_by_num['1'].effects[0],
    'turns', counter, 2);
  assertRefused(payload, 'teams.enemy.players_by_num.1.effects[0].turns', 'accessor');
  assert.equal(counter.count, 0, 'effect member getter must not execute');
}

// Array index accessors and holes cannot be evaluated or silently projected
// as partial effect rows.
{
  const payload = battlePayload();
  const counter = { count: 0 };
  const effects = new Array(1);
  attachGetter(effects, '0', counter, { key: 'poison' });
  payload.teams.enemy.players_by_num['1'].effects = effects;
  assertRefused(payload, 'teams.enemy.players_by_num.1.effects[0]', 'accessor');
  assert.equal(counter.count, 0);
}
{
  const payload = battlePayload();
  payload.teams.enemy.players_by_num['1'].effects = new Array(1);
  assertRefused(payload, 'teams.enemy.players_by_num.1.effects[0]', 'sparse_array');
}

// Object-valued source fields cannot run caller-controlled string/numeric
// coercion while constructing the current-viewer roster.
// Identity objects are rejected by type before any conversion. Numeric
// object metadata preserves the existing invalid-number diagnostic; ordinary
// object text values use the legacy "[object Object]" result without invoking
// the object's coercion hooks.
{
  const payload = battlePayload();
  const counter = { count: 0 };
  payload.teams.ally.players_by_num['1'].key = coercionSentinel(counter, 'battle key');
  assertRefused(payload, 'teams.ally.players_by_num.1.key', 'object');
  assert.equal(counter.count, 0);
}
{
  const payload = battlePayload();
  const counter = { count: 0 };
  payload.teams.enemy.players_by_num['1'].hp = coercionSentinel(counter, 'roster hp');
  assert.throws(
    () => normalize(payload),
    error => error?.code === 'GAME_CLIENT_STATE_NUMBER_INVALID'
      && error.path === 'teams.enemy.players_by_num.1.hp'
  );
  assert.equal(counter.count, 0);
}
{
  const payload = battlePayload();
  const counter = { count: 0 };
  payload.teams.enemy.players_by_num['1'].alive = coercionSentinel(counter, 'alive');
  assertRefused(payload, 'teams.enemy.players_by_num.1.alive', 'object');
  assert.equal(counter.count, 0);
}
{
  const payload = battlePayload();
  const counter = { count: 0 };
  payload.teams.enemy.players_by_num['1'].role = coercionSentinel(counter, 'role');
  assert.equal(normalize(payload).teams.enemy[0].role, '[object Object]');
  assert.equal(counter.count, 0);
}
{
  const payload = battlePayload();
  const counter = { count: 0 };
  payload.teams.enemy.players_by_num['1'].effects = [{
    label: coercionSentinel(counter, 'effect label')
  }];
  assert.equal(normalize(payload).teams.enemy[0].effects[0].label, '[object Object]');
  assert.equal(counter.count, 0);
}
{
  const payload = battlePayload();
  const counter = { count: 0 };
  payload.teams.enemy.players_by_num['1'].effects = [{
    turns: coercionSentinel(counter, 'effect turns')
  }];
  assert.throws(
    () => normalize(payload),
    error => error?.code === 'GAME_CLIENT_STATE_NUMBER_INVALID'
      && error.path === 'teams.enemy.players_by_num.1.effects[0].turns'
  );
  assert.equal(counter.count, 0);
}

// A Proxy may claim an ordinary object prototype and expose no coercion
// descriptors while still trapping [[Get]]. Text and numeric projections
// canonicalize/reject objects without invoking that trap.
{
  const payload = battlePayload();
  let getTrapCalls = 0;
  const proxy = new Proxy({}, {
    get(_target, key) {
      if (key === Symbol.toPrimitive || key === 'toString' || key === 'valueOf') {
        getTrapCalls += 1;
        throw new Error('Proxy coercion get trap must not execute');
      }
      return undefined;
    }
  });
  payload.teams.enemy.players_by_num['1'].role = proxy;
  assert.equal(normalize(payload).teams.enemy[0].role, '[object Object]');
  assert.equal(getTrapCalls, 0);
}
{
  const payload = battlePayload();
  let getTrapCalls = 0;
  const proxy = new Proxy({}, {
    get(_target, key) {
      if (key === Symbol.toPrimitive || key === 'toString' || key === 'valueOf') {
        getTrapCalls += 1;
        throw new Error('Proxy numeric coercion get trap must not execute');
      }
      return undefined;
    }
  });
  payload.teams.enemy.players_by_num['1'].hp = proxy;
  assert.throws(
    () => normalize(payload),
    error => error?.code === 'GAME_CLIENT_STATE_NUMBER_INVALID'
      && error.path === 'teams.enemy.players_by_num.1.hp'
  );
  assert.equal(getTrapCalls, 0);
}

// Reflection traps are allowed to execute, but their thrown value is never
// inspected for fields such as "code" while normalizing the failure.
{
  const payload = battlePayload();
  let codeGetterCalls = 0;
  const thrown = {};
  Object.defineProperty(thrown, 'code', {
    get() {
      codeGetterCalls += 1;
      throw new Error('thrown error code getter must not execute');
    }
  });
  const original = payload.teams.enemy.players_by_num['1'];
  const proxyRow = new Proxy(original, {
    getPrototypeOf() { throw thrown; }
  });
  payload.teams.enemy.players_by_num['1'] = proxyRow;
  assertRefused(
    payload,
    'teams.enemy.players_by_num.1.effects',
    'reflection_error'
  );
  assert.equal(codeGetterCalls, 0);
}

// An ordinary-looking Proxy cannot smuggle executable coercion through
// a get trap. Canonicalization preserves the default plain-object text while
// ensuring String() is called only on a fresh local object.
{
  let coercionGets = 0;
  const payload = battlePayload();
  payload.teams.enemy.players_by_num['1'].role = new Proxy({}, {
    get(_target, key) {
      if (key === Symbol.toPrimitive || key === 'toString' || key === 'valueOf') {
        coercionGets += 1;
        return () => 'Mage';
      }
      return undefined;
    }
  });
  const state = normalize(payload);
  assert.equal(state.teams.enemy[0].role, '[object Object]');
  assert.equal(coercionGets, 0, 'Proxy coercion get trap must not execute');
}

// Revoked proxies make Array.isArray throw. Normalize those failures at
// the same fixed source-field boundary for roster maps, effects arrays and
// nested effect records instead of leaking a raw TypeError.
for (const [target, path] of [
  [Object.create(null), 'teams.ally.players_by_num']
]) {
  const revocable = Proxy.revocable(target, {});
  revocable.revoke();
  const payload = battlePayload();
  payload.teams.ally.players_by_num = revocable.proxy;
  assertRefused(payload, path, 'reflection_error');
}
{
  const revocable = Proxy.revocable([], {});
  revocable.revoke();
  const payload = battlePayload();
  payload.teams.enemy.players_by_num['1'].effects = revocable.proxy;
  assertRefused(payload, 'teams.enemy.players_by_num.1.effects', 'reflection_error');
}
{
  const revocable = Proxy.revocable({}, {});
  revocable.revoke();
  const payload = battlePayload();
  payload.teams.enemy.players_by_num['1'].effects = [revocable.proxy];
  assertRefused(payload, 'teams.enemy.players_by_num.1.effects[0]', 'reflection_error');
}

// Proxy reflection traps can execute, but their thrown values must be
// normalized without property reads or coercion.
{
  let ownKeysTraps = 0;
  const rosterMap = new Proxy({ '1': battlePayload().teams.ally.players_by_num['1'] }, {
    ownKeys() {
      ownKeysTraps += 1;
      throw new Error('roster ownKeys trap');
    }
  });
  const payload = battlePayload();
  payload.teams.ally.players_by_num = rosterMap;
  assertRefused(payload, 'teams.ally.players_by_num', 'reflection_error');
  assert.equal(ownKeysTraps, 1);
}
{
  let descriptorTraps = 0;
  const row = new Proxy(battlePayload().teams.enemy.players_by_num['1'], {
    getOwnPropertyDescriptor(target, key) {
      descriptorTraps += 1;
      throw new Error('row descriptor trap');
    }
  });
  const payload = battlePayload();
  payload.teams.enemy.players_by_num['1'] = row;
  assertRefused(payload, 'teams.enemy.players_by_num.1.key', 'reflection_error');
  assert.equal(descriptorTraps, 1);
}

// A reflection trap may throw a hostile object. Error normalization must
// never read its properties while producing the fixed source-field diagnostic.
{
  let thrownCodeReads = 0;
  const hostileThrownValue = new Proxy({}, {
    get(_target, key) {
      if (key === 'code') {
        thrownCodeReads += 1;
        throw new Error('thrown error code must not be inspected');
      }
      return undefined;
    }
  });
  const row = new Proxy(battlePayload().teams.enemy.players_by_num['1'], {
    getPrototypeOf() {
      throw hostileThrownValue;
    }
  });
  const payload = battlePayload();
  payload.teams.enemy.players_by_num['1'] = row;
  assertRefused(payload, 'teams.enemy.players_by_num.1.effects', 'reflection_error');
  assert.equal(thrownCodeReads, 0, 'arbitrary thrown value properties must not be read');
}

// Required alive presence keeps its established diagnostic, while genuinely
// absent optional fields and the effects presence states retain their meaning.
{
  const missingAlive = battlePayload();
  delete missingAlive.teams.enemy.players_by_num['1'].alive;
  assertRefused(missingAlive, null, null, 'GAME_CLIENT_UNIT_LIFE_STATE_MISSING');

  const missingOptional = battlePayload();
  const row = missingOptional.teams.enemy.players_by_num['1'];
  delete row.hp;
  delete row.hp_max;
  delete row.role;
  delete row.effects;
  const state = normalize(missingOptional);
  const enemy = state.teams.enemy[0];
  assert.equal(enemy.hp, null);
  assert.equal(enemy.hpMax, null);
  assert.equal(enemy.role, null);
  assert.equal(enemy.effects, null);
  assert.equal(enemy.effectsFieldPresent, false);
  assert.equal(enemy.effectsFieldState, 'missing');
}
for (const [value, expectedState, expectedEffects] of [
  [null, 'null', null],
  [[], 'empty_array', []],
  ['malformed', 'malformed_type', null]
]) {
  const payload = battlePayload();
  payload.teams.enemy.players_by_num['1'].effects = value;
  const enemy = normalize(payload).teams.enemy[0];
  assert.equal(enemy.effectsFieldState, expectedState);
  assert.deepEqual(enemy.effects, expectedEffects);
}

// The same R244 normalizer also consumes top-level state containers and
// current actor/turn metadata before it reaches the roster. Those reads must
// use the own-data projection too; R245's later eligibility check is not a
// substitute for safe R244 normalization.
for (const [label, configure, expectedPath] of [
  ['payload.ok', (payload, counter) => attachGetter(payload, 'ok', counter, true), 'battleState.ok'],
  ['payload.match', (payload, counter) => attachGetter(payload, 'match', counter, payload.match), 'battleState.match'],
  ['payload.me', (payload, counter) => attachGetter(payload, 'me', counter, payload.me), 'battleState.me'],
  ['payload.turn', (payload, counter) => attachGetter(payload, 'turn', counter, payload.turn), 'battleState.turn'],
  ['payload.viewer', (payload, counter) => attachGetter(payload, 'viewer', counter, {}), 'battleState.viewer'],
  ['payload.teams', (payload, counter) => attachGetter(payload, 'teams', counter, payload.teams), 'battleState.teams'],
  ['payload.last_log_id', (payload, counter) => attachGetter(payload, 'last_log_id', counter, 12), 'battleState.last_log_id'],
  ['payload.new_logs', (payload, counter) => attachGetter(payload, 'new_logs', counter, []), 'battleState.new_logs'],
  ['match.ended', (payload, counter) => attachGetter(payload.match, 'ended', counter, false), 'match.ended'],
  ['match.auto_play', (payload, counter) => attachGetter(payload.match, 'auto_play', counter, false), 'match.auto_play'],
  ['me.user_id', (payload, counter) => attachGetter(payload.me, 'user_id', counter, 'u-1'), 'me.user_id'],
  ['me.in_match', (payload, counter) => attachGetter(payload.me, 'in_match', counter, true), 'me.in_match'],
  ['me.alive', (payload, counter) => attachGetter(payload.me, 'alive', counter, true), 'me.alive'],
  ['me.skills', (payload, counter) => attachGetter(payload.me, 'skills', counter, []), 'me.skills'],
  ['turn.user_id', (payload, counter) => attachGetter(payload.turn, 'user_id', counter, 'u-1'), 'turn.user_id'],
  ['turn.side', (payload, counter) => attachGetter(payload.turn, 'side', counter, 'ally'), 'turn.side'],
  ['turn.key', (payload, counter) => attachGetter(payload.turn, 'key', counter, 'ally:1'), 'turn.key'],
  ['viewer.is_party_leader', (payload, counter) => {
    payload.viewer = {};
    attachGetter(payload.viewer, 'is_party_leader', counter, true);
  }, 'viewer.is_party_leader'],
  ['teams.ally', (payload, counter) => attachGetter(payload.teams, 'ally', counter, payload.teams.ally), 'teams.ally'],
  ['teams.ally.players_by_num', (payload, counter) => {
    attachGetter(payload.teams.ally, 'players_by_num', counter, payload.teams.ally.players_by_num);
  }, 'teams.ally.players_by_num']
]) {
  const payload = battlePayload();
  const counter = { count: 0 };
  configure(payload, counter);
  assertRefused(payload, expectedPath, 'accessor');
  assert.equal(counter.count, 0, label + ' getter must not execute during R244 normalization');
}

// Skill-array accessors are rejected at their own index before normalizeSkill
// or any candidate construction can observe them.
{
  const payload = battlePayload();
  const counter = { count: 0 };
  const descriptor = payload.me.skills[0];
  delete payload.me.skills[0];
  attachGetter(payload.me.skills, '0', counter, descriptor);
  assertRefused(payload, 'me.skills[0]', 'accessor');
  assert.equal(counter.count, 0, 'me.skills index getter must not execute');
}

// Inherited top-level containers are not a fallback for an absent own JSON
// field, and their accessors are inspected without evaluation.
{
  const payload = battlePayload();
  const counter = { count: 0 };
  const value = payload.match;
  delete payload.match;
  const prototype = Object.create(Object.getPrototypeOf(payload));
  attachGetter(prototype, 'match', counter, value);
  Object.setPrototypeOf(payload, prototype);
  assertRefused(payload, 'battleState.match', 'inherited');
  assert.equal(counter.count, 0, 'inherited match getter must not execute');
}

// Identity and numeric metadata use the same safe coercion boundary.
{
  const payload = battlePayload();
  const counter = { count: 0 };
  payload.turn.key = coercionSentinel(counter, 'turn.key');
  assertRefused(payload, 'turn.key', 'object');
  assert.equal(counter.count, 0);
}
{
  const payload = battlePayload();
  const counter = { count: 0 };
  payload.match.turn_no = coercionSentinel(counter, 'match.turn_no');
  assert.throws(
    () => normalize(payload),
    error => error?.code === 'GAME_CLIENT_STATE_NUMBER_INVALID'
      && error.path === 'match.turn_no'
  );
  assert.equal(counter.count, 0);
}

// A hostile Proxy may return itself from getPrototypeOf. The own-data
// reader must detect the identity cycle and refuse promptly rather than
// spinning forever while searching for an absent optional row field.
{
  const payload = battlePayload();
  const original = payload.teams.enemy.players_by_num['1'];
  let proxy;
  proxy = new Proxy(original, {
    getPrototypeOf() {
      return proxy;
    }
  });
  payload.teams.enemy.players_by_num['1'] = proxy;
  assertRefused(
    payload,
    'teams.enemy.players_by_num.1.effects',
    'prototype_cycle'
  );
}

// Even an acyclic but abnormally deep Proxy prototype chain is bounded; its
// trap may be observed a finite number of times, but cannot make normalization
// unbounded.
{
  const payload = battlePayload();
  const original = payload.teams.enemy.players_by_num['1'];
  let calls = 0;
  let deepPrototype = Object.create(null);
  for (let index = 0; index < 130; index += 1) {
    deepPrototype = Object.create(deepPrototype);
  }
  const proxy = new Proxy(original, {
    getPrototypeOf() {
      calls += 1;
      return deepPrototype;
    }
  });
  payload.teams.enemy.players_by_num['1'] = proxy;
  assertRefused(
    payload,
    'teams.enemy.players_by_num.1.effects',
    'prototype_depth_limit'
  );
  assert.equal(calls, 1, 'only the proxy boundary should be queried before depth refusal');
}

// Every remaining array-shape decision on consumed response data uses
// descriptor-safe normalization. A revoked Proxy must not leak a native
// Array.isArray TypeError from viewer, skills, identity, or log fields.
for (const [label, configure, path] of [
  ['viewer', payload => {
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    payload.viewer = revoked.proxy;
  }, 'battleState.viewer'],
  ['skills', payload => {
    const revoked = Proxy.revocable([], {});
    revoked.revoke();
    payload.me.skills = revoked.proxy;
  }, 'me.skills'],
  ['season_match', payload => {
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    payload.season_match = revoked.proxy;
  }, 'battle-state response.season_match'],
  ['match', payload => {
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    payload.match = revoked.proxy;
  }, 'battle-state response.match'],
  ['new_logs', payload => {
    const revoked = Proxy.revocable([], {});
    revoked.revoke();
    payload.new_logs = revoked.proxy;
  }, 'battleState.new_logs']
]) {
  const payload = battlePayload();
  configure(payload);
  assertRefused(payload, path, 'reflection_error');
}

// Symbols nested inside arrays would throw during Array#join coercion even
// after object members are canonicalized. Reject them at their own path.
{
  const payload = battlePayload();
  payload.teams.enemy.players_by_num['1'].role = ['safe', Symbol('hostile-array-value')];
  assertRefused(payload, 'teams.enemy.players_by_num.1.role[1]', 'symbol');
}
{
  const payload = battlePayload();
  payload.teams.enemy.players_by_num['1'].hp = [Symbol('hostile-number-value')];
  assertRefused(payload, 'teams.enemy.players_by_num.1.hp[0]', 'symbol');
}

// Optional layouts remain diagnostics only: revoked proxies degrade to an
// unavailable-layout diagnostic without blocking the same-response roster.
{
  const payload = battlePayload();
  const revoked = Proxy.revocable([], {});
  revoked.revoke();
  const state = gameClientState.normalizeGameClientBattleState(payload, {
    pageUserId: 'u-1', myBattleSide: 'ally', allyLayout: revoked.proxy, enemyLayout: [1]
  });
  assert.equal(state.formationLayoutAvailable, false);
  assert.equal(state.formationLayoutErrors.ally, 'reflection_error');
  assert.equal(state.teams.enemy.length, 1);
}

// The shared same-response match-identity resolver is an adjacent consumer
// of the R244 envelope. Its nested match identity descriptor reflection must
// also normalize arbitrary Proxy failures without inspecting thrown values.
{
  const payload = battlePayload();
  let codeGetterCalls = 0;
  const thrown = {};
  Object.defineProperty(thrown, 'code', {
    get() {
      codeGetterCalls += 1;
      throw new Error('match identity thrown code getter must not execute');
    }
  });
  const originalMatch = payload.match;
  payload.match = new Proxy(originalMatch, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'match_id') throw thrown;
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assert.throws(
    () => normalize(payload),
    error => error?.code === 'GAME_CLIENT_MATCH_IDENTITY_INVALID'
      && error.field === 'match.match_id'
      && error.valueType === 'reflection_error'
  );
  assert.equal(codeGetterCalls, 0,
    'match-identity reflection failure must not inspect the thrown value');
}


// The R245 native Engine roster projection must preserve exact own-data Bleed
// counters and record absence/accessor/inherited states without reading them.
{
  const payload = battlePayload();
  const enemyRow = payload.teams.enemy.players_by_num['1'];
  enemyRow.bleedStacks = 2;
  enemyRow.bleedTurns = 8;
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const enemy = engineInput.roster.find(unit => unit.side === 'enemy');
  assert.equal(enemy.bleedStacks, 2);
  assert.equal(enemy.bleedTurns, 8);
  assert.equal(enemy.sourceFieldStates.bleedStacks, 'number_positive');
  assert.equal(enemy.sourceFieldStates.bleedTurns, 'number_positive');
}

{
  const payload = battlePayload();
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const enemy = engineInput.roster.find(unit => unit.side === 'enemy');
  assert.equal(enemy.sourceFieldStates.bleedStacks, 'absent');
  assert.equal(enemy.sourceFieldStates.bleedTurns, 'absent');
  assert.equal(Object.hasOwn(enemy, 'bleedStacks'), false);
  assert.equal(Object.hasOwn(enemy, 'bleedTurns'), false);
}

// R244 captures explicit absence/accessor state for the Engine Frostfire
// ledger field without inventing an empty active ledger from a UI effect label.
{
  const payload = battlePayload();
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const enemy = engineInput.roster.find(unit => unit.side === 'enemy');
  assert.equal(enemy.frostfireEffectsFieldState, 'absent');
  assert.equal(Object.hasOwn(enemy, 'frostfireEffects'), false);
  assert.equal(Object.hasOwn(enemy.sourceFieldStates, 'frostfireEffects'), false,
    'Frostfire knownness must remain outside NativeTransition’s strict Stun/Burn sourceFieldStates schema');
}

{
  const payload = battlePayload();
  const enemyRow = payload.teams.enemy.players_by_num['1'];
  let getterCalls = 0;
  Object.defineProperty(enemyRow, 'frostfireEffects', {
    enumerable: true,
    configurable: true,
    get() {
      getterCalls += 1;
      throw new Error('Frostfire ledger accessor must not execute');
    }
  });
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const enemy = engineInput.roster.find(unit => unit.side === 'enemy');
  assert.equal(enemy.frostfireEffectsFieldState, 'accessor');
  assert.equal(Object.hasOwn(enemy, 'frostfireEffects'), false);
  assert.equal(Object.hasOwn(enemy.sourceFieldStates, 'frostfireEffects'), false);
  assert.equal(getterCalls, 0);
}

// Present Frostfire source data uses the dedicated knownness property
// without widening the strict Stun/Burn sourceFieldStates map.
{
  const payload = battlePayload();
  const enemyRow = payload.teams.enemy.players_by_num['1'];
  enemyRow.frostfireEffects = [{
    remainingDamage: 20, totalDamage: 20, turns: 2, turnsRemaining: 2
  }];
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const enemy = engineInput.roster.find(unit => unit.side === 'enemy');
  assert.equal(enemy.frostfireEffectsFieldState, 'nonempty_array');
  assert.equal(Object.hasOwn(enemy, 'frostfireEffects'), false);
  assert.equal(Object.hasOwn(enemy.sourceFieldStates, 'frostfireEffects'), false);
}

// The R244 -> R245 Frostfire knownness sidecar must pass through the
// maintained NativeTransition unchanged for absent, present and accessor
// source fields. It remains separate from the strict R246 sourceFieldStates
// map and does not materialize the client ledger as Engine Frostfire state.
for (const frostfireCase of [
  {
    name: 'absent',
    expected: 'absent',
    install() {}
  },
  {
    name: 'present',
    expected: 'nonempty_array',
    install(row) {
      row.frostfireEffects = [{
        remainingDamage: 50,
        totalDamage: 100,
        turns: 2,
        turnsRemaining: 2
      }];
    }
  },
  {
    name: 'accessor',
    expected: 'accessor',
    install(row, counter) {
      Object.defineProperty(row, 'frostfireEffects', {
        enumerable: true,
        configurable: true,
        get() {
          counter.count += 1;
          throw new Error('R244 Frostfire sidecar must not invoke the source accessor');
        }
      });
    }
  }
]) {
  const payload = battlePayload();
  const actorRow = payload.teams.ally.players_by_num['1'];
  const enemyRow = payload.teams.enemy.players_by_num['1'];
  actorRow.advanced_class_name = 'Cleric';
  actorRow.tokens = 10;
  actorRow.tokens_max = 40;
  enemyRow.tokens = 20;
  enemyRow.tokens_max = 40;
  // NativeTransition validates resource provenance for every roster row, not
  // only the acting unit. Supply an explicit source-backed zero for this
  // fixture so the Frostfire sidecar regression reaches the Native consumer.
  enemyRow.advanced_resource = 0;
  enemyRow.advanced_resource_max = 100;
  enemyRow.advanced_resource_name = 'Focus';
  addCombatProfile(actorRow);
  addCombatProfile(enemyRow);
  const accessorCounter = { count: 0 };
  frostfireCase.install(enemyRow, accessorCounter);

  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const enemy = engineInput.roster.find(unit => unit.side === 'enemy');
  const actor = engineInput.roster.find(unit => unit.id === engineInput.actorId);
  assert.equal(enemy.frostfireEffectsFieldState, frostfireCase.expected,
    frostfireCase.name + ' Frostfire state is preserved by the R244/R245 adapter');
  assert.equal(Object.hasOwn(enemy, 'frostfireEffects'), false,
    'R244 observation never becomes a trusted active Engine ledger');
  assert.equal(Object.hasOwn(enemy.sourceFieldStates, 'frostfireEffects'), false,
    'Frostfire state never widens the strict R246 source-field map');

  const transition = NativeTransition.createNativeActionTransition({
    actionResolvers: {
      Heal({ state }) {
        return { afterState: state.slice(), mutations: [], uncertainty: [] };
      }
    }
  });
  const result = transition(engineInput.roster, {
    actorId: actor.id,
    targetId: actor.id,
    skill: skillRules.getSkill('Heal'),
    turnBonus: 0,
    resourceTransition: null,
    tokenTransition: {
      cost: 5,
      gain: 4,
      max: 40,
      costPhase: 'after_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    }
  }, {
    rng: new RandomStream(940),
    eventKey: 'r244-native-frostfire-knownness-' + frostfireCase.name
  });

  const detachedActor = result.afterState.find(unit => unit.id === actor.id);
  const detachedEnemy = result.afterState.find(unit => unit.id === enemy.id);
  assert.equal(detachedActor.tokens, 9,
    'the maintained Native token transition remains operational with Frostfire ' + frostfireCase.name + ' knownness');
  assert.equal(detachedEnemy.frostfireEffectsFieldState, frostfireCase.expected,
    'NativeTransition carries the independent Frostfire knownness sidecar');
  assert.equal(Object.hasOwn(detachedEnemy.sourceFieldStates, 'frostfireEffects'), false,
    'the strict R246 provenance record remains unchanged after Native detachment');
  assert.equal(accessorCounter.count, 0,
    frostfireCase.name + ' raw Frostfire accessors must never execute');
}

{
  const payload = battlePayload();
  const enemyRow = payload.teams.enemy.players_by_num['1'];
  let getterCalls = 0;
  Object.defineProperty(enemyRow, 'bleedTurns', {
    enumerable: true,
    configurable: true,
    get() {
      getterCalls += 1;
      throw new Error('Bleed source accessor must not execute');
    }
  });
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const enemy = engineInput.roster.find(unit => unit.side === 'enemy');
  assert.equal(enemy.sourceFieldStates.bleedTurns, 'accessor');
  assert.equal(Object.hasOwn(enemy, 'bleedTurns'), false);
  assert.equal(getterCalls, 0);
}

{
  const payload = battlePayload();
  const enemyRow = payload.teams.enemy.players_by_num['1'];
  Object.setPrototypeOf(enemyRow, { bleedStacks: 2 });
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const enemy = engineInput.roster.find(unit => unit.side === 'enemy');
  assert.equal(enemy.sourceFieldStates.bleedStacks, 'inherited');
  assert.equal(Object.hasOwn(enemy, 'bleedStacks'), false);
}

// A Proxy has trap must not be able to hide inherited status fields from
// the native hypothesis provenance projection. Descriptor ancestry, not [[Has]],
// determines whether a Poison/Bleed source field is inherited or absent.
{
  const payload = battlePayload();
  const enemyRow = payload.teams.enemy.players_by_num['1'];
  const inheritedPrototype = Object.create(Object.getPrototypeOf(enemyRow));
  Object.defineProperty(inheritedPrototype, 'bleedStacks', {
    configurable: true,
    enumerable: true,
    value: 3,
    writable: true
  });
  Object.setPrototypeOf(enemyRow, inheritedPrototype);
  let hasCalls = 0;
  payload.teams.enemy.players_by_num['1'] = new Proxy(enemyRow, {
    has(_target, _key) {
      hasCalls += 1;
      return false;
    }
  });
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const enemy = engineInput.roster.find(unit => unit.side === 'enemy');
  assert.equal(enemy.sourceFieldStates.bleedStacks, 'inherited',
    'an inherited Bleed counter must not be downgraded to absent');
  assert.equal(Object.hasOwn(enemy, 'bleedStacks'), false);
  assert.equal(hasCalls, 0, 'status ancestry checks must not invoke Proxy has traps');
}

// Inherited skill targets must not fall through to the client default of enemy
// when a Proxy has trap falsely reports the inherited field absent.
{
  const payload = battlePayload();
  const skill = payload.me.skills[0];
  delete skill.target;
  const inheritedPrototype = Object.create(Object.getPrototypeOf(skill));
  Object.defineProperty(inheritedPrototype, 'target', {
    configurable: true,
    enumerable: true,
    value: 'ally',
    writable: true
  });
  Object.setPrototypeOf(skill, inheritedPrototype);
  let hasCalls = 0;
  payload.me.skills[0] = new Proxy(skill, {
    has(_target, _key) {
      hasCalls += 1;
      return false;
    }
  });
  assert.throws(() => normalize(payload), error => error?.code === 'GAME_CLIENT_SKILL_TARGET_INVALID'
    && error.path === 'me.skills[0].target'
    && error.present === false
    && error.valueType === 'inherited');
  assert.equal(hasCalls, 0, 'skill target ancestry checks must not invoke Proxy has traps');
}

// Skill-target ancestry inspection must also fail closed when Proxy
// reflection itself fails; an uninspectable target must never become "enemy".
{
  const payload = battlePayload();
  const skill = payload.me.skills[0];
  delete skill.target;
  let hasCalls = 0;
  payload.me.skills[0] = new Proxy(skill, {
    getPrototypeOf() {
      throw new Error('target prototype reflection failure');
    },
    has() {
      hasCalls += 1;
      return false;
    }
  });
  assert.throws(
    () => normalize(payload),
    error => error?.code === 'GAME_CLIENT_SKILL_TARGET_INVALID'
      && error.path === 'me.skills[0].target'
      && error.present === false
      && error.valueType === 'reflection_error'
  );
  assert.equal(hasCalls, 0, 'target reflection failure must not invoke Proxy has traps');
}

{
  const payload = battlePayload();
  const skill = payload.me.skills[0];
  delete skill.target;
  const prototype = new Proxy(Object.getPrototypeOf(skill), {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'target') throw new Error('inherited target descriptor failure');
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  Object.setPrototypeOf(skill, prototype);
  let hasCalls = 0;
  payload.me.skills[0] = new Proxy(skill, {
    has() {
      hasCalls += 1;
      return false;
    }
  });
  assert.throws(
    () => normalize(payload),
    error => error?.code === 'GAME_CLIENT_SKILL_TARGET_INVALID'
      && error.path === 'me.skills[0].target'
      && error.present === false
      && error.valueType === 'reflection_error'
  );
  assert.equal(hasCalls, 0, 'descriptor reflection failure must not invoke Proxy has traps');
}

// Own-descriptor Proxy failures must map to the skill-target diagnostic
// instead of escaping as native reflection exceptions.
{
  const payload = battlePayload();
  const skill = payload.me.skills[0];
  let hasCalls = 0;
  payload.me.skills[0] = new Proxy(skill, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'target') throw new Error('own target descriptor failure');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    has() {
      hasCalls += 1;
      return false;
    }
  });
  assert.throws(
    () => normalize(payload),
    error => error?.code === 'GAME_CLIENT_SKILL_TARGET_INVALID'
      && error.path === 'me.skills[0].target'
      && error.present === false
      && error.valueType === 'reflection_error'
  );
  assert.equal(hasCalls, 0, 'own target descriptor failure must not invoke Proxy has traps');
}

// Skill metadata descriptor failures use their established field diagnostic.
{
  const payload = battlePayload();
  const skill = payload.me.skills[0];
  let hasCalls = 0;
  payload.me.skills[0] = new Proxy(skill, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'cost') throw new Error('own cost descriptor failure');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    has() {
      hasCalls += 1;
      return false;
    }
  });
  assert.throws(
    () => normalize(payload),
    error => error?.code === 'GAME_CLIENT_SKILL_DESCRIPTOR_FIELD_INVALID'
      && error.path === 'me.skills[0].cost'
      && error.present === false
      && error.valueType === 'reflection_error'
  );
  assert.equal(hasCalls, 0, 'own skill descriptor failure must not invoke Proxy has traps');
}

// Skill-target ancestry cycles fail closed with a stable symbolic reason.
{
  const payload = battlePayload();
  const skill = payload.me.skills[0];
  delete skill.target;
  let prototypeCalls = 0;
  let hasCalls = 0;
  const cyclicPrototype = new Proxy({}, {
    getPrototypeOf() {
      prototypeCalls += 1;
      return cyclicPrototype;
    }
  });
  payload.me.skills[0] = new Proxy(skill, {
    getPrototypeOf() {
      prototypeCalls += 1;
      return cyclicPrototype;
    },
    has() {
      hasCalls += 1;
      return false;
    }
  });
  assert.throws(
    () => normalize(payload),
    error => error?.code === 'GAME_CLIENT_SKILL_TARGET_INVALID'
      && error.path === 'me.skills[0].target'
      && error.present === false
      && error.valueType === 'prototype_cycle'
  );
  assert.equal(prototypeCalls, 2, 'prototype-cycle detection must stop at the repeated object');
  assert.equal(hasCalls, 0, 'prototype-cycle detection must not invoke Proxy has traps');
}

// The inherited-field walk stops at its 128-link inspection cap instead of
// following an adversarially long but otherwise ordinary prototype chain.
{
  const payload = battlePayload();
  const skill = payload.me.skills[0];
  delete skill.target;
  let prototypeCalls = 0;
  let hasCalls = 0;
  let prototype = Object.create(null);
  for (let index = 0; index < 129; index += 1) {
    prototype = Object.create(prototype);
  }
  payload.me.skills[0] = new Proxy(skill, {
    getPrototypeOf() {
      prototypeCalls += 1;
      return prototype;
    },
    has() {
      hasCalls += 1;
      return false;
    }
  });
  assert.throws(
    () => normalize(payload),
    error => error?.code === 'GAME_CLIENT_SKILL_TARGET_INVALID'
      && error.path === 'me.skills[0].target'
      && error.present === false
      && error.valueType === 'prototype_depth_limit'
  );
  assert.equal(prototypeCalls, 1, 'depth-limit detection must not reread the source prototype');
  assert.equal(hasCalls, 0, 'depth-limit detection must not invoke Proxy has traps');
}

// Cost/readiness metadata share the same own-data reader. A false-negative
// Proxy has trap cannot turn an inherited cost into an absent-field zero default.
for (const [field, inheritedValue] of [
  ['cost', 7],
  ['resource_cost', 4],
  ['requires_full_resource', 1],
  ['advanced_skill_id', 88]
]) {
  const payload = battlePayload();
  const skill = payload.me.skills[0];
  delete skill[field];
  const inheritedPrototype = Object.create(Object.getPrototypeOf(skill));
  Object.defineProperty(inheritedPrototype, field, {
    configurable: true,
    enumerable: true,
    value: inheritedValue,
    writable: true
  });
  Object.setPrototypeOf(skill, inheritedPrototype);
  let hasCalls = 0;
  payload.me.skills[0] = new Proxy(skill, {
    has(_target, _key) {
      hasCalls += 1;
      return false;
    }
  });
  assert.throws(
    () => normalize(payload),
    error => error?.code === 'GAME_CLIENT_SKILL_DESCRIPTOR_FIELD_INVALID'
      && error.path === `me.skills[0].${field}`
      && error.present === false
      && error.valueType === 'inherited',
    `${field}: inherited data must remain invalid when Proxy has reports absent`
  );
  assert.equal(hasCalls, 0, `${field}: own-data ancestry checks must not invoke Proxy has traps`);
}


 // Native Poison/Bleed status values and source states must use the exact R244
// descriptor snapshot. A second raw-row inspection could otherwise read a
// changed descriptor and split the value from its knownness.
{
  const payload = battlePayload();
  const enemyRow = payload.teams.enemy.players_by_num['1'];
  const sourceValues = {
    poisonTurns: 2,
    poisoned: true,
    bleedStacks: 2,
    bleedTurns: 8
  };
  const laterValues = {
    poisonTurns: 9,
    poisoned: false,
    bleedStacks: 1,
    bleedTurns: 3
  };
  Object.assign(enemyRow, sourceValues);
  const descriptorReads = Object.fromEntries(
    Object.keys(sourceValues).map(field => [field, 0]));
  const getterReads = Object.fromEntries(
    Object.keys(sourceValues).map(field => [field, 0]));
  payload.teams.enemy.players_by_num['1'] = new Proxy(enemyRow, {
    getOwnPropertyDescriptor(target, key) {
      if (Object.prototype.hasOwnProperty.call(sourceValues, key)) {
        descriptorReads[key] += 1;
        return {
          configurable: true,
          enumerable: true,
          writable: true,
          value: descriptorReads[key] === 1 ? sourceValues[key] : laterValues[key]
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    get(target, key, receiver) {
      if (Object.prototype.hasOwnProperty.call(sourceValues, key)) {
        getterReads[key] += 1;
        throw new Error('Native status projection must not read the raw row');
      }
      return Reflect.get(target, key, receiver);
    }
  });
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const nativeEnemy = engineInput.roster.find(unit =>
    engineInput.nativeIdToBattleKey[unit.id] === 'enemy:1');
  assert.deepEqual(descriptorReads,
    { poisonTurns: 1, poisoned: 1, bleedStacks: 1, bleedTurns: 1 },
    'R244 captures each Native Poison/Bleed status descriptor exactly once');
  assert.deepEqual(getterReads,
    { poisonTurns: 0, poisoned: 0, bleedStacks: 0, bleedTurns: 0 },
    'Native status projection does not invoke raw-row getters');
  for (const [field, value] of Object.entries(sourceValues)) {
    assert.equal(nativeEnemy[field], value,
      field + ' Native value comes from the first descriptor snapshot');
    assert.equal(nativeEnemy.sourceFieldStates[field], value === true
      ? 'boolean_true' : 'number_positive',
    field + ' Native knownness comes from the same descriptor snapshot');
  }
}

// Reflection failures while reading either Bleed counter are normalized
// without inspecting the thrown value or leaving an incomplete roster.
{
  const payload = battlePayload();
  let thrownCodeReads = 0;
  const hostileThrown = {};
  Object.defineProperty(hostileThrown, 'code', {
    get() {
      thrownCodeReads += 1;
      throw new Error('status reflection thrown-value getter must not execute');
    }
  });
  const enemyRow = payload.teams.enemy.players_by_num['1'];
  payload.teams.enemy.players_by_num['1'] = new Proxy(enemyRow, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'bleedStacks') throw hostileThrown;
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assert.throws(
    () => gameClientState.buildGameClientNativeEngineInput({
      payload, pageUserId: 'u-1', myBattleSide: 'ally'
    }),
    error => error?.code === 'GAME_CLIENT_UNIT_SOURCE_FIELD_INVALID'
      && error.path === 'teams.enemy.players_by_num.1.bleedStacks'
      && error.valueType === 'reflection_error'
  );
  assert.equal(thrownCodeReads, 0);
}

// Optional prior-Revive shield state is captured from the exact response
// through own data descriptors. It is not synthesized when absent, inherited
// or accessor-backed, and malformed values retain their source classification.
{
  const payload = battlePayload();
  const enemyRow = payload.teams.enemy.players_by_num['1'];
  enemyRow.reviveShieldAmount = 0;
  enemyRow.reviveShieldTurns = 2;
  const state = normalize(payload);
  const normalizedEnemy = state.teams.enemy.find(unit => unit.key === 'enemy:1');
  assert.equal(gameClientState.readNormalizedR244SourceFieldState(
    normalizedEnemy, 'reviveShieldAmount'), 'number_zero');
  assert.equal(gameClientState.readNormalizedR244SourceFieldState(
    normalizedEnemy, 'reviveShieldTurns'), 'number_positive');
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const nativeEnemy = engineInput.roster.find(unit =>
    engineInput.nativeIdToBattleKey[unit.id] === 'enemy:1');
  assert.equal(nativeEnemy.reviveShieldAmount, 0);
  assert.equal(nativeEnemy.reviveShieldTurns, 2);
  assert.equal(nativeEnemy.sourceFieldStates.reviveShieldAmount, 'number_zero');
  assert.equal(nativeEnemy.sourceFieldStates.reviveShieldTurns, 'number_positive');
}

// Engine-facing mechanic state is copied only from R244's first-read own-data
// snapshots. Zero/false and the Burn final-action latch tuple remain exact values.
{
  const payload = battlePayload();
  const enemyRow = payload.teams.enemy.players_by_num['1'];
  Object.assign(enemyRow, {
    chaosMarks: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: true
  });
  normalize(payload);
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const nativeEnemy = engineInput.roster.find(unit =>
    engineInput.nativeIdToBattleKey[unit.id] === 'enemy:1');
  const expected = {
    chaosMarks: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: true
  };
  for (const [field, value] of Object.entries(expected)) {
    assert.equal(nativeEnemy[field], value, field + ' must preserve its exact observed value');
    assert.equal(nativeEnemy.sourceFieldStates[field],
      field === 'burnDamagePenaltyActive' ? 'boolean_false'
        : field === 'burnActionPending' ? 'boolean_true' : 'number_zero');
  }
}

// The Native bridge preserves source knownness without invoking inherited or
// own accessors; malformed own values are retained for the Engine preflight.
{
  const payload = battlePayload();
  const enemyRow = payload.teams.enemy.players_by_num['1'];
  const prototype = Object.create(Object.getPrototypeOf(enemyRow));
  let getterCalls = 0;
  Object.defineProperties(prototype, {
    chaosMarks: { configurable: true, enumerable: true, value: 9 },
    stunTurns: { configurable: true, enumerable: true, get() { getterCalls += 1; return 5; } }
  });
  Object.setPrototypeOf(enemyRow, prototype);
  Object.defineProperty(enemyRow, 'burnTurns', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 3; }
  });
  enemyRow.burnDamagePenaltyActive = 'false';
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const nativeEnemy = engineInput.roster.find(unit =>
    engineInput.nativeIdToBattleKey[unit.id] === 'enemy:1');
  assert.deepEqual({
    chaosMarks: nativeEnemy.sourceFieldStates.chaosMarks,
    stunTurns: nativeEnemy.sourceFieldStates.stunTurns,
    burnTurns: nativeEnemy.sourceFieldStates.burnTurns,
    burnDamagePenaltyActive: nativeEnemy.sourceFieldStates.burnDamagePenaltyActive,
    burnActionPending: nativeEnemy.sourceFieldStates.burnActionPending
  }, {
    chaosMarks: 'inherited', stunTurns: 'inherited', burnTurns: 'accessor',
    burnDamagePenaltyActive: 'nonempty_string', burnActionPending: 'absent'
  });
  assert.equal(Object.hasOwn(nativeEnemy, 'chaosMarks'), false);
  assert.equal(Object.hasOwn(nativeEnemy, 'stunTurns'), false);
  assert.equal(Object.hasOwn(nativeEnemy, 'burnTurns'), false);
  assert.equal(nativeEnemy.burnDamagePenaltyActive, 'false');
  assert.equal(Object.hasOwn(nativeEnemy, 'burnActionPending'), false);
  assert.equal(getterCalls, 0);
}

// Omission and inherited properties remain distinguishable. The native bridge
// never copies inherited values or turns an absent shield clock into zero.
{
  const payload = battlePayload();
  const enemyRow = payload.teams.enemy.players_by_num['1'];
  const inheritedPrototype = Object.create(Object.getPrototypeOf(enemyRow));
  Object.defineProperties(inheritedPrototype, {
    reviveShieldAmount: { configurable: true, enumerable: true, value: 0 },
    reviveShieldTurns: { configurable: true, enumerable: true, value: 2 }
  });
  Object.setPrototypeOf(enemyRow, inheritedPrototype);
  const state = normalize(payload);
  const normalizedEnemy = state.teams.enemy.find(unit => unit.key === 'enemy:1');
  assert.equal(gameClientState.readNormalizedR244SourceFieldState(
    normalizedEnemy, 'reviveShieldAmount'), 'inherited');
  assert.equal(gameClientState.readNormalizedR244SourceFieldState(
    normalizedEnemy, 'reviveShieldTurns'), 'inherited');
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const nativeEnemy = engineInput.roster.find(unit =>
    engineInput.nativeIdToBattleKey[unit.id] === 'enemy:1');
  assert.equal(nativeEnemy.sourceFieldStates.reviveShieldAmount, 'inherited');
  assert.equal(nativeEnemy.sourceFieldStates.reviveShieldTurns, 'inherited');
  assert.equal(Object.hasOwn(nativeEnemy, 'reviveShieldAmount'), false);
  assert.equal(Object.hasOwn(nativeEnemy, 'reviveShieldTurns'), false);
}

// Own accessors are classified without invoking either getter. A valid sibling
// field is retained, but the accessor-backed value remains absent on Engine input.
{
  const payload = battlePayload();
  const enemyRow = payload.teams.enemy.players_by_num['1'];
  const calls = { amount: 0, turns: 0 };
  Object.defineProperty(enemyRow, 'reviveShieldAmount', {
    configurable: true, enumerable: true,
    get() { calls.amount += 1; return 0; }
  });
  enemyRow.reviveShieldTurns = 0;
  const state = normalize(payload);
  const normalizedEnemy = state.teams.enemy.find(unit => unit.key === 'enemy:1');
  assert.equal(gameClientState.readNormalizedR244SourceFieldState(
    normalizedEnemy, 'reviveShieldAmount'), 'accessor');
  assert.equal(gameClientState.readNormalizedR244SourceFieldState(
    normalizedEnemy, 'reviveShieldTurns'), 'number_zero');
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const nativeEnemy = engineInput.roster.find(unit =>
    engineInput.nativeIdToBattleKey[unit.id] === 'enemy:1');
  assert.equal(nativeEnemy.sourceFieldStates.reviveShieldAmount, 'accessor');
  assert.equal(nativeEnemy.sourceFieldStates.reviveShieldTurns, 'number_zero');
  assert.equal(Object.hasOwn(nativeEnemy, 'reviveShieldAmount'), false);
  assert.equal(nativeEnemy.reviveShieldTurns, 0);
  assert.deepEqual(calls, { amount: 0, turns: 0 });
}

// A changing Proxy descriptor must not split R244's source-type proof from
// the value copied into the Native Engine roster. The native bridge consumes
// the exact first-read sidecar snapshot and never reflects these fields again.
{
  const payload = battlePayload();
  const enemyRow = payload.teams.enemy.players_by_num['1'];
  const descriptorReads = { amount: 0, turns: 0 };
  payload.teams.enemy.players_by_num['1'] = new Proxy(enemyRow, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'reviveShieldAmount') {
        descriptorReads.amount += 1;
        return {
          configurable: true, enumerable: true, writable: true,
          value: descriptorReads.amount === 1 ? 0 : 50
        };
      }
      if (key === 'reviveShieldTurns') {
        descriptorReads.turns += 1;
        return {
          configurable: true, enumerable: true, writable: true,
          value: descriptorReads.turns === 1 ? 0 : 3
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const nativeEnemy = engineInput.roster.find(unit =>
    engineInput.nativeIdToBattleKey[unit.id] === 'enemy:1');
  assert.deepEqual(descriptorReads, { amount: 1, turns: 1 },
    'R244 captures each optional Revive descriptor exactly once');
  assert.equal(nativeEnemy.reviveShieldAmount, 0,
    'Native uses the first observed amount, not a later descriptor value');
  assert.equal(nativeEnemy.reviveShieldTurns, 0,
    'Native uses the first observed clock, not a later descriptor value');
  assert.equal(nativeEnemy.sourceFieldStates.reviveShieldAmount, 'number_zero');
  assert.equal(nativeEnemy.sourceFieldStates.reviveShieldTurns, 'number_zero');
}

// Malformed own-data values are preserved without coercion so R423 and the
// native Revive preflight can distinguish them from explicit numeric zero.
{
  const payload = battlePayload();
  const enemyRow = payload.teams.enemy.players_by_num['1'];
  enemyRow.reviveShieldAmount = '0';
  enemyRow.reviveShieldTurns = 1.5;
  const state = normalize(payload);
  const normalizedEnemy = state.teams.enemy.find(unit => unit.key === 'enemy:1');
  assert.equal(gameClientState.readNormalizedR244SourceFieldState(
    normalizedEnemy, 'reviveShieldAmount'), 'nonempty_string');
  assert.equal(gameClientState.readNormalizedR244SourceFieldState(
    normalizedEnemy, 'reviveShieldTurns'), 'number_positive');
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const nativeEnemy = engineInput.roster.find(unit =>
    engineInput.nativeIdToBattleKey[unit.id] === 'enemy:1');
  assert.equal(nativeEnemy.reviveShieldAmount, '0');
  assert.equal(nativeEnemy.reviveShieldTurns, 1.5);
  assert.equal(nativeEnemy.sourceFieldStates.reviveShieldAmount, 'nonempty_string');
  assert.equal(nativeEnemy.sourceFieldStates.reviveShieldTurns, 'number_positive');
}

// A same-response Native row is detached into the Engine-owned Effects
// boundary only after its exact source values and knownness are captured. This
// allows the maintained damage transition to consume an active Revive layer
// without weakening the active-state ownership check for ordinary caller rows.
{
  const payload = battlePayload();
  const enemyRow = payload.teams.enemy.players_by_num['1'];
  enemyRow.shield = 20;
  enemyRow.reviveShieldAmount = 20;
  enemyRow.reviveShieldTurns = 2;

  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const nativeEnemy = engineInput.roster.find(unit =>
    engineInput.nativeIdToBattleKey[unit.id] === 'enemy:1');
  assert.equal(nativeEnemy.reviveShieldAmount, 20);
  assert.equal(nativeEnemy.reviveShieldTurns, 2);
  assert.equal(nativeEnemy.sourceFieldStates.reviveShieldAmount, 'number_positive');
  assert.equal(nativeEnemy.sourceFieldStates.reviveShieldTurns, 'number_positive');

  const absorbed = effects.applyDamage(nativeEnemy, 10, {
    source: 'r244-native-revive-shield-boundary',
    tag: 'shield_test'
  });
  assert.equal(absorbed.blocked, 10,
    'the detached Native snapshot is an Engine-owned combatant for Revive absorption');
  assert.equal(absorbed.dealt, 0);
  assert.equal(nativeEnemy.hp, 90);
  assert.equal(nativeEnemy.shield, 10);
  assert.equal(nativeEnemy.reviveShieldAmount, 10);
  assert.equal(nativeEnemy.reviveShieldTurns, 2,
    'damage depletion does not consume the recipient-owned full-turn clock');

  assert.equal(enemyRow.hp, 90);
  assert.equal(enemyRow.shield, 20,
    'Engine damage simulation cannot mutate the page-owned source row');
  assert.equal(enemyRow.reviveShieldAmount, 20);
  assert.equal(enemyRow.reviveShieldTurns, 2);

  const advancedEffects = effects.advanceApplierAction(
    engineInput.roster, engineInput.actorId
  );
  assert.ok(Array.isArray(advancedEffects),
    'generic Engine-owned Native rows without an Aegis ledger do not enter the Aegis expiry transaction');

  
  // Exercise the full model-facing deterministic attack path as well as the
  // direct owner-action boundary above. Both Native participants deliberately
  // lack a source Aegis ledger; a Revive-safe/general ownership marker must not
  // enroll either row in the Aegis-only preview transaction.
  const forecastPayload = battlePayload();
  const knownMechanicState = {
    poisonTurns: 0,
    poisoned: false,
    chaosMarks: 0,
    stunTurns: 0,
    burnTurns: 0,
    burnDamagePenaltyActive: false,
    burnActionPending: true
  };
  const forecastActorRow = forecastPayload.teams.ally.players_by_num['1'];
  const forecastTargetRow = forecastPayload.teams.enemy.players_by_num['1'];
  Object.assign(forecastActorRow, knownMechanicState, { shield: 0 });
  Object.assign(forecastTargetRow, knownMechanicState, { shield: 0 });
  addCombatProfile(forecastActorRow);
  addCombatProfile(forecastTargetRow);
  const forecastBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: forecastPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const forecastActor = forecastBridge.roster.find(unit => unit.id === forecastBridge.actorId);
  const forecastTarget = forecastBridge.roster.find(unit => unit.side === 'enemy');
  assert.equal(Object.hasOwn(forecastActor, 'aegisProtections'), false);
  assert.equal(Object.hasOwn(forecastTarget, 'aegisProtections'), false);
  const nativeNoAegisSlashDecision = strategicPolicy.chooseStrategicMove({
    state: { combatants: forecastBridge.roster },
    actorId: forecastBridge.actorId,
    legalActions: [{
      actorId: forecastBridge.actorId,
      targetId: forecastTarget.id,
      skill: { name: 'Slash', kind: 'atk' },
      kind: 'atk'
    }],
    luckSamples: 0
  });
  assert.equal(nativeNoAegisSlashDecision.rankedActions.length, 1);
  assert.equal(nativeNoAegisSlashDecision.rankedActions[0].rankingEligible, true,
    'the real deterministic Native Slash forecast completes without Aegis participation');
  assert.notEqual(nativeNoAegisSlashDecision.rankedActions[0].deterministic.status,
    'outcome_unresolved');
  assert.notEqual(nativeNoAegisSlashDecision.chosenAction, null);
}

// An exhaustive empty same-side defeated-target partition is complete even
// when no prior Revive shield amount/clock values exist: there is no candidate
// whose regrant state must be resolved. Living recipients remain excluded.
{
  const payload = battlePayload();
  payload.me.skills = [{
    id: 'live-revive-empty',
    name: 'Revive',
    type: 'revive',
    target: 'ally_dead',
    cost: 10,
    resource_cost: 0,
    requires_full_resource: 0
  }];
  const state = gameClientState.normalizeGameClientBattleState(payload, {
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  const bridge = gameClientState.buildGameClientNativeEngineInput({
    payload,
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  const rootConstruction = {
    matchId: state.match.matchId,
    lastLogId: state.stream.lastLogId,
    turnNo: state.match.turnNo,
    actorBattleKey: state.turn.key,
    viewerUserId: state.me.userId,
    viewerSide: state.turn.side
  };
  const descriptorBinding = currentViewerSkillDescriptorMetadata.createCurrentViewerSkillDescriptorBinding({
    ...rootConstruction,
    pageUserId: 'u-1',
    pageUserIdType: typeof 'u-1',
    skills: state.me.skills
  });
  const providerContext = {
    ...bridge.context,
    gameClientState: payload,
    gameClientBattleSide: 'ally',
    gameClientActorBattleKey: bridge.actorBattleKey,
    gameClientActorId: bridge.actorId,
    gameClientActorUserId: 'u-1',
    gameClientPageUserId: 'u-1',
    gameClientNativeIdToBattleKey: bridge.nativeIdToBattleKey,
    gameClientIsSoloBattle: true,
    rootConstruction,
    currentViewerSkillDescriptorBinding: descriptorBinding
  };
  const targetProvider = currentViewerTargetProvider.createCurrentViewerR244TargetProviderR423({
    normalizeGameClientBattleState: gameClientState.normalizeGameClientBattleState,
    readNormalizedSourceFieldState: gameClientState.readNormalizedR244SourceFieldState,
    resolveCurrentViewerSkillDescriptorBinding:
      currentViewerSkillDescriptorMetadata.resolveCurrentViewerSkillDescriptorBinding
  });
  const targetSet = targetProvider({
    roster: bridge.roster,
    actor: bridge.roster.find(unit => unit.id === bridge.actorId),
    skill: { name: 'Revive', kind: 'revive' },
    context: {
      ...providerContext,
      runtimeProviderCallbackBinding: { callbackKind: 'targetProvider' }
    }
  });

  assert.equal(targetSet.complete, true,
    'the complete same-response roster proves that no defeated same-side recipient exists');
  assert.deepEqual(targetSet.targets, [],
    'an empty ally_dead partition must not manufacture a Revive candidate');
  assert.deepEqual(targetSet.coverage.eligibleUnitIds, [],
    'no defeated recipient is classified as eligible');
  assert.deepEqual(targetSet.coverage.evaluatedUnitIds.slice().sort(),
    bridge.roster.map(unit => unit.id).sort(),
    'the empty partition still evaluates the full Engine roster');
  assert.equal(targetSet.coverage.excludedUnits.length, bridge.roster.length,
    'every roster member remains explicitly excluded from the empty Revive set');
  assert.equal(targetSet.coverage.excludedUnits.find(row =>
    row.unitId === bridge.actorId)?.reason, 'not_defeated');
  assert.equal(targetSet.coverage.excludedUnits.some(row => row.reason === 'wrong_side'), true);
  assert.equal(Object.hasOwn(targetSet, 'status'), false,
    'missing prior shield values are not reported when no defeated recipient exists');
  assert.equal(targetSet.reviveRecipientStateProjection.completeness, 'incomplete',
    'the separate diagnostic projection remains incomplete for any absent shield fields and does not become an R489 receipt');
}

// Once a defeated same-side recipient exists, both prior Revive shield values
// are required. Missing amount and owner-turn clock remain distinct blockers.
{
  const payload = battlePayload();
  payload.teams.ally.players_by_num['2'] = {
    key: 'ally:2', alive: false, hp: 0, hp_max: 100, shield: 0
  };
  payload.teams.enemy.players_by_num['1'].hp_max = 100;
  payload.me.skills = [{
    id: 'live-revive-dead',
    name: 'Revive',
    type: 'revive',
    target: 'ally_dead',
    cost: 10,
    resource_cost: 0,
    requires_full_resource: 0
  }];
  const state = gameClientState.normalizeGameClientBattleState(payload, {
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  const bridge = gameClientState.buildGameClientNativeEngineInput({
    payload,
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  const rootConstruction = {
    matchId: state.match.matchId,
    lastLogId: state.stream.lastLogId,
    turnNo: state.match.turnNo,
    actorBattleKey: state.turn.key,
    viewerUserId: state.me.userId,
    viewerSide: state.turn.side
  };
  const descriptorBinding = currentViewerSkillDescriptorMetadata.createCurrentViewerSkillDescriptorBinding({
    ...rootConstruction,
    pageUserId: 'u-1',
    pageUserIdType: typeof 'u-1',
    skills: state.me.skills
  });
  const targetProvider = currentViewerTargetProvider.createCurrentViewerR244TargetProviderR423({
    normalizeGameClientBattleState: gameClientState.normalizeGameClientBattleState,
    readNormalizedSourceFieldState: gameClientState.readNormalizedR244SourceFieldState,
    resolveCurrentViewerSkillDescriptorBinding:
      currentViewerSkillDescriptorMetadata.resolveCurrentViewerSkillDescriptorBinding
  });
  const targetSet = targetProvider({
    roster: bridge.roster,
    actor: bridge.roster.find(unit => unit.id === bridge.actorId),
    skill: { name: 'Revive', kind: 'revive' },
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
  assert.equal(targetSet.status, 'unresolved');
  assert.deepEqual(targetSet.unresolvedInputs, [
    'sameSideRoster.reviveShieldAmount', 'sameSideRoster.reviveShieldTurns'
  ], 'a defeated target preserves both missing prior-state blockers');
}


function addCombatProfile(row, values = {}) {
  const profile = {
    attack_core_effective: 130,
    equipment_attack: 50,
    pet_attack_contribution: 10,
    defense_core_effective: 80,
    equipment_defense: 20,
    pet_defense_contribution: 8,
    pet_defense_raw_total: 40,
    ...values
  };
  for (const [field, value] of Object.entries(profile)) {
    Object.defineProperty(row, field, {
      value, enumerable: true, configurable: true, writable: true
    });
  }
  return row;
}

// Direct same-response combat channels now reach the exact Native profile
// consumed by the maintained deterministic Engine. Actor attack fields are
// never copied from a teammate/opponent row; target rows contribute defense
// channels only. Exchange-only R246 formula snapshots remain a separate input.
{
  const payload = battlePayload();
  const actorRow = addCombatProfile(payload.teams.ally.players_by_num['1']);
  const targetRow = addCombatProfile(payload.teams.enemy.players_by_num['1'], {
    attack_core_effective: 999,
    equipment_attack: 777,
    pet_attack_contribution: 555,
    defense_core_effective: 60,
    equipment_defense: 15,
    pet_defense_contribution: 6,
    pet_defense_raw_total: 30
  });
  const bridge = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const actor = bridge.roster.find(unit => unit.id === bridge.actorId);
  const target = bridge.roster.find(unit => unit.side === 'enemy');

  assert.equal(actor.attackCore, 130);
  assert.equal(actor.attackEquipment, 50);
  assert.equal(actor.petAttackContribution, 10);
  assert.equal(actor.defenseCore, 80);
  assert.equal(actor.defenseEquipment, 20);
  assert.equal(actor.petDefenseContribution, 8);
  assert.equal(actor.petDefenseRaw, 40);
  assert.deepEqual(actor.currentCombatProfile, {
    schema: 'veyra.current_viewer_combat_profile.r244.v1',
    source: 'pvp_battle_state.php',
    temporalScope: 'current_same_response_roster_snapshot',
    profileStage: 'current_effective_combat_channels',
    matchId: 7001,
    turnNo: 4,
    lastLogId: 12,
    actorUnitKey: 'ally:1',
    actorSide: 'ally',
    status: 'complete',
    combatStatChannelsComplete: true,
    fields: [
      { engineField: 'attackCore', sourceField: 'attack_core_effective',
        sourcePath: 'teams.ally.players_by_num.1.attack_core_effective', state: 'number_positive' },
      { engineField: 'attackEquipment', sourceField: 'equipment_attack',
        sourcePath: 'teams.ally.players_by_num.1.equipment_attack', state: 'number_positive' },
      { engineField: 'petAttackContribution', sourceField: 'pet_attack_contribution',
        sourcePath: 'teams.ally.players_by_num.1.pet_attack_contribution', state: 'number_positive' },
      { engineField: 'defenseCore', sourceField: 'defense_core_effective',
        sourcePath: 'teams.ally.players_by_num.1.defense_core_effective', state: 'number_positive' },
      { engineField: 'defenseEquipment', sourceField: 'equipment_defense',
        sourcePath: 'teams.ally.players_by_num.1.equipment_defense', state: 'number_positive' },
      { engineField: 'petDefenseContribution', sourceField: 'pet_defense_contribution',
        sourcePath: 'teams.ally.players_by_num.1.pet_defense_contribution', state: 'number_positive' },
      { engineField: 'petDefenseRaw', sourceField: 'pet_defense_raw_total',
        sourcePath: 'teams.ally.players_by_num.1.pet_defense_raw_total', state: 'number_positive' }
    ]
  });
  assert.equal(actor.sourceFieldStates.attack_core_effective, 'number_positive');
  assert.equal(actor.sourceFieldStates.pet_defense_raw_total, 'number_positive');

  assert.equal(target.defenseCore, 60);
  assert.equal(target.defenseEquipment, 15);
  assert.equal(target.petDefenseContribution, 6);
  assert.equal(target.petDefenseRaw, 30);
  assert.equal(Object.hasOwn(target, 'attackCore'), false,
    'opponent-private attack channels must not be copied into the current-viewer Native roster');

  const attackerProfile = combatMath.makeUnitProfile(actor);
  const defenderProfile = combatMath.makeUnitProfile(target);
  const exchange = combatMath.exchangeBase({
    attacker: attackerProfile,
    defender: defenderProfile,
    attackerWins: true,
    defenseWins: false
  });
  assert.equal(exchange.targetBase, 190,
    'the exact actor profile values feed the maintained Engine attack formula');
  assert.equal(exchange.retalBase, 31.5,
    'same-response target defense channels feed the maintained Engine retaliation formula');

  // Exercise the production deterministic resolver, not only its arithmetic
  // helper. Effects.makeCombatant supplies the simulator-owned shield/status
  // ledger; all seven current combat channels below come directly from the
  // R244 bridge, with no cross-actor attack-stat projection.
  function engineCombatant(unit) {
    return effects.makeCombatant({
      id: unit.id,
      side: unit.side,
      class: unit.class,
      hp: unit.hp ?? 100,
      maxHP: unit.maxHP ?? 100,
      shield: unit.shield ?? 0,
      resource: 0,
      resourceMax: 100,
      attackCore: unit.attackCore ?? 0,
      attackEquipment: unit.attackEquipment ?? 0,
      petAttackContribution: unit.petAttackContribution ?? 0,
      defenseCore: unit.defenseCore ?? 0,
      defenseEquipment: unit.defenseEquipment ?? 0,
      petDefenseContribution: unit.petDefenseContribution ?? 0,
      petDefenseRaw: unit.petDefenseRaw ?? 0,
      critChance: 0,
      critMultiplier: 1,
      retaliationCritChance: 0,
      retaliationCritMultiplier: 1,
      evadeChance: 0,
      chaosMarks: 0
    });
  }
  const engineActor = engineCombatant(actor);
  const engineTarget = engineCombatant(target);
  const engineResult = combatEngine.resolveAttack({
    attacker: engineActor,
    defender: engineTarget,
    skill: { name: 'Slash' },
    eventKey: 'r244-current-actor-profile-engine-consumption',
    rng: new RandomStream(9042),
    procConfig: [],
    combatants: [engineActor, engineTarget],
    resourceTransition: null
  });
  assert.equal(engineResult.clash.attackerScore, 155);
  assert.equal(engineResult.clash.defenderScore, 67.5);
  assert.equal(engineResult.base.targetBase, 190,
    'the maintained resolveAttack path consumes the bridged attack channels');
  assert.equal(engineResult.base.retalBase, 31.5,
    'the maintained resolveAttack path consumes the bridged target defense channels');
  assert.equal(engineResult.armor.defenderChannels.raw.pet, target.petDefenseRaw,
    'the target row petDefenseRaw reaches the Engine armor-channel projection independently of contribution');
  assert.equal(engineResult.armor.defenderChannels.used.pet, target.petDefenseRaw,
    'the unpenetrated target pet-defense raw value remains visible in the Engine used-channel receipt');

  const changedPayload = battlePayload();
  addCombatProfile(changedPayload.teams.ally.players_by_num['1'], {
    attack_core_effective: 141
  });
  addCombatProfile(changedPayload.teams.enemy.players_by_num['1'], {
    defense_core_effective: 60,
    equipment_defense: 15,
    pet_defense_contribution: 6,
    pet_defense_raw_total: 35
  });
  const changedBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: changedPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const changedActor = changedBridge.roster.find(unit => unit.id === changedBridge.actorId);
  assert.equal(changedActor.attackCore, 141,
    'the same account/turn with a new response uses the new actor profile rather than a cached prior value');
  assert.notEqual(changedActor.currentCombatProfile.lastLogId, null);
  assert.notEqual(changedActor.attackCore, actor.attackCore);
  const changedEngineActor = engineCombatant(changedActor);
  const changedEngineTarget = engineCombatant(changedBridge.roster.find(unit => unit.side === 'enemy'));
  const changedEngineResult = combatEngine.resolveAttack({
    attacker: changedEngineActor,
    defender: changedEngineTarget,
    skill: { name: 'Slash' },
    eventKey: 'r244-current-actor-profile-engine-consumption-updated',
    rng: new RandomStream(9042),
    procConfig: [],
    combatants: [changedEngineActor, changedEngineTarget],
    resourceTransition: null
  });
  assert.equal(changedEngineResult.base.targetBase, 201,
    'a new same-response actor attack channel changes the maintained Engine damage base');
  assert.equal(changedEngineResult.base.retalBase, 31.5,
    'the unchanged same-response target defense channels preserve retaliation base');
  assert.equal(changedEngineResult.armor.defenderChannels.raw.pet, 35,
    'a changed same-response pet-defense raw value updates the Engine armor-channel projection');
}

// Missing profile channels are not synthesized as zero. A complete seven-field
// profile permits the Native combat path; a partial profile remains explicitly
// incomplete while retaining every observed wire-state distinction.
{
  const missingPayload = battlePayload();
  // The strategic material evaluator requires an explicit shield input. Supply
  // observed synthetic zeros in this fixture so this assertion isolates only
  // the deliberately absent R244 combat-stat channels.
  missingPayload.teams.ally.players_by_num['1'].shield = 0;
  missingPayload.teams.enemy.players_by_num['1'].shield = 0;
  const missingBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: missingPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const missingActor = missingBridge.roster.find(unit => unit.id === missingBridge.actorId);
  assert.equal(missingActor.currentCombatProfile.status, 'incomplete');
  assert.equal(missingActor.currentCombatProfile.combatStatChannelsComplete, false);
  assert.equal(missingActor.currentCombatProfile.fields[0].state, 'absent');
  assert.equal(Object.hasOwn(missingActor, 'attackCore'), false);
  const missingTarget = missingBridge.roster.find(unit => unit.side === 'enemy');
  const incompleteDecision = strategicPolicy.chooseStrategicMove({
    state: { combatants: missingBridge.roster },
    actorId: missingBridge.actorId,
    legalActions: [{
      actorId: missingBridge.actorId,
      targetId: missingTarget.id,
      skill: { name: 'Slash', kind: 'atk' },
      kind: 'atk'
    }],
    luckSamples: 0
  });
  assert.equal(incompleteDecision.selectionStatus, 'abstain_unresolved_action_outcomes');
  assert.equal(incompleteDecision.chosenAction, null);
  assert.equal(incompleteDecision.rankedActions.length, 1);
  assert.equal(incompleteDecision.rankedActions[0].rankingEligible, false);
  assert.equal(incompleteDecision.rankedActions[0].deterministic.status, 'outcome_unresolved');
  assert.equal(incompleteDecision.rankedActions[0].deterministic.reasonCode,
    'current_viewer_combat_stat_channels_unknown');
  assert.ok(incompleteDecision.rankedActions[0].deterministic.unresolvedInputs.includes('attacker.attackCore'));
  assert.ok(incompleteDecision.rankedActions[0].deterministic.unresolvedInputs.includes('defender.defenseCore'));

  const partialTargetPayload = battlePayload();
  partialTargetPayload.teams.ally.players_by_num['1'].shield = 0;
  partialTargetPayload.teams.enemy.players_by_num['1'].shield = 0;
  addCombatProfile(partialTargetPayload.teams.ally.players_by_num['1']);
  const partialTargetRow = addCombatProfile(partialTargetPayload.teams.enemy.players_by_num['1']);
  delete partialTargetRow.pet_defense_raw_total;
  const partialTargetBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: partialTargetPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const partialTarget = partialTargetBridge.roster.find(unit => unit.side === 'enemy');
  const partialTargetDecision = strategicPolicy.chooseStrategicMove({
    state: { combatants: partialTargetBridge.roster },
    actorId: partialTargetBridge.actorId,
    legalActions: [{
      actorId: partialTargetBridge.actorId,
      targetId: partialTarget.id,
      skill: { name: 'Slash', kind: 'atk' },
      kind: 'atk'
    }],
    luckSamples: 0
  });
  assert.equal(partialTargetDecision.chosenAction, null);
  assert.equal(partialTargetDecision.rankedActions[0].rankingEligible, false);
  assert.ok(partialTargetDecision.rankedActions[0].deterministic.unresolvedInputs.includes(
    'defender.petDefenseRaw'));
  assert.equal(partialTarget.sourceFieldStates.pet_defense_raw_total, 'absent');

  // The current actor's raw pet-defense total is not an input to its outgoing
  // Slash exchange. Keep that source field absent (and the full profile
  // explicitly incomplete), but allow the exact attack forecast to proceed.
  const outgoingActorMissingPetDefensePayload = battlePayload();
  // This positive forecast also needs the independent Engine mechanic-state
  // tuple to be known. Keep it explicit on both same-response rows so this
  // regression isolates only the unused actor-side raw-defense input.
  const knownMechanicState = {
    poisonTurns: 0,
    poisoned: false,
    chaosMarks: 0,
    stunTurns: 0,
    burnTurns: 0,
    burnDamagePenaltyActive: false,
    burnActionPending: true
  };
  Object.assign(outgoingActorMissingPetDefensePayload.teams.ally.players_by_num['1'],
    knownMechanicState);
  Object.assign(outgoingActorMissingPetDefensePayload.teams.enemy.players_by_num['1'],
    knownMechanicState);
  outgoingActorMissingPetDefensePayload.teams.ally.players_by_num['1'].shield = 0;
  outgoingActorMissingPetDefensePayload.teams.enemy.players_by_num['1'].shield = 0;
  const outgoingActorMissingPetDefenseRow = addCombatProfile(outgoingActorMissingPetDefensePayload.teams.ally.players_by_num['1']);
  delete outgoingActorMissingPetDefenseRow.pet_defense_raw_total;
  addCombatProfile(outgoingActorMissingPetDefensePayload.teams.enemy.players_by_num['1']);
  normalize(outgoingActorMissingPetDefensePayload);
  const outgoingActorMissingPetDefenseBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: outgoingActorMissingPetDefensePayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const outgoingActorMissingPetDefense = outgoingActorMissingPetDefenseBridge.roster.find(unit => unit.id === outgoingActorMissingPetDefenseBridge.actorId);
  const completeOutgoingAttackTarget = outgoingActorMissingPetDefenseBridge.roster.find(unit => unit.side === 'enemy');
  assert.equal(outgoingActorMissingPetDefense.currentCombatProfile.status, 'incomplete',
    'unused actor defense knownness must not be promoted to a complete profile');
  assert.equal(outgoingActorMissingPetDefense.sourceFieldStates.pet_defense_raw_total, 'absent');
  assert.equal(Object.hasOwn(outgoingActorMissingPetDefense, 'petDefenseRaw'), false,
    'the absent actor pet-defense value remains missing rather than becoming zero');
  const outgoingActorMissingPetDefenseDecision = strategicPolicy.chooseStrategicMove({
    state: { combatants: outgoingActorMissingPetDefenseBridge.roster },
    actorId: outgoingActorMissingPetDefenseBridge.actorId,
    legalActions: [{
      actorId: outgoingActorMissingPetDefenseBridge.actorId,
      targetId: completeOutgoingAttackTarget.id,
      skill: { name: 'Slash', kind: 'atk' },
      kind: 'atk'
    }],
    luckSamples: 0
  });
  assert.equal(outgoingActorMissingPetDefenseDecision.rankedActions.length, 1);
  assert.equal(outgoingActorMissingPetDefenseDecision.rankedActions[0].rankingEligible, true,
    'an exact outgoing attack is rankable when only the acting row raw pet-defense total is absent');
  assert.notEqual(outgoingActorMissingPetDefenseDecision.rankedActions[0].deterministic.status, 'outcome_unresolved');

  // A present sidecar with inherited-only knownness must not be mistaken for
  // a legacy roster with no R244 profile. Keep every Engine channel numeric,
  // but move one actor attack tag and one target defense tag onto custom
  // prototypes. The selector must retain the candidate and withhold ranking.
  const inheritedPayload = battlePayload();
  inheritedPayload.teams.ally.players_by_num['1'].shield = 0;
  inheritedPayload.teams.enemy.players_by_num['1'].shield = 0;
  addCombatProfile(inheritedPayload.teams.ally.players_by_num['1']);
  addCombatProfile(inheritedPayload.teams.enemy.players_by_num['1']);
  const inheritedBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: inheritedPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const inheritedActor = inheritedBridge.roster.find(unit => unit.id === inheritedBridge.actorId);
  const inheritedTarget = inheritedBridge.roster.find(unit => unit.side === 'enemy');
  assert.equal(typeof inheritedActor.attackCore, 'number');
  assert.equal(typeof inheritedTarget.defenseCore, 'number');

  const actorStates = { ...inheritedActor.sourceFieldStates };
  delete actorStates.attack_core_effective;
  const actorStatePrototype = Object.create(null);
  Object.defineProperty(actorStatePrototype, 'attack_core_effective', {
    configurable: true, enumerable: true, writable: false, value: 'number_positive'
  });
  inheritedActor.sourceFieldStates = Object.assign(
    Object.create(actorStatePrototype), actorStates
  );

  const targetStates = { ...inheritedTarget.sourceFieldStates };
  delete targetStates.defense_core_effective;
  const targetStatePrototype = Object.create(null);
  Object.defineProperty(targetStatePrototype, 'defense_core_effective', {
    configurable: true, enumerable: true, writable: false, value: 'number_positive'
  });
  inheritedTarget.sourceFieldStates = Object.assign(
    Object.create(targetStatePrototype), targetStates
  );

  const inheritedDecision = strategicPolicy.chooseStrategicMove({
    state: { combatants: inheritedBridge.roster },
    actorId: inheritedBridge.actorId,
    legalActions: [{
      actorId: inheritedBridge.actorId,
      targetId: inheritedTarget.id,
      skill: { name: 'Slash', kind: 'atk' },
      kind: 'atk'
    }],
    luckSamples: 0
  });
  assert.equal(inheritedDecision.selectionStatus, 'abstain_unresolved_action_outcomes');
  assert.equal(inheritedDecision.chosenAction, null);
  assert.equal(inheritedDecision.rankedActions.length, 1,
    'the inherited-only source ledger does not erase the legal candidate row');
  assert.equal(inheritedDecision.rankedActions[0].rankingEligible, false,
    'the candidate remains unranked when source-field knownness is inherited');
  assert.equal(inheritedDecision.rankedActions[0].deterministic.status, 'outcome_unresolved');
  assert.equal(inheritedDecision.rankedActions[0].deterministic.reasonCode,
    'current_viewer_combat_stat_channels_unknown');
  assert.ok(inheritedDecision.rankedActions[0].deterministic.unresolvedInputs.includes(
    'attacker.sourceFieldStates'),
  'a custom-prototype actor source ledger is rejected as a whole before inherited tags can become known');
  assert.ok(inheritedDecision.rankedActions[0].deterministic.unresolvedInputs.includes(
    'defender.sourceFieldStates'),
  'a custom-prototype defender source ledger is rejected as a whole before inherited tags can become known');

  const partialPayload = battlePayload();
  addCombatProfile(partialPayload.teams.ally.players_by_num['1'], {
    attack_core_effective: 0,
    equipment_attack: null,
    pet_attack_contribution: '10'
  });
  const partialBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: partialPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const partialActor = partialBridge.roster.find(unit => unit.id === partialBridge.actorId);
  assert.equal(partialActor.currentCombatProfile.status, 'incomplete');
  assert.equal(partialActor.currentCombatProfile.combatStatChannelsComplete, false);
  assert.equal(partialActor.sourceFieldStates.attack_core_effective, 'number_zero');
  assert.equal(partialActor.sourceFieldStates.equipment_attack, 'null');
  assert.equal(partialActor.sourceFieldStates.pet_attack_contribution, 'nonempty_string');
  assert.equal(partialActor.attackCore, 0, 'an explicit zero remains a known numeric zero');
  assert.equal(partialActor.attackEquipment, null, 'explicit null is not coerced into zero');
  assert.equal(partialActor.petAttackContribution, '10', 'numeric strings are not coerced into stat values');
}

// A present source-knownness ledger with inherited tags is invalid, not a
// legacy simulator roster with no R244 sidecar. Keep the own numeric channels
// intact so this exercises the exact provenance fallback rather than missing
// or malformed Engine numbers.
{
  const payload = battlePayload();
  payload.teams.ally.players_by_num['1'].shield = 0;
  payload.teams.enemy.players_by_num['1'].shield = 0;
  addCombatProfile(payload.teams.ally.players_by_num['1']);
  addCombatProfile(payload.teams.enemy.players_by_num['1']);
  const bridge = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const actor = bridge.roster.find(unit => unit.id === bridge.actorId);
  const target = bridge.roster.find(unit => unit.side === 'enemy');
  const ownStates = actor.sourceFieldStates;
  let inheritedGetterCalls = 0;
  const inheritedSourceTags = {
    attack_core_effective: ownStates.attack_core_effective,
    equipment_attack: ownStates.equipment_attack,
    pet_attack_contribution: ownStates.pet_attack_contribution,
    defense_core_effective: ownStates.defense_core_effective,
    equipment_defense: ownStates.equipment_defense,
    pet_defense_contribution: ownStates.pet_defense_contribution,
    pet_defense_raw_total: ownStates.pet_defense_raw_total
  };
  Object.defineProperty(inheritedSourceTags, 'poisoned_probe', {
    configurable: true,
    enumerable: true,
    get() {
      inheritedGetterCalls += 1;
      throw new Error('inherited source-state prototype getter must never execute');
    }
  });
  const inheritedStates = Object.create(inheritedSourceTags);
  for (const key of Object.keys(ownStates)) {
    if (Object.prototype.hasOwnProperty.call(inheritedSourceTags, key)) continue;
    Object.defineProperty(inheritedStates, key, {
      value: ownStates[key], enumerable: true, configurable: true, writable: true
    });
  }
  assert.equal(inheritedStates.attack_core_effective, 'number_positive');
  assert.equal(Object.prototype.hasOwnProperty.call(inheritedStates, 'attack_core_effective'), false,
    'all seven R244 combat provenance tags exist only on the sidecar prototype');
  Object.defineProperty(actor, 'sourceFieldStates', {
    value: inheritedStates, enumerable: true, configurable: true, writable: true
  });

  const decision = strategicPolicy.chooseStrategicMove({
    state: { combatants: bridge.roster },
    actorId: bridge.actorId,
    legalActions: [{
      actorId: bridge.actorId,
      targetId: target.id,
      skill: { name: 'Slash', kind: 'atk' },
      kind: 'atk'
    }],
    luckSamples: 0
  });
  assert.equal(decision.chosenAction, null,
    'an inherited R244 provenance tag must not let own numeric channels bypass the source-knownness gate');
  assert.equal(decision.selectionStatus, 'abstain_unresolved_action_outcomes');
  assert.equal(decision.rankedActions.length, 1,
    'the legal candidate remains visible even though its outcome cannot be ranked');
  assert.equal(decision.rankedActions[0].rankingEligible, false);
  assert.equal(decision.rankedActions[0].deterministic.reasonCode,
    'current_viewer_combat_stat_channels_unknown');
  assert.ok(decision.rankedActions[0].deterministic.unresolvedInputs.includes(
    'attacker.sourceFieldStates'));
  assert.equal(inheritedGetterCalls, 0,
    'prototype validation and fail-closed snapshotting must never invoke inherited getters');
}

// Ordinary source-state objects inherit directly from Object.prototype.
// If the page adds an R244 field tag there, the snapshot must reject both
// data and accessor descriptors rather than copy the record and erase the
// contradictory inherited evidence.
{
  const payload = battlePayload();
  payload.teams.ally.players_by_num['1'].shield = 0;
  payload.teams.enemy.players_by_num['1'].shield = 0;
  addCombatProfile(payload.teams.ally.players_by_num['1']);
  addCombatProfile(payload.teams.enemy.players_by_num['1']);
  const bridge = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const actor = bridge.roster.find(unit => unit.id === bridge.actorId);
  const target = bridge.roster.find(unit => unit.side === 'enemy');
  // The normalizer emits its trusted sidecar in a null-prototype container.
  // Convert both records to ordinary objects to exercise the reachable
  // Object.prototype inheritance path requested by review.
  const actorSourceStates = { ...actor.sourceFieldStates };
  delete actorSourceStates.attack_core_effective;
  Object.defineProperty(actor, 'sourceFieldStates', {
    value: actorSourceStates, enumerable: true, configurable: true, writable: true
  });
  Object.defineProperty(target, 'sourceFieldStates', {
    value: { ...target.sourceFieldStates },
    enumerable: true, configurable: true, writable: true
  });
  const request = {
    state: { combatants: bridge.roster },
    actorId: bridge.actorId,
    legalActions: [{
      actorId: bridge.actorId,
      targetId: target.id,
      skill: { name: 'Slash', kind: 'atk' },
      kind: 'atk'
    }],
    luckSamples: 0
  };

  const previousDescriptor = Object.getOwnPropertyDescriptor(
    Object.prototype, 'attack_core_effective'
  );
  let inheritedGetterCalls = 0;
  let dataDecision;
  let accessorDecision;
  try {
    Object.defineProperty(Object.prototype, 'attack_core_effective', {
      configurable: true, enumerable: true, writable: false, value: 'number_positive'
    });
    dataDecision = strategicPolicy.chooseStrategicMove(request);

    Object.defineProperty(Object.prototype, 'attack_core_effective', {
      configurable: true, enumerable: true,
      get() {
        inheritedGetterCalls += 1;
        throw new Error('inherited source-state getter must never execute');
      }
    });
    accessorDecision = strategicPolicy.chooseStrategicMove(request);
  } finally {
    if (previousDescriptor) {
      Object.defineProperty(Object.prototype, 'attack_core_effective', previousDescriptor);
    } else {
      delete Object.prototype.attack_core_effective;
    }
  }

  for (const decision of [dataDecision, accessorDecision]) {
    assert.equal(decision.chosenAction, null,
      'an Object.prototype combat tag must make source provenance unresolved');
    assert.equal(decision.selectionStatus, 'abstain_unresolved_action_outcomes');
    assert.equal(decision.rankedActions.length, 1,
      'the legal Slash candidate remains visible as an unrankable row');
    assert.equal(decision.rankedActions[0].rankingEligible, false);
    assert.ok(decision.rankedActions[0].deterministic.unresolvedInputs.includes(
      'attacker.sourceFieldStates'
    ));
  }
  assert.equal(inheritedGetterCalls, 0,
    'Object.prototype accessor descriptors are rejected without property reads');
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(Object.prototype, 'attack_core_effective'),
    previousDescriptor,
    'the test restores the exact prior own-property descriptor'
  );
}

// A one-sided R244 receipt is mixed provenance, not the offline legacy
// path. Exercise both directions: attacker missing / defender inherited, and
// attacker inherited / defender missing. Own numeric Engine values must never
// bypass validation just because the opposite role lacks a receipt.
{
  for (const missingRole of ['attacker', 'defender']) {
    const payload = battlePayload();
    payload.teams.ally.players_by_num['1'].shield = 0;
    payload.teams.enemy.players_by_num['1'].shield = 0;
    addCombatProfile(payload.teams.ally.players_by_num['1']);
    addCombatProfile(payload.teams.enemy.players_by_num['1']);
    const bridge = gameClientState.buildGameClientNativeEngineInput({
      payload, pageUserId: 'u-1', myBattleSide: 'ally'
    });
    const actor = bridge.roster.find(unit => unit.id === bridge.actorId);
    const target = bridge.roster.find(unit => unit.side === 'enemy');
    const missingUnit = missingRole === 'attacker' ? actor : target;
    const presentUnit = missingRole === 'attacker' ? target : actor;
    delete missingUnit.sourceFieldStates;

    const ownStates = presentUnit.sourceFieldStates;
    const inheritedSourceTags = {
      attack_core_effective: ownStates.attack_core_effective,
      equipment_attack: ownStates.equipment_attack,
      pet_attack_contribution: ownStates.pet_attack_contribution,
      defense_core_effective: ownStates.defense_core_effective,
      equipment_defense: ownStates.equipment_defense,
      pet_defense_contribution: ownStates.pet_defense_contribution,
      pet_defense_raw_total: ownStates.pet_defense_raw_total
    };
    const inheritedStates = Object.create(inheritedSourceTags);
    for (const key of Object.keys(ownStates)) {
      if (Object.prototype.hasOwnProperty.call(inheritedSourceTags, key)) continue;
      Object.defineProperty(inheritedStates, key, {
        value: ownStates[key], enumerable: true, configurable: true, writable: true
      });
    }
    Object.defineProperty(presentUnit, 'sourceFieldStates', {
      value: inheritedStates, enumerable: true, configurable: true, writable: true
    });

    const decision = strategicPolicy.chooseStrategicMove({
      state: { combatants: bridge.roster },
      actorId: bridge.actorId,
      legalActions: [{
        actorId: bridge.actorId,
        targetId: target.id,
        skill: { name: 'Slash', kind: 'atk' },
        kind: 'atk'
      }],
      luckSamples: 0
    });
    assert.equal(decision.chosenAction, null,
      missingRole + '-missing mixed provenance must not produce an Engine forecast');
    assert.equal(decision.selectionStatus, 'abstain_unresolved_action_outcomes');
    assert.equal(decision.rankedActions.length, 1,
      'mixed provenance must preserve the legal candidate row');
    assert.equal(decision.rankedActions[0].rankingEligible, false,
      'mixed provenance must keep the candidate unrankable');
    assert.equal(decision.rankedActions[0].deterministic.reasonCode,
      'current_viewer_combat_stat_channels_unknown');
    assert.ok(decision.rankedActions[0].deterministic.unresolvedInputs.includes(
      'attacker.sourceFieldStates'));
    assert.ok(decision.rankedActions[0].deterministic.unresolvedInputs.includes(
      'defender.sourceFieldStates'));
  }
}

// Optional profile fields are captured through own descriptors. Accessors are
// never invoked and inherited values are not accepted as current actor stats.
{
  const payload = battlePayload();
  const actorRow = payload.teams.ally.players_by_num['1'];
  let getterCalls = 0;
  Object.defineProperty(actorRow, 'attack_core_effective', {
    enumerable: true,
    configurable: true,
    get() { getterCalls += 1; return 999; }
  });
  Object.setPrototypeOf(actorRow, { equipment_attack: 888 });
  const bridge = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const actor = bridge.roster.find(unit => unit.id === bridge.actorId);
  const fields = new Map(actor.currentCombatProfile.fields.map(field => [field.sourceField, field]));
  assert.equal(getterCalls, 0);
  assert.equal(fields.get('attack_core_effective').state, 'accessor');
  assert.equal(fields.get('equipment_attack').state, 'inherited');
  assert.equal(Object.hasOwn(actor, 'attackCore'), false);
  assert.equal(Object.hasOwn(actor, 'attackEquipment'), false);
  assert.equal(actor.currentCombatProfile.combatStatChannelsComplete, false);
}


// A Native combat profile is inseparable from the exact response object that
// the trusted transport normalized before callbacks. Reusing its R244
// snapshot with another response that happens to share match/turn/log values
// fails closed; mutating the original payload after the snapshot cannot rewrite
// the already captured combat-stat values.
{
  const payload = battlePayload();
  addCombatProfile(payload.teams.ally.players_by_num['1']);
  const normalized = normalize(payload);
  gameClientState.freezeNormalizedR244State(normalized);
  assert.equal(
    SourceResponseIdentity.registerPreCallbackNormalizedR244State(normalized, payload),
    true,
    'the pre-callback R244 snapshot must register against the exact response object'
  );

  payload.teams.ally.players_by_num['1'].attack_core_effective = 999;
  const bridge = gameClientState.buildGameClientNativeEngineInput({
    payload,
    pageUserId: 'u-1',
    myBattleSide: 'ally',
    normalizedState: normalized
  });
  const actor = bridge.roster.find(unit => unit.id === bridge.actorId);
  assert.equal(actor.attackCore, 130,
    'post-snapshot response mutation cannot replace the captured actor combat profile');

  const nextPayload = battlePayload();
  addCombatProfile(nextPayload.teams.ally.players_by_num['1'], {
    attack_core_effective: 141
  });
  assert.throws(
    () => gameClientState.buildGameClientNativeEngineInput({
      payload: nextPayload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      normalizedState: normalized
    }),
    error => error?.code === 'GAME_CLIENT_NATIVE_ENGINE_INPUT_SOURCE_RESPONSE_IDENTITY_MISMATCH',
    'a prior actor profile cannot be replayed into another same-match/same-turn response'
  );
}

console.log('R244 roster own-data projection contract passed: slot/row/effect accessors and object coercions reject without execution; valid JSON state semantics remain intact.');
