'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

global.__require = id => require(path.join(__dirname, '..', id));

const descriptorGraphIdentities = new WeakMap();
let descriptorGraphNextIdentity = 1;

function snapshotOwnDescriptorGraph(root) {
  const visited = new WeakSet();

  function identityOf(value) {
    if (!descriptorGraphIdentities.has(value)) {
      descriptorGraphIdentities.set(value, descriptorGraphNextIdentity++);
    }
    return descriptorGraphIdentities.get(value);
  }

  function visit(value) {
    if (value === null || (typeof value !== 'object' && typeof value !== 'function')) {
      return { kind: typeof value, value };
    }
    const identity = identityOf(value);
    if (typeof value === 'function') return { kind: 'function', identity };
    if (visited.has(value)) return { kind: 'reference', identity };
    visited.add(value);

    const prototype = Object.getPrototypeOf(value);
    const keys = Reflect.ownKeys(value);
    const descriptors = keys.map(key => {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      const row = {
        key,
        enumerable: descriptor.enumerable,
        configurable: descriptor.configurable
      };
      if (Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
        row.kind = 'data';
        row.writable = descriptor.writable;
        row.value = visit(descriptor.value);
      } else {
        row.kind = 'accessor';
        row.getIdentity = descriptor.get ? identityOf(descriptor.get) : null;
        row.setIdentity = descriptor.set ? identityOf(descriptor.set) : null;
      }
      return row;
    });
    return {
      kind: Array.isArray(value) ? 'array' : 'object',
      identity,
      prototypeIdentity: prototype === null ? null : identityOf(prototype),
      descriptors
    };
  }

  return visit(root);
}

// The counterfactual runner is a Node-only module with one captured native
// dependency (crypto). Install that bridge only for module initialization and
// restore the caller's exact global descriptor immediately afterward.
const previousNativeRequireDescriptor = Object.getOwnPropertyDescriptor(global, '__nativeRequire');
if (previousNativeRequireDescriptor
    && !previousNativeRequireDescriptor.configurable
    && !previousNativeRequireDescriptor.writable
    && previousNativeRequireDescriptor.value !== require) {
  throw new TypeError('global.__nativeRequire is non-configurable and cannot load the counterfactual runner');
}
let StrategicCounterfactualRunner;
try {
  Object.defineProperty(global, '__nativeRequire', {
    value: require,
    writable: previousNativeRequireDescriptor?.writable ?? true,
    enumerable: previousNativeRequireDescriptor?.enumerable ?? false,
    configurable: previousNativeRequireDescriptor?.configurable ?? true
  });
  StrategicCounterfactualRunner = global.__require('src/strategy/strategic_counterfactual_runner.js');
} finally {
  if (previousNativeRequireDescriptor) {
    Object.defineProperty(global, '__nativeRequire', previousNativeRequireDescriptor);
  } else {
    delete global.__nativeRequire;
  }
}
const api = Object.freeze({
  effects: global.__require('src/core/effects.js')
});

const gameClientState = require('../runtime/adapters/game_client_state_adapter.js');
const { createGameClientActionTransport } = require('../runtime/adapters/game_client_action_transport.js');
const R385 = require('../src/actions/native_availability_evidence_adapter.js');
const { getSkill, classesForSkill } = require('../src/core/skill_rules.js');
const R420 = __require('src/actions/current_viewer_skill_descriptor_metadata.js');
const NativeActionCatalog = __require('src/actions/native_action_catalog.js');
const CurrentViewerNativeLegalActionProvider =
  __require('src/actions/current_viewer_native_legal_action_provider.js');
const CurrentViewerActionEnvelope = __require('src/actions/current_viewer_action_envelope_provider.js');
const NativeTransition = __require('src/core/native_transition.js');
const NativeTokenTransitionContract = __require('src/core/native_token_transition_contract.js');
const LiveMechanicsHypothesisProvider = __require('src/strategy/live_mechanics_hypothesis_provider.js');
const LiveHypothesisDecision = __require('src/strategy/live_hypothesis_decision.js');
const StrategicHypothesisPolicyConsumer = __require('src/strategy/strategic_hypothesis_policy_consumer.js');
const { RandomStream } = require('../src/core/random_triggers.js');
const { validateR509SkillCostEvidenceTranche } =
  require('../scripts/validate_r509_skill_cost_evidence_tranche_r1384.js');

// The R509 historical row map and live descriptor-cost gate are one contract:
// every live regression run must reconstruct the 174-row source map and retain
// its explicit zero-qualification boundary.
const r509TrancheReceipt = validateR509SkillCostEvidenceTranche(path.resolve(__dirname, '..'));
assert.equal(r509TrancheReceipt.modeRowCount, 174);
assert.equal(r509TrancheReceipt.qualificationEligibleRows, 0);

function battlePayload(skillName, descriptorCost, { omitCost = false } = {}) {
  const descriptor = {
    id: 'live-skill-cost-test',
    name: skillName,
    target: 'enemy',
    resource_cost: 0,
    requires_full_resource: 0
  };
  if (!omitCost) descriptor.cost = descriptorCost;
  return JSON.parse(JSON.stringify({
    ok: true,
    season_match: { id: 7001 },
    match_id: 7001,
    match: { match_id: 7001, turn_no: 4, ended: false },
    me: {
      user_id: 'u-1',
      in_match: true,
      alive: true,
      tokens: 40,
      advanced_resource: 0,
      advanced_resource_max: 100,
      skills: [descriptor]
    },
    turn: { user_id: 'u-1', side: 'ally', key: 'ally:1' },
    teams: {
      ally: { players_by_num: { '1': {
        key: 'ally:1', user_id: 'u-1', alive: true, hp: 100, hp_max: 100, shield: 0,
        role: 'Warrior', advanced_class_name: 'Warrior', tokens: 40,
        tokens_max: 40, advanced_resource: 0, advanced_resource_max: 100,
        advanced_resource_name: 'Rage'
      } } },
      enemy: { players_by_num: { '1': {
        key: 'enemy:1', alive: true, hp: 100, hp_max: 100, shield: 0,
        role: 'Warrior', advanced_class_name: 'Warrior'
      } } }
    },
    last_log_id: 12,
    new_logs: []
  }));
}

function assess(skillName, descriptorCost, options = {}) {
  const payload = battlePayload(skillName, descriptorCost, options);
  // The normal fixture models native Response.json() output. preparePayload is
  // used only by negative tests to inject malformed/out-of-contract source shapes.
  if (typeof options.preparePayload === 'function') options.preparePayload(payload);
  const bridge = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const actor = bridge.roster.find(unit => unit.id === bridge.actorId);
  assert.ok(actor, 'same-response turn actor must be in the native roster');
  const normalized = gameClientState.normalizeGameClientBattleState(payload, {
    pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const rawDescriptor = payload.me.skills[0];
  const descriptorMetadata = R420.normalizeDescriptorMetadata(rawDescriptor, 0);
  const descriptorBinding = R420.createCurrentViewerSkillDescriptorBinding({
    matchId: normalized.match.matchId,
    lastLogId: normalized.stream.lastLogId,
    turnNo: normalized.match.turnNo,
    actorBattleKey: normalized.turn.key,
    viewerUserId: normalized.me.userId,
    viewerSide: normalized.turn.side,
    pageUserId: 'u-1',
    pageUserIdType: normalized.decision.pageUserIdType,
    skills: [{
      id: rawDescriptor.id,
      name: rawDescriptor.name,
      targetType: rawDescriptor.target || 'enemy',
      // The lossless rawDescriptor below is the source under test; keep the
      // optional numeric convenience projections null for deliberately
      // malformed wire values such as Boolean token costs.
      tokenCost: null,
      resourceCost: null,
      requiresFullResource: false,
      descriptorMetadata
    }]
  });
  const currentViewerSkillDescriptor = options.useBoundDescriptorSnapshot === false ? null : {
    schema: descriptorBinding.schema,
    source: descriptorBinding.source,
    identity: descriptorBinding.identity,
    descriptor: descriptorBinding.skills[0],
    limitations: descriptorBinding.limitations
  };
  if (typeof options.configureAfterBridge === 'function') {
    options.configureAfterBridge(payload.me.skills[0], payload);
  }
  const decisionBinding = {
    decisionKey: 'token-cost-source-type-contract',
    decisionStateSha256: 'a'.repeat(64),
    invocation: 1,
    providerId: 'token-cost-test-provider',
    providerConfigSha256: 'b'.repeat(64)
  };
  const callbackBinding = {
    ...decisionBinding,
    callbackKind: 'availabilityProvider',
    callbackInvocation: 1,
    requestSha256: 'c'.repeat(64)
  };
  const context = {
    ...(bridge.context || {}),
    gameClientState: payload,
    gameClientBattleSide: 'ally',
    gameClientActorBattleKey: bridge.actorBattleKey,
    gameClientActorId: bridge.actorId,
    gameClientActorUserId: 'u-1',
    gameClientPageUserId: 'u-1',
    runtimeDecisionBinding: decisionBinding,
    runtimeProviderCallbackBinding: callbackBinding
  };
  // Prepare the exact same-response request before poisoning page
  // intrinsics. The optional probe invokes the real R385 provider while only
  // the Array iterator is hostile, matching the lazy page-realm boundary.
  if (typeof options.mode === 'string') context.mode = options.mode;
  const request = {
    roster: bridge.roster,
    actor,
    skill: getSkill(skillName),
    ...(currentViewerSkillDescriptor ? { currentViewerSkillDescriptor } : {}),
    context
  };
  if (options.poisonArrayIterator !== true) {
    return R385.assessSkillAvailabilityR385(request);
  }

  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  const originalIteratorDescriptor = nativeGetOwnPropertyDescriptor(Array.prototype, Symbol.iterator);
  let iteratorCalls = 0;
  let result;
  let failure = null;
  try {
    nativeDefineProperty(Array.prototype, Symbol.iterator, {
      ...originalIteratorDescriptor,
      value() {
        iteratorCalls += 1;
        throw new Error('R385 must not dispatch the page Array iterator during availability assessment');
      }
    });
    result = R385.assessSkillAvailabilityR385(request);
  } catch (error) {
    failure = error;
  } finally {
    nativeDefineProperty(Array.prototype, Symbol.iterator, originalIteratorDescriptor);
  }
  return { result, failure, iteratorCalls };
}

function assertUnknownCost(skillName, rawCost, options = {}, label = 'descriptor cost') {
  const result = assess(skillName, rawCost, options);
  assert.equal(result.gates.skillSpecificRestrictions.status, 'unknown',
    label + ' must remain unresolved at candidate construction');
  assert.match(result.gates.skillSpecificRestrictions.evidence,
    /JSON number|JSON-number|same-response descriptor cost must match/);
  assert.match(result.gates.skillSpecificRestrictions.reason, /token cost .* unresolved/);
  assert.equal(result.status, 'unknown',
    label + ' must make only this skill unavailable for scoring');
}

// R385 is imported lazily by the player decision kernel and its assessment
// path must remain usable after page code poisons Array iteration. Judgment
// Bash exercises the bound descriptor aliases and the roster-based R188/R190
// scope evaluation, not merely the adapter's module initializer.
{
  function prepareJudgmentBashState(payload, {
    resourceName = 'Oath',
    resource = 0,
    resourceMax = 100,
    team = false,
    omitResource = false,
    omitResourceMax = false,
    omitResourceName = false
  } = {}) {
    if (omitResourceName) delete payload.me.advanced_resource_name;
    else payload.me.advanced_resource_name = resourceName;
    if (omitResource) delete payload.me.advanced_resource;
    else payload.me.advanced_resource = resource;
    if (omitResourceMax) delete payload.me.advanced_resource_max;
    else payload.me.advanced_resource_max = resourceMax;

    const actor = payload.teams.ally.players_by_num['1'];
    if (omitResourceName) delete actor.advanced_resource_name;
    else actor.advanced_resource_name = resourceName;
    if (omitResource) delete actor.advanced_resource;
    else actor.advanced_resource = resource;
    if (omitResourceMax) delete actor.advanced_resource_max;
    else actor.advanced_resource_max = resourceMax;

    if (team) {
      for (let slot = 2; slot <= 5; slot += 1) {
        payload.teams.ally.players_by_num[String(slot)] = {
          key: 'ally:' + slot, alive: true, hp: 100, hp_max: 100, shield: 0,
          role: 'Paladin', advanced_class_name: 'Paladin',
          tokens: 40, tokens_max: 40,
          advanced_resource: resource, advanced_resource_max: resourceMax,
          advanced_resource_name: resourceName
        };
        payload.teams.enemy.players_by_num[String(slot)] = {
          key: 'enemy:' + slot, alive: true, hp: 100, hp_max: 100, shield: 0,
          role: 'Paladin', advanced_class_name: 'Paladin',
          tokens: 40, tokens_max: 40,
          advanced_resource: resource, advanced_resource_max: resourceMax,
          advanced_resource_name: resourceName
        };
      }
    }
  }

  const probe = assess('Judgment Bash', 5, {
    poisonArrayIterator: true,
    mode: 'solo',
    preparePayload(payload) {
      prepareJudgmentBashState(payload, { resourceName: 'Oath', resource: 0, resourceMax: 100 });
    }
  });
  assert.equal(probe.failure, null,
    'the maintained R385 provider must complete a same-response assessment after iterator poisoning');
  assert.equal(probe.iteratorCalls, 0,
    'R385 field and roster traversal must not consume the page Array iterator');
  assert.equal(probe.result.gates.modeRestrictions.status, 'satisfied',
    'the bounded solo Judgment Bash roster scope must still be evaluated');
  assert.equal(probe.result.gates.resourceReadiness.status, 'satisfied',
    'R188 explicitly supports same-response Oath at 0/100 in solo 1v1');
  assert.equal(probe.result.gates.skillSpecificRestrictions.status, 'satisfied',
    'the source-bound five-token descriptor must remain intact');

  for (const value of [25, 50, 75, 100]) {
    const team = assess('Judgment Bash', 5, {
      mode: 'team',
      preparePayload(payload) {
        prepareJudgmentBashState(payload, {
          resourceName: 'Oath', resource: value, resourceMax: 100, team: true
        });
      }
    });
    assert.equal(team.gates.modeRestrictions.status, 'satisfied',
      'R190 team readiness requires exactly five combatants on each of two sides');
    assert.equal(team.gates.resourceReadiness.status, 'satisfied',
      'R190 explicitly supports Oath ' + value + '/100 in team 5v5');
    assert.equal(team.status, 'available',
      'the supported Judgment Bash readiness must reach the seven-gate candidate consumer');
  }

  for (const testCase of [
    { mode: 'team', resource: 0, team: true, label: 'team zero-meter state' },
    { mode: 'solo', resource: 25, team: false, label: 'solo nonzero state' },
    { mode: 'team', resource: 10, team: true, label: 'unobserved team meter value' }
  ]) {
    const unsupported = assess('Judgment Bash', 5, {
      mode: testCase.mode,
      preparePayload(payload) {
        prepareJudgmentBashState(payload, {
          resourceName: 'Oath', resource: testCase.resource, resourceMax: 100, team: testCase.team
        });
      }
    });
    assert.equal(unsupported.gates.resourceReadiness.status, 'unknown',
      testCase.label + ' must stay outside the captured readiness subset');
    assert.equal(unsupported.status, 'unknown',
      testCase.label + ' must not become an actionable candidate from an unproven readiness value');
  }

  assert.throws(() => assess('Judgment Bash', 5, {
    mode: 'solo',
    preparePayload(payload) {
      prepareJudgmentBashState(payload, { resourceName: 'Oath', resource: 125, resourceMax: 100 });
    }
  }), error => error?.code === 'R385_AVAILABILITY_RESOURCE_STATE_INVALID',
  'an explicit Oath value above its declared maximum remains malformed, not merely unsupported');

  for (const testCase of [
    { resourceName: 'Rage', resource: 0, resourceMax: 100, label: 'wrong resource identity' },
    { resourceName: null, resource: 0, resourceMax: 100, label: 'null resource identity' },
    { resourceName: 'Oath', resource: 0, resourceMax: 100, omitResourceName: true, label: 'missing resource identity' },
    { resourceName: 'Oath', resource: '0', resourceMax: 100, label: 'coerced numeric-string resource' },
    { resourceName: 'Oath', resource: 0, resourceMax: 200, label: 'unsupported resource maximum' },
    { resourceName: 'Oath', resource: '125', resourceMax: 100, label: 'numeric-string over-maximum current resource' },
    { resourceName: 'Oath', resource: 125, resourceMax: '100', label: 'numeric-string resource maximum' },
    { resourceName: 'Oath', resource: 0, resourceMax: 100, omitResource: true, label: 'missing current resource' },
    { resourceName: 'Oath', resource: 0, resourceMax: 100, omitResourceMax: true, label: 'missing resource maximum' }
  ]) {
    const unknown = assess('Judgment Bash', 5, {
      mode: 'solo',
      preparePayload(payload) { prepareJudgmentBashState(payload, testCase); }
    });
    assert.equal(unknown.gates.resourceReadiness.status, 'unknown',
      testCase.label + ' must remain unknown rather than using the generic zero-cost bypass');
    assert.equal(unknown.status, 'unknown',
      testCase.label + ' must not admit Judgment Bash to the decision candidate set');
  }

  const unrelatedZeroCost = assess('Slash', 0, {
    preparePayload(payload) {
      payload.me.advanced_resource = 125;
      payload.me.advanced_resource_max = 100;
      const actor = payload.teams.ally.players_by_num['1'];
      actor.advanced_resource = 125;
      actor.advanced_resource_max = 100;
    }
  });
  assert.equal(unrelatedZeroCost.gates.resourceReadiness.status, 'not_applicable',
    'an unrelated zero-cost skill retains its historical fast path instead of inheriting Judgment Bash Oath validation');

  const numericAliasConflict = assess('Slash', 5, {
    poisonArrayIterator: true,
    preparePayload(payload) {
      payload.me.skills[0].resCost = 1;
    }
  });
  assert.equal(numericAliasConflict.failure?.code, 'R385_AVAILABILITY_ALIAS_CONFLICT',
    'numeric resource alias conflicts must retain the typed R385 rejection while the iterator is poisoned');
  assert.equal(numericAliasConflict.iteratorCalls, 0,
    'numeric alias diagnostics must not consume the page Array iterator');
  assert.equal(numericAliasConflict.failure.fields.resource_cost, 0);
  assert.equal(numericAliasConflict.failure.fields.resCost, 1);

  const booleanAliasConflict = assess('Slash', 5, {
    poisonArrayIterator: true,
    preparePayload(payload) {
      payload.me.skills[0].full = 1;
    }
  });
  assert.equal(booleanAliasConflict.failure?.code, 'R385_AVAILABILITY_ALIAS_CONFLICT',
    'boolean resource alias conflicts must retain the typed R385 rejection while the iterator is poisoned');
  assert.equal(booleanAliasConflict.iteratorCalls, 0,
    'boolean alias diagnostics must not consume the page Array iterator');
  assert.equal(booleanAliasConflict.failure.fields.requires_full_resource, false);
  assert.equal(booleanAliasConflict.failure.fields.full, true);
}


// A same-response R420 skill descriptor is richer than the static skill/rider
// books. Until free-token proc/refund rules are modeled, any such live field
// must prevent a zero-gain action ledger from being emitted. In particular,
// false/zero values remain source observations, not inferred lifecycle rules.
{
  const envelopeProvider = CurrentViewerActionEnvelope.createCurrentViewerActionEnvelopeProvider();
  function makeDecisionBinding(providerId) {
    return {
      decisionKey: 'token-lifecycle-descriptor-contract',
      decisionStateSha256: 'a'.repeat(64),
      invocation: 1,
      providerId,
      providerConfigSha256: 'b'.repeat(64)
    };
  }
  function resolveEnvelope(skillName, actorClass, lifecycleField = null, lifecycleValue = null,
    {
      providerId = 'veyra-r244-current-viewer-me-skills-v1',
      includeDescriptor = true,
      preboundDescriptor = undefined,
      tokenLifecycleHypothesisMode = false
    } = {}) {
    const rawDescriptor = { id: 'token-lifecycle-test', name: skillName };
    if (lifecycleField) rawDescriptor[lifecycleField] = lifecycleValue;
    const currentViewerSkillDescriptor = preboundDescriptor !== undefined
      ? preboundDescriptor
      : includeDescriptor ? {
        descriptor: {
          descriptorMetadata: R420.normalizeDescriptorMetadata(rawDescriptor, 0)
        }
      } : null;
    const decisionBinding = makeDecisionBinding(providerId);
    const callbackBinding = {
      ...decisionBinding,
      callbackKind: 'actionEnvelopeProvider',
      callbackInvocation: 1,
      requestSha256: 'c'.repeat(64)
    };
    const actor = {
      id: 'token-lifecycle-actor',
      side: 'ally',
      class: actorClass,
      alive: true,
      hp: 100,
      maxHP: 100,
      tokens: 40,
      tokensMax: 40,
      sourceFieldStates: { tokens: 'number_positive', tokens_max: 'number_positive' },
      resource: 0,
      resourceMax: 100,
      advancedResourceName: actorClass === 'Cleric' ? 'Grace' : 'Rage'
    };
    const target = {
      id: 'token-lifecycle-target',
      side: 'enemy',
      class: 'Warrior',
      alive: true,
      hp: 100,
      maxHP: 100,
      tokens: 40,
      tokensMax: 40,
      resource: 0,
      resourceMax: 100,
      advancedResourceName: 'Rage'
    };
    const roster = skillName === 'Slash' ? [actor, target] : [actor];
    return envelopeProvider({
      actor,
      roster,
      skill: getSkill(skillName),
      targetSpec: {
        targetId: skillName === 'Slash' ? target.id : null,
        targetIds: skillName === 'Slash' ? [target.id] : [],
        targetCount: skillName === 'Slash' ? 1 : 0,
        targetMetadata: {}
      },
      currentViewerSkillDescriptor,
      context: {
        mode: skillName === 'Sanctified Breach' ? 'team' : 'solo',
        runtimeDecisionBinding: decisionBinding,
        runtimeProviderCallbackBinding: callbackBinding,
        tokenLifecycleHypothesisMode
      }
    });
  }


  function resolveCleanBreachEnvelope() {
    const actor = {
      id: 'token-lifecycle-breach-actor',
      side: 'ally',
      class: 'Cleric',
      alive: true,
      hp: 100,
      maxHP: 100,
      tokens: 40,
      tokensMax: 40,
      sourceFieldStates: {
        tokens: 'number_positive',
        tokens_max: 'number_positive',
        partyArmorPenTurns: 'number_zero',
        partyArmorPenBuff: 'number_zero',
        partyArmorPenApplierId: 'null',
        partyArmorPenSkipNextOwnerEnd: 'boolean_false'
      },
      resource: 0,
      resourceMax: 100,
      advancedResourceName: 'Grace',
      partyArmorPenTurns: 0,
      partyArmorPenBuff: 0,
      partyArmorPenApplierId: null,
      partyArmorPenSkipNextOwnerEnd: false
    };
    const allies = [actor];
    for (let index = 1; index < 5; index += 1) {
      allies.push({
        id: 'token-lifecycle-breach-ally-' + index,
        side: 'ally',
        alive: true,
        hp: 100,
        maxHP: 100,
        partyArmorPenTurns: 0,
        partyArmorPenBuff: 0,
        partyArmorPenApplierId: null,
        partyArmorPenSkipNextOwnerEnd: false
      });
    }
    const enemies = [];
    for (let index = 0; index < 5; index += 1) {
      enemies.push({
        id: 'token-lifecycle-breach-enemy-' + index,
        side: 'enemy',
        alive: true,
        hp: 100,
        maxHP: 100
      });
    }
    const rawDescriptor = { id: 'token-lifecycle-clean-breach', name: 'Sanctified Breach' };
    const decisionBinding = makeDecisionBinding('veyra-r244-current-viewer-me-skills-v1');
    const callbackBinding = {
      ...decisionBinding,
      callbackKind: 'actionEnvelopeProvider',
      callbackInvocation: 1,
      requestSha256: 'd'.repeat(64)
    };
    return envelopeProvider({
      actor,
      roster: allies.concat(enemies),
      skill: getSkill('Sanctified Breach'),
      targetSpec: { targetId: null, targetIds: [], targetCount: 5, targetMetadata: {} },
      currentViewerSkillDescriptor: {
        descriptor: { descriptorMetadata: R420.normalizeDescriptorMetadata(rawDescriptor, 0) }
      },
      context: {
        mode: 'team',
        runtimeDecisionBinding: decisionBinding,
        runtimeProviderCallbackBinding: callbackBinding
      }
    });
  }

  const cleanRevive = resolveEnvelope('Revive', 'Cleric');
  assert.equal(cleanRevive.tokenTransition.gain, 0,
    'a live same-response descriptor with no lifecycle field preserves the canonical no-gain rule');
  assert.deepEqual(cleanRevive.tokenTransition, {
    cost: 10,
    gain: 0,
    max: 40,
    costPhase: 'before_action',
    gainPhase: 'after_action',
    gainOnlyIfActorAlive: true
  }, 'the real current-viewer envelope path must emit the shared canonical token ledger');
  assert.equal(Object.isFrozen(cleanRevive.tokenTransition), true,
    'the Revive envelope returns the shared contract immutable normalized ledger');

  const cleanBreach = resolveCleanBreachEnvelope();
  assert.deepEqual(cleanBreach.tokenTransition, {
    cost: 3,
    gain: 0,
    max: 40,
    costPhase: 'before_action',
    gainPhase: 'after_action',
    gainOnlyIfActorAlive: true
  }, 'the exact 5v5 Sanctified Breach envelope uses the shared canonical token ledger');
  assert.equal(Object.isFrozen(cleanBreach.tokenTransition), true,
    'the Sanctified Breach envelope returns the shared contract immutable normalized ledger');
  const offlineReviveWithoutDescriptor = resolveEnvelope('Revive', 'Cleric', null, null, {
    providerId: 'veyra-r504-offline-selfplay-native-inventory-provider-v1',
    includeDescriptor: false
  });
  assert.equal(offlineReviveWithoutDescriptor.tokenTransition.gain, 0,
    'offline simulator decisions retain their distinct no-descriptor path');

  // Normalize the test's live descriptor before poisoning. The probe below
  // targets the downstream action-envelope consumer after the upstream R420
  // boundary has already issued its immutable same-response snapshot.
  function preboundLifecycleDescriptor(skillName) {
    return {
      descriptor: {
        descriptorMetadata: R420.normalizeDescriptorMetadata({
          id: 'token-lifecycle-poisoned-' + skillName,
          name: skillName,
          free_token_proc: false
        }, 0)
      }
    };
  }
  const preboundLifecycleDescriptors = {
    Heal: preboundLifecycleDescriptor('Heal'),
    Slash: preboundLifecycleDescriptor('Slash'),
    Revive: preboundLifecycleDescriptor('Revive'),
    'Sanctified Breach': preboundLifecycleDescriptor('Sanctified Breach')
  };
  const poisonedActionCases = [
    ['Heal', 'Cleric', 'unintegratedSkillTokenGainRule'],
    ['Slash', 'Warrior', 'unintegratedSkillTokenGainRule'],
    ['Revive', 'Cleric', 'ReviveTokenGainRule'],
    ['Sanctified Breach', 'Cleric', 'SanctifiedBreachTokenGainRule']
  ];

  // Warm the canonical skill-book cache before poisoning, then prove class
  // membership lookup itself does not destructure Object.entries() pairs.
  const expectedReviveClasses = classesForSkill('Revive');
  assert.ok(expectedReviveClasses.includes('Cleric'));

  // The lifecycle detector and unresolved envelope path are invoked after
  // same-realm page code has poisoned Array iteration, .some and
  // Object.prototype.hasOwnProperty. They must use the operations captured
  // when their modules were initialized.
  {
    const originalIterator = Array.prototype[Symbol.iterator];
    const originalSome = Array.prototype.some;
    const originalHasOwnProperty = Object.prototype.hasOwnProperty;
    const poisonedCalls = { iterator: 0, some: 0, hasOwnProperty: 0 };
    let detected = null;
    let clean = null;
    const maintainedUnresolved = [];
    try {
      Array.prototype[Symbol.iterator] = function poisonedIterator() {
        poisonedCalls.iterator += 1;
        throw new Error('Array iterator must not run while producing an unresolved token envelope');
      };
      Array.prototype.some = function poisonedSome() {
        poisonedCalls.some += 1;
        throw new Error('Array.prototype.some must not run in token lifecycle detection');
      };
      Object.prototype.hasOwnProperty = function poisonedHasOwnProperty() {
        poisonedCalls.hasOwnProperty += 1;
        throw new Error('Object.prototype.hasOwnProperty must not run in token lifecycle detection');
      };
      const reviveClassesDuringPoison = classesForSkill('Revive');
      assert.equal(reviveClassesDuringPoison.length, expectedReviveClasses.length);
      assert.equal(reviveClassesDuringPoison[0], expectedReviveClasses[0]);
      const liveDecisionBinding = makeDecisionBinding('veyra-r244-current-viewer-me-skills-v1');
      detected = CurrentViewerActionEnvelope.hasTokenGainRule(null, {}, {
        descriptor: { descriptorMetadata: { rawDescriptor: { free_token_chance_mode: 'captured' } } }
      }, { runtimeDecisionBinding: liveDecisionBinding });
      clean = CurrentViewerActionEnvelope.hasTokenGainRule(null, {}, {
        descriptor: { descriptorMetadata: { rawDescriptor: { id: 'clean', name: 'Revive' } } }
      }, { runtimeDecisionBinding: liveDecisionBinding });
      // Exercise every maintained action-envelope family, not just the helper:
      // each must enter Shared.unresolved() before iterator-backed class/rule
      // expansion and return no fabricated token transition.
      for (let index = 0; index < poisonedActionCases.length; index += 1) {
        const actionCase = poisonedActionCases[index];
        maintainedUnresolved[index] = resolveEnvelope(actionCase[0], actionCase[1], null, null, {
          preboundDescriptor: preboundLifecycleDescriptors[actionCase[0]]
        });
      }
    } finally {
      Array.prototype[Symbol.iterator] = originalIterator;
      Array.prototype.some = originalSome;
      Object.prototype.hasOwnProperty = originalHasOwnProperty;
    }
    assert.equal(detected, true,
      'a live token lifecycle field must still be detected while page intrinsics are poisoned');
    assert.equal(clean, false,
      'a complete clean live descriptor remains distinguishable under poisoned page intrinsics');
    for (let index = 0; index < poisonedActionCases.length; index += 1) {
      const actionCase = poisonedActionCases[index];
      const envelope = maintainedUnresolved[index];
      assert.equal(envelope?.status, 'unresolved',
        actionCase[0] + ': maintained current-viewer envelope must remain unresolved under poisoned intrinsics');
      assert.equal(envelope?.reasonCode, 'action_envelope_input_unknown');
      assert.deepEqual(envelope?.unresolvedInputs, [actionCase[2]],
        actionCase[0] + ': unresolved inputs remain deduplicated and lexically ordered');
      assert.equal(Object.prototype.hasOwnProperty.call(envelope || {}, 'tokenTransition'), false,
        actionCase[0] + ': the maintained consumer must not emit a token transition while lifecycle rules are unmodeled');
    }
    assert.deepEqual(poisonedCalls, { iterator: 0, some: 0, hasOwnProperty: 0 },
      'the maintained unresolved path must not invoke any of the poisoned intrinsics');
  }

  // A rawDescriptor Proxy can replace numeric and trim helpers while its
  // lifecycle descriptor is being inspected. The actual action-envelope
  // consumer must still return the normal unresolved result without dispatching
  // either poisoned intrinsic while sorting its unresolved inputs.
  {
    const originalSafeInteger = Object.getOwnPropertyDescriptor(Number, 'isSafeInteger');
    const originalTrim = Object.getOwnPropertyDescriptor(String.prototype, 'trim');
    const nativeDefineProperty = Object.defineProperty;
    const poisonedCalls = { safeInteger: 0, trim: 0 };
    let trapCalls = 0;
    let unresolved = null;
    let failure = null;
    const rawDescriptor = new Proxy({ id: 'proxy-live-skill', name: 'Revive' }, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'free_token_proc') {
          trapCalls += 1;
          nativeDefineProperty(Number, 'isSafeInteger', {
            ...originalSafeInteger,
            value() {
              poisonedCalls.safeInteger += 1;
              throw new Error('captured Number.isSafeInteger must be used after the descriptor trap');
            }
          });
          nativeDefineProperty(String.prototype, 'trim', {
            ...originalTrim,
            value() {
              poisonedCalls.trim += 1;
              throw new Error('captured String.prototype.trim must be used after the descriptor trap');
            }
          });
          return {
            value: false,
            enumerable: true,
            configurable: true,
            writable: true
          };
        }
        return Object.getOwnPropertyDescriptor(target, key);
      }
    });
    try {
      unresolved = resolveEnvelope('Revive', 'Cleric', null, null, {
        preboundDescriptor: {
          descriptor: { descriptorMetadata: { rawDescriptor } }
        }
      });
    } catch (error) {
      failure = error;
    } finally {
      nativeDefineProperty(Number, 'isSafeInteger', originalSafeInteger);
      nativeDefineProperty(String.prototype, 'trim', originalTrim);
    }
    assert.equal(failure, null,
      'the maintained current-viewer consumer must survive Number/trim poisoning from the raw descriptor');
    assert.ok(trapCalls > 0,
      'the raw current-viewer descriptor must exercise its own-property lifecycle trap');
    assert.equal(unresolved?.status, 'unresolved');
    assert.equal(unresolved?.reasonCode, 'action_envelope_input_unknown');
    assert.ok(unresolved?.unresolvedInputs.includes('ReviveTokenGainRule'));
    assert.equal(Object.prototype.hasOwnProperty.call(unresolved || {}, 'tokenTransition'), false,
      'no zero-gain token transition may be emitted for the unmodelled lifecycle field');
    assert.deepEqual(poisonedCalls, { safeInteger: 0, trim: 0 },
      'the unresolved consumer must not dispatch the poisoned numeric or trim intrinsics');
    assert.deepEqual(Object.getOwnPropertyDescriptor(Number, 'isSafeInteger'), originalSafeInteger);
    assert.deepEqual(Object.getOwnPropertyDescriptor(String.prototype, 'trim'), originalTrim);
  }

  // The descriptor trap can replace globalThis.structuredClone immediately
  // before the maintained unresolved consumer copies its decision binding.
  // Use only the module-captured primitive; never re-read the mutable global.
  {
    const originalClone = Object.getOwnPropertyDescriptor(globalThis, 'structuredClone');
    const nativeDefine = Object.defineProperty;
    let poisonedCalls = 0;
    let trapCalls = 0;
    let unresolved = null;
    let failure = null;
    const rawDescriptor = new Proxy({ id: 'proxy-clone-live-skill', name: 'Revive' }, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'free_token_proc') {
          trapCalls += 1;
          nativeDefine(globalThis, 'structuredClone', {
            ...originalClone,
            value() {
              poisonedCalls += 1;
              throw new Error('R420 unresolved envelope must use its captured structuredClone');
            }
          });
          return {
            value: false,
            enumerable: true,
            configurable: true,
            writable: true
          };
        }
        return Object.getOwnPropertyDescriptor(target, key);
      }
    });
    try {
      unresolved = resolveEnvelope('Revive', 'Cleric', null, null, {
        preboundDescriptor: {
          descriptor: { descriptorMetadata: { rawDescriptor } }
        }
      });
    } catch (error) {
      failure = error;
    } finally {
      nativeDefine(globalThis, 'structuredClone', originalClone);
    }
    assert.equal(failure, null,
      'maintained unresolved current-viewer envelope must survive structuredClone replacement from a descriptor trap');
    assert.ok(trapCalls > 0, 'the raw descriptor must replace structuredClone during lifecycle inspection');
    assert.equal(unresolved?.status, 'unresolved');
    assert.equal(unresolved?.reasonCode, 'action_envelope_input_unknown');
    assert.ok(unresolved?.unresolvedInputs.includes('ReviveTokenGainRule'));
    assert.equal(Object.prototype.hasOwnProperty.call(unresolved || {}, 'tokenTransition'), false,
      'unmodeled token lifecycle must not create a token transition');
    assert.equal(poisonedCalls, 0,
      'the unresolved decision binding must use its module-captured structuredClone');
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'structuredClone'), originalClone,
      'the original global structuredClone descriptor must be restored exactly');
  }

  // Exercise every declared lifecycle alias through the maintained envelope
  // provider. False/zero remain present source observations, not implicit
  // absence or proof that the corresponding settlement rule is disabled.
  const lifecycleFields = [
    ['tokenGain', 0],
    ['token_gain', 0],
    ['freeTokenProc', false],
    ['free_token_proc', false],
    ['freeTokenChance', 0],
    ['free_token_chance', 0],
    ['freeTokenChanceMode', 'captured'],
    ['free_token_chance_mode', 'captured'],
    ['tokenRefund', 0],
    ['token_refund', 0],
    ['tokenReward', 0],
    ['token_reward', 0]
  ];
  const actionKinds = [
    ['Heal', 'Cleric', 'unintegratedSkillTokenGainRule'],
    ['Slash', 'Warrior', 'unintegratedSkillTokenGainRule'],
    ['Revive', 'Cleric', 'ReviveTokenGainRule'],
    ['Sanctified Breach', 'Cleric', 'SanctifiedBreachTokenGainRule']
  ];
  for (const [skillName, actorClass, expectedInput] of actionKinds) {
    const envelope = resolveEnvelope(skillName, actorClass, null, null, { includeDescriptor: false });
    assert.equal(envelope.status, 'unresolved',
      skillName + ': a live current-viewer decision without the same-response skill descriptor must not emit an envelope');
    assert.equal(envelope.reasonCode, 'action_envelope_input_unknown');
    assert.ok(envelope.unresolvedInputs.includes(expectedInput),
      skillName + ': missing live descriptor must be retained as unresolved token lifecycle input');
    assert.equal(Object.prototype.hasOwnProperty.call(envelope, 'tokenTransition'), false,
      skillName + ': no zero-gain tokenTransition may be emitted without a bound live descriptor');
  }

  for (const [field, value] of lifecycleFields) {
    for (const [skillName, actorClass, expectedInput] of actionKinds) {
      const envelope = resolveEnvelope(skillName, actorClass, field, value);
      assert.equal(envelope.status, 'unresolved',
        skillName + ': a live ' + field + ' descriptor must not yield an action envelope');
      assert.equal(envelope.reasonCode, 'action_envelope_input_unknown');
      assert.ok(envelope.unresolvedInputs.includes(expectedInput),
        skillName + ': the token lifecycle signal must be retained as an unresolved input');
      assert.equal(Object.prototype.hasOwnProperty.call(envelope, 'tokenTransition'), false,
        skillName + ': no zero-gain tokenTransition may be emitted while a lifecycle field is unmodeled');
    }
  }

  // Only a Native-internal, exact-R244 same-response mode can retain the
  // supported free-proc field family as a type-state-only simulator input.
  const falseProcEnvelope = resolveEnvelope('Revive', 'Cleric', 'free_token_proc', false, {
    tokenLifecycleHypothesisMode: true
  });
  assert.equal(Object.prototype.hasOwnProperty.call(falseProcEnvelope, 'status'), false,
    'successful action envelopes preserve the established status-free schema');
  assert.deepEqual(falseProcEnvelope.tokenTransition, {
    cost: 10, gain: 0, max: 40, costPhase: 'before_action',
    gainPhase: 'after_action', gainOnlyIfActorAlive: true
  }, 'the shared canonical settlement ledger remains unchanged by type-state observation');
  assert.deepEqual(falseProcEnvelope.tokenLifecycleObservation, {
    schema: 'veyra.current_viewer_token_lifecycle_observation.v1',
    status: 'observed_unmodeled',
    source: 'same_response_me_skills',
    authority: 'field_presence_and_type_only_not_settlement_authority',
    probabilitiesAssigned: false,
    fields: [{ name: 'free_token_proc', valueState: 'boolean_false' }]
  });
  assert.equal(Object.prototype.hasOwnProperty.call(
    falseProcEnvelope.tokenLifecycleObservation.fields[0], 'value'
  ), false, 'no raw proc value crosses the provider boundary');

  const zeroChanceEnvelope = resolveEnvelope('Revive', 'Cleric', 'freeTokenChance', 0, {
    tokenLifecycleHypothesisMode: true
  });
  assert.equal(Object.prototype.hasOwnProperty.call(zeroChanceEnvelope, 'status'), false,
    'successful action envelopes preserve the established status-free schema');
  assert.equal(zeroChanceEnvelope.tokenLifecycleObservation.fields[0].valueState, 'number_zero');
  const disabledModeEnvelope = resolveEnvelope('Revive', 'Cleric', 'free_token_proc', false);
  assert.equal(disabledModeEnvelope.status, 'unresolved',
    'callers cannot enable lifecycle observation outside the Native-owned internal mode');
  for (const [field, value] of [
    ['tokenGain', 2], ['tokenRefund', 2], ['tokenReward', 2]
  ]) {
    const unsupported = resolveEnvelope('Revive', 'Cleric', field, value, {
      tokenLifecycleHypothesisMode: true
    });
    assert.equal(unsupported.status, 'unresolved',
      field + ' remains quarantined until its own settlement semantics and consumer are supported');
    assert.equal(Object.prototype.hasOwnProperty.call(unsupported, 'tokenTransition'), false);
  }
}

for (const [name, cost] of [['Slash', 0], ['Fireball', 6]]) {
  const result = assess(name, cost);
  assert.equal(result.gates.skillSpecificRestrictions.status, 'satisfied',
    name + ' must accept its exact nonnegative JSON-number canonical token cost');
  assert.equal(result.gates.resourceReadiness.status, 'not_applicable',
    name + ' resource cost remains a separate descriptor fact');
  assert.equal(result.status, 'available');
}

assertUnknownCost('Slash', '0', {}, 'numeric-string zero');
assertUnknownCost('Fireball', '6', {}, 'numeric-string nonzero');
assertUnknownCost('Slash', '0.5', {}, 'partially parseable numeric string');
assertUnknownCost('Slash', '0x0', {}, 'hex-like numeric string');
assertUnknownCost('Slash', 1, {}, 'numeric cost that disagrees with canonical fixed cost');
assertUnknownCost('Slash', 0.5, {}, 'fractional JSON-number cost');
assertUnknownCost('Slash', -1, {}, 'negative JSON-number cost');
assertUnknownCost('Slash', null, {}, 'null cost');
assertUnknownCost('Slash', false, {}, 'boolean cost');
assertUnknownCost('Slash', undefined, { omitCost: true }, 'absent cost');

// The runtime uses the skill book as the fixed-cost authority. The separate
// 43-skill historical cohort is cited as an independent cross-check, so pin
// that every named entry actually agrees rather than merely checking that the
// evidence files exist.
const canonicalSkillBookEvidence = JSON.parse(fs.readFileSync(
  path.join(__dirname, '../data/skill_book.json'), 'utf8'
));
const historicalSkillCostEvidence = JSON.parse(fs.readFileSync(
  path.join(__dirname, '../data/skill_cost_reference_2026-11-06.json'), 'utf8'
));
assert.equal(historicalSkillCostEvidence.schema, 'veyra.skill_cost_reference.v1');
const historicalNamedCosts = Object.entries(historicalSkillCostEvidence.skills || {});
assert.equal(historicalNamedCosts.length, 43,
  'the pinned historical cross-check must retain its full 43-skill denominator');
assert.equal(Object.keys(canonicalSkillBookEvidence.skills || {}).length, 43,
  'the canonical skill book must retain the same 43 named skills');
for (const [skillName, observation] of historicalNamedCosts) {
  const canonicalCost = canonicalSkillBookEvidence.skills[skillName]?.cost;
  assert.equal(observation.status, 'consistent_in_capture_cohort',
    skillName + ': only capture-cohort-consistent entries may support this fixed-cost cross-check');
  assert.ok(Number.isSafeInteger(observation.observations) && observation.observations > 0,
    skillName + ': the historical cross-check must retain a nonzero observation count');
  assert.equal(observation.costMultiplier, 1,
    skillName + ': the supported fixed-cost cohort must not imply an unverified multiplier');
  assert.ok(Number.isSafeInteger(canonicalCost) && canonicalCost >= 0,
    skillName + ': the canonical skill-book cost must be a nonnegative safe integer');
  for (const field of ['baseCost', 'effectiveCost', 'scaledCost']) {
    assert.equal(observation[field], canonicalCost,
      skillName + ': historical ' + field + ' must match the maintained canonical token cost');
  }
}
assert.equal(canonicalSkillBookEvidence.skills.Fireball.cost, 6);

// Direct exported R385 callers without a catalog-supplied R420 snapshot keep
// the earlier own-data fallback. A Proxy [[Get]] trap must not replace a
// value already returned by getOwnPropertyDescriptor on that direct call.
{
  let aliasGetCalls = 0;
  const result = assess('Slash', 0, {
    useBoundDescriptorSnapshot: false,
    configureAfterBridge(descriptor, payload) {
      payload.me.skills[0] = new Proxy(descriptor, {
        get(target, key, receiver) {
          if (key === 'resource_cost' || key === 'requires_full_resource') {
            aliasGetCalls += 1;
            return key === 'resource_cost' ? 25 : true;
          }
          return Reflect.get(target, key, receiver);
        }
      });
    }
  });
  assert.equal(result.gates.resourceReadiness.status, 'not_applicable');
  assert.equal(aliasGetCalls, 0, 'direct R385 own-data fallback must never invoke resource alias [[Get]] traps');
}

// R244 consumes the page row through own descriptors, and the native catalog
// passes R420's detached descriptor snapshot to R385. A Proxy then varies
// getOwnPropertyDescriptor/get results after that snapshot has been captured.
for (const [costField, fullField] of [
  ['resource_cost', 'requires_full_resource'],
  ['resCost', 'full']
]) {
  let aliasGetCalls = 0;
  const descriptorTrapCalls = { cost: 0, full: 0 };
  const result = assess('Slash', 0, {
    preparePayload(payload) {
      if (costField === 'resCost') {
        delete payload.me.skills[0].resource_cost;
        Object.defineProperty(payload.me.skills[0], 'resCost', {
          value: 0, enumerable: true, configurable: true, writable: true
        });
      }
      if (fullField === 'full') {
        delete payload.me.skills[0].requires_full_resource;
        Object.defineProperty(payload.me.skills[0], 'full', {
          value: 0, enumerable: true, configurable: true, writable: true
        });
      }
    },
    configureAfterBridge(descriptor, payload) {
      payload.me.skills[0] = new Proxy(descriptor, {
        getOwnPropertyDescriptor(target, key) {
          if (key === costField) {
            descriptorTrapCalls.cost += 1;
            const original = Reflect.getOwnPropertyDescriptor(target, key);
            return costField === 'resource_cost' && descriptorTrapCalls.cost === 1
              ? original : { ...original, value: 25 };
          }
          if (key === fullField) {
            descriptorTrapCalls.full += 1;
            const original = Reflect.getOwnPropertyDescriptor(target, key);
            return fullField === 'requires_full_resource' && descriptorTrapCalls.full === 1
              ? original : { ...original, value: 1 };
          }
          return Reflect.getOwnPropertyDescriptor(target, key);
        },
        get(target, key, receiver) {
          if (key === costField || key === fullField) {
            aliasGetCalls += 1;
            return key === costField ? 25 : true;
          }
          return Reflect.get(target, key, receiver);
        }
      });
    }
  });
  assert.equal(result.gates.resourceReadiness.status, 'not_applicable',
    costField + '/' + fullField + ': R420 own-data snapshot values (0 and 0) must control readiness');
  assert.equal(result.status, 'available',
    costField + '/' + fullField + ': later Proxy traps must not make the bound skill unavailable');
  assert.equal(descriptorTrapCalls.cost, 0,
    costField + ': bound R385 path must not re-read the raw descriptor alias after the R420 snapshot');
  assert.equal(descriptorTrapCalls.full, 0,
    fullField + ': bound R385 path must not re-read the raw descriptor alias after the R420 snapshot');
  assert.equal(aliasGetCalls, 0,
    costField + '/' + fullField + ': raw descriptor alias [[Get]] traps must not execute');
}

// R420 rich descriptor metadata may preserve numeric strings for diagnostics,
// but object/function values must never reach Number(), where they can execute
// caller-controlled Symbol.toPrimitive/toString or Proxy get hooks.
const R420DescriptorMetadata = __require('src/actions/current_viewer_skill_descriptor_metadata.js');

for (const [field, path] of [
  ['rate', 'me.skills[3].rate'],
  ['flat_bonus', 'me.skills[3].flat_bonus'],
  ['cost_base', 'me.skills[3].cost_base'],
  ['effect_id', 'me.skills[3].effect_id'],
  ['advanced_class_id', 'me.skills[3].advanced_class_id'],
  ['cooldown_remaining', 'me.skills[3].cooldown_remaining']
]) {
  const counters = { count: 0 };
  const hostile = {
    [Symbol.toPrimitive]() {
      counters.count += 1;
      throw new Error('numeric metadata primitive hook must not execute');
    },
    toString() {
      counters.count += 1;
      throw new Error('numeric metadata string hook must not execute');
    },
    valueOf() {
      counters.count += 1;
      throw new Error('numeric metadata value hook must not execute');
    }
  };
  assert.throws(
    () => R420DescriptorMetadata.normalizeDescriptorMetadata({ [field]: hostile }, 3),
    error => error?.code === 'R420_SKILL_DESCRIPTOR_NUMBER_INVALID'
      && error.field === path
      && error.valueType === 'object',
    field + ': object-valued numeric metadata must fail with its fixed field diagnostic'
  );
  assert.equal(counters.count, 0, field + ': object coercion hooks must not execute');
}

for (const [field, type, value] of [
  ['rate', 'symbol', Symbol('rate')],
  ['flat_bonus', 'function', function hostileNumericValue() {}]
]) {
  assert.throws(
    () => R420DescriptorMetadata.normalizeDescriptorMetadata({ [field]: value }, 2),
    error => error?.code === 'R420_SKILL_DESCRIPTOR_NUMBER_INVALID'
      && error.field === 'me.skills[2].' + field
      && error.valueType === type,
    field + ': nonnumeric executable/opaque values must be rejected without conversion'
  );
}

// Proxy [[Get]] traps are especially important: even when reflection shows an
// ordinary object prototype and no own coercion method, Number(proxy) performs
// a get for Symbol.toPrimitive/toString/valueOf. The new primitive guard
// rejects based on typeof before any of those operations.
for (const field of ['rate', 'cost_scaled']) {
  let getTrapCalls = 0;
  const proxy = new Proxy({}, {
    get(_target, key) {
      if (key === Symbol.toPrimitive || key === 'toString' || key === 'valueOf') {
        getTrapCalls += 1;
        throw new Error('numeric metadata Proxy get trap must not execute');
      }
      return undefined;
    }
  });
  assert.throws(
    () => R420DescriptorMetadata.normalizeDescriptorMetadata({ [field]: proxy }, 1),
    error => error?.code === 'R420_SKILL_DESCRIPTOR_NUMBER_INVALID'
      && error.field === 'me.skills[1].' + field
      && error.valueType === 'object'
  );
  assert.equal(getTrapCalls, 0, field + ': Proxy coercion get trap must not execute');
}

// R420 rejection metadata must be constructed from module-captured
// primitives after a caller-owned descriptor trap poisons Error.prototype.
{
  const NativeError = Error;
  const nativeDefine = Object.defineProperty;
  const nativeGetOwn = Object.getOwnPropertyDescriptor;
  const originalCode = nativeGetOwn(NativeError.prototype, 'code');
  const originalField = nativeGetOwn(NativeError.prototype, 'field');
  const setterCalls = { code: 0, field: 0 };
  let descriptorTrapCalls = 0;
  let failure = null;
  const raw = new Proxy({ id: 'r420-error-metadata', name: 'Revive' }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'skill_numeric_id') {
        descriptorTrapCalls += 1;
        nativeDefine(NativeError.prototype, 'code', {
          configurable: true,
          set() {
            setterCalls.code += 1;
            throw new NativeError('Error.prototype.code setter must not run');
          }
        });
        nativeDefine(NativeError.prototype, 'field', {
          configurable: true,
          set() {
            setterCalls.field += 1;
            throw new NativeError('Error.prototype.field setter must not run');
          }
        });
        return {
          get() { return 7; },
          enumerable: true,
          configurable: true
        };
      }
      return nativeGetOwn(target, key);
    }
  });
  try {
    R420DescriptorMetadata.normalizeDescriptorMetadata(raw, 7);
  } catch (error) {
    failure = error;
  } finally {
    if (originalCode) nativeDefine(NativeError.prototype, 'code', originalCode);
    else delete NativeError.prototype.code;
    if (originalField) nativeDefine(NativeError.prototype, 'field', originalField);
    else delete NativeError.prototype.field;
  }
  assert.equal(descriptorTrapCalls, 1,
    'the supported skill_numeric_id descriptor trap must poison inherited error setters');
  assert.ok(failure instanceof NativeError,
    'R420 accessor rejection must remain a native Error after the caller trap');
  assert.equal(failure.code, 'R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID');
  assert.equal(failure.field, 'me.skills[7].skill_numeric_id');
  assert.deepEqual(nativeGetOwn(failure, 'code'), {
    value: 'R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
    writable: true,
    enumerable: true,
    configurable: true
  });
  assert.deepEqual(nativeGetOwn(failure, 'field'), {
    value: 'me.skills[7].skill_numeric_id',
    writable: true,
    enumerable: true,
    configurable: true
  });
  assert.deepEqual(setterCalls, { code: 0, field: 0 },
    'R420 error normalization must define own metadata without inherited setters');
  assert.deepEqual(nativeGetOwn(NativeError.prototype, 'code'), originalCode,
    'Error.prototype.code descriptor must be restored exactly');
  assert.deepEqual(nativeGetOwn(NativeError.prototype, 'field'), originalField,
    'Error.prototype.field descriptor must be restored exactly');
}

// A JSON-parser-owned current-viewer descriptor may cross a caller Proxy
// ownKeys trap while R420 snapshots its raw descriptor. Capture the property
// writer before that trap so the cloned evidence does not dispatch a page
// replacement after the trap returns.
{
  const originalDefineDescriptor = Object.getOwnPropertyDescriptor(Object, 'defineProperty');
  const nativeDefineProperty = Object.defineProperty;
  const nativeOwnKeys = Reflect.ownKeys;
  let poisonedCalls = 0;
  let trapCalls = 0;
  let metadata = null;
  let failure = null;
  const raw = {
    id: 'r420-captured-define-property',
    name: 'Revive',
    advanced_effect_json: { key: 'token-lifecycle', turns: 2 }
  };
  const proxy = new Proxy(raw, {
    ownKeys(target) {
      trapCalls += 1;
      Object.defineProperty = function poisonedDefineProperty() {
        poisonedCalls += 1;
        throw new Error('R420 must use the captured property writer after caller Proxy ownKeys');
      };
      return nativeOwnKeys(target);
    }
  });
  try {
    metadata = R420DescriptorMetadata.normalizeDescriptorMetadata(proxy, 11);
  } catch (error) {
    failure = error;
  } finally {
    nativeDefineProperty(Object, 'defineProperty', originalDefineDescriptor);
  }
  assert.equal(failure, null,
    'R420 raw descriptor cloning must survive Object.defineProperty poisoning from ownKeys');
  assert.ok(trapCalls > 0, 'R420 raw descriptor clone must exercise the caller ownKeys trap');
  assert.equal(poisonedCalls, 0,
    'R420 must use the module-captured property writer after the ownKeys trap');
  assert.equal(metadata.rawDescriptor.name, 'Revive');
  assert.deepEqual(metadata.rawDescriptor.advanced_effect_json, {
    key: 'token-lifecycle',
    turns: 2
  });
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(Object, 'defineProperty'),
    originalDefineDescriptor,
    'the original Object.defineProperty descriptor must be restored exactly'
  );
}

// R420 must distinguish a genuine sparse hole from an inherited array slot
// without asking a caller-controlled Proxy [[HasProperty]] trap.
for (const inheritedKind of ['data', 'accessor']) {
  let inheritedGetterCalls = 0;
  let hasTrapCalls = 0;
  const arrayPrototype = Object.create(Array.prototype);
  if (inheritedKind === 'data') {
    Object.defineProperty(arrayPrototype, '0', {
      configurable: true,
      enumerable: true,
      writable: true,
      value: 'inherited-data-slot'
    });
  } else {
    Object.defineProperty(arrayPrototype, '0', {
      configurable: true,
      enumerable: true,
      get() {
        inheritedGetterCalls += 1;
        return 'inherited-accessor-slot';
      }
    });
  }
  const target = [];
  target.length = 1;
  Object.setPrototypeOf(target, arrayPrototype);
  const hiddenInheritedSlot = new Proxy(target, {
    has(inner, key) {
      if (key === '0') {
        hasTrapCalls += 1;
        return false;
      }
      return Reflect.has(inner, key);
    }
  });
  assert.throws(
    () => R420DescriptorMetadata.normalizeDescriptorMetadata({
      advanced_effect_json: hiddenInheritedSlot
    }, 3),
    error => error?.code === 'R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID'
      && error.field === 'me.skills[3].advanced_effect_json[0]'
      && error.valueType === 'inherited',
    inheritedKind + ': a false-negative Proxy has trap must not hide an inherited array slot'
  );
  assert.equal(hasTrapCalls, 0, inheritedKind + ': array ancestry must not invoke Proxy has');
  assert.equal(inheritedGetterCalls, 0, inheritedKind + ': inherited array getter must not execute');
  assert.strictEqual(Object.getPrototypeOf(target), arrayPrototype,
    inheritedKind + ': inspection must preserve the original custom prototype');
}

// Prototype reflection errors, cycles and unbounded-looking chains fail closed
// without falling back to Proxy [[HasProperty]] or reading an inherited slot.
for (const [mode, expectedValueType, expectedPrototypeCalls] of [
  ['throw', 'reflection_error', 1],
  ['cycle', 'prototype_cycle', 2],
  ['depth', 'prototype_depth_limit', 1]
]) {
  let hasTrapCalls = 0;
  let prototypeCalls = 0;
  const target = new Array(1);
  let prototype;
  if (mode === 'cycle') {
    prototype = new Proxy({}, {
      getPrototypeOf() {
        prototypeCalls += 1;
        return arrayProxy;
      }
    });
  } else if (mode === 'depth') {
    prototype = Array.prototype;
    for (let index = 0; index < 129; index += 1) {
      prototype = Object.create(prototype);
    }
  }
  let arrayProxy;
  arrayProxy = new Proxy(target, {
    getPrototypeOf() {
      prototypeCalls += 1;
      if (mode === 'throw') throw new Error('prototype reflection unavailable');
      return prototype;
    },
    has(inner, key) {
      if (key === '0') {
        hasTrapCalls += 1;
        return false;
      }
      return Reflect.has(inner, key);
    }
  });
  assert.throws(
    () => R420DescriptorMetadata.normalizeDescriptorMetadata({
      advanced_effect_json: arrayProxy
    }, 5),
    error => error?.code === 'R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID'
      && error.field === 'me.skills[5].advanced_effect_json[0]'
      && error.valueType === expectedValueType,
    mode + ': uninspectable array ancestry must remain invalid'
  );
  assert.equal(prototypeCalls, expectedPrototypeCalls,
    mode + ': prototype traversal stops at its bounded failure point');
  assert.equal(hasTrapCalls, 0, mode + ': array ancestry must not invoke Proxy has');
}

// A genuine sparse hole remains JSON-normalized to null, but its Proxy has trap
// is irrelevant and must not execute.
{
  let hasTrapCalls = 0;
  const target = new Array(1);
  const sparseHole = new Proxy(target, {
    has(inner, key) {
      if (key === '0') {
        hasTrapCalls += 1;
        return false;
      }
      return Reflect.has(inner, key);
    }
  });
  const metadata = R420DescriptorMetadata.normalizeDescriptorMetadata({
    advanced_effect_json: sparseHole
  }, 4);
  assert.deepEqual(metadata.advancedEffectJson, [null]);
  assert.equal(hasTrapCalls, 0, 'genuine sparse-hole handling must not invoke Proxy has');
}

// Array length and own-slot reflection are also captured descriptors. Neither
// the loop bound nor slot contents may be influenced by Proxy [[Get]] traps.
{
  let lengthGetCalls = 0;
  let slotGetCalls = 0;
  const target = ['own-data-slot'];
  const proxy = new Proxy(target, {
    get(inner, key, receiver) {
      if (key === 'length') {
        lengthGetCalls += 1;
        throw new Error('array length [[Get]] must not execute');
      }
      if (key === '0') {
        slotGetCalls += 1;
        return 'substituted-slot';
      }
      return Reflect.get(inner, key, receiver);
    }
  });
  const metadata = R420DescriptorMetadata.normalizeDescriptorMetadata({
    advanced_effect_json: proxy
  }, 6);
  assert.deepEqual(metadata.advancedEffectJson, ['own-data-slot']);
  assert.equal(lengthGetCalls, 0, 'array loop bound must come from one own length descriptor');
  assert.equal(slotGetCalls, 0, 'array slot value must come from its own data descriptor');
}

for (const trappedProperty of ['length', '0']) {
  let descriptorTrapCalls = 0;
  const target = ['own-data-slot'];
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, property) {
      if (property === trappedProperty) {
        descriptorTrapCalls += 1;
        throw new Error('array descriptor reflection unavailable');
      }
      return Object.getOwnPropertyDescriptor(inner, property);
    }
  });
  const field = trappedProperty === 'length'
    ? 'me.skills[7].advanced_effect_json.length'
    : 'me.skills[7].advanced_effect_json[0]';
  assert.throws(
    () => R420DescriptorMetadata.normalizeDescriptorMetadata({
      advanced_effect_json: proxy
    }, 7),
    error => error?.code === 'R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID'
      && error.field === field && error.path === field
      && error.valueType === 'reflection_error',
    trappedProperty + ': own array descriptor exceptions use the fixed R420 field diagnostic'
  );
  assert.equal(descriptorTrapCalls, 1,
    trappedProperty + ': each failing own descriptor is inspected exactly once');
}

// JSON-parser arrays are finite, but the metadata boundary still caps work
// before iterating a caller-supplied or forged length descriptor.
{
  let lengthDescriptorCalls = 0;
  let slotDescriptorCalls = 0;
  let lengthGetCalls = 0;
  const target = new Array(65537);
  const oversized = new Proxy(target, {
    get(inner, key, receiver) {
      if (key === 'length') {
        lengthGetCalls += 1;
        throw new Error('oversized array length [[Get]] must not execute');
      }
      return Reflect.get(inner, key, receiver);
    },
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'length') lengthDescriptorCalls += 1;
      else if (typeof key === 'string' && /^\\d+$/.test(key)) slotDescriptorCalls += 1;
      return Object.getOwnPropertyDescriptor(inner, key);
    }
  });
  assert.throws(
    () => R420.normalizeDescriptorMetadata({ advanced_effect_json: oversized }, 8),
    error => error?.code === 'R420_SKILL_DESCRIPTOR_JSON_INVALID'
      && error.field === 'me.skills[8].advanced_effect_json.length'
      && error.valueType === 'array_length_limit'
      && error.maximumLength === 65536,
    'array lengths above the fixed R420 snapshot bound reject before slot iteration'
  );
  assert.equal(lengthDescriptorCalls, 1, 'length is inspected exactly once');
  assert.equal(slotDescriptorCalls, 0, 'oversized arrays do not inspect any indexed slot');
  assert.equal(lengthGetCalls, 0, 'bounded length validation does not invoke Proxy get');
}

// Existing primitive conversions remain intact for metadata observations.
const primitiveMetadata = R420DescriptorMetadata.normalizeDescriptorMetadata({
  rate: '1.25',
  flat_bonus: 0,
  effect_id: '17',
  cooldown_remaining: false
}, 0);
assert.equal(primitiveMetadata.rate, 1.25);
assert.equal(primitiveMetadata.flatBonus, 0);
assert.equal(primitiveMetadata.effectId, 17);
assert.equal(primitiveMetadata.cooldownRemaining, 0);

// The R420 descriptor-binding cursor and turn validators share the same
// primitive-only numeric boundary. They continue to accept prior numeric and
// numeric-string forms, but do not coerce objects or execute Proxy traps.
function descriptorBinding(overrides = {}) {
  return R420DescriptorMetadata.createCurrentViewerSkillDescriptorBinding({
    matchId: 7001,
    lastLogId: 12,
    turnNo: 4,
    actorBattleKey: 'ally:1',
    viewerUserId: 'u-1',
    viewerSide: 'ally',
    pageUserId: 'u-1',
    pageUserIdType: 'string',
    skills: [{ id: 'live-skill-1', name: 'Slash' }],
    ...overrides
  });
}
assert.equal(descriptorBinding({ lastLogId: '12', turnNo: '4' }).identity.lastLogId, 12);
assert.equal(descriptorBinding({ lastLogId: '12', turnNo: '4' }).identity.turnNo, 4);
for (const field of ['lastLogId', 'turnNo']) {
  const counters = { count: 0 };
  const hostile = {
    [Symbol.toPrimitive]() {
      counters.count += 1;
      throw new Error(field + ' coercion must not execute');
    },
    toString() {
      counters.count += 1;
      throw new Error(field + ' string conversion must not execute');
    }
  };
  assert.throws(
    () => descriptorBinding({ [field]: hostile }),
    error => error?.code === 'R420_DESCRIPTOR_BINDING_CURSOR_INVALID'
      && error.field === field
      && error.valueType === 'object',
    field + ': object cursor/turn value must use the fixed binding error'
  );
  assert.equal(counters.count, 0, field + ': cursor/turn object hooks must not execute');
}
{
  let getTrapCalls = 0;
  const proxy = new Proxy({}, {
    get(_target, key) {
      if (key === Symbol.toPrimitive || key === 'toString' || key === 'valueOf') {
        getTrapCalls += 1;
        throw new Error('binding cursor Proxy get trap must not execute');
      }
      return undefined;
    }
  });
  assert.throws(
    () => descriptorBinding({ lastLogId: proxy }),
    error => error?.code === 'R420_DESCRIPTOR_BINDING_CURSOR_INVALID'
      && error.field === 'lastLogId'
      && error.valueType === 'object'
  );
  assert.equal(getTrapCalls, 0);
}


// R420 skill identity uses the same finite own-data reflection boundary as
// the R244 roster adapter. A self-returning or cyclic Proxy prototype must
// fail with a fixed descriptor diagnostic instead of hanging binding.
{
  const original = { id: 'live-skill-1', name: 'Slash' };
  let proxy;
  proxy = new Proxy(original, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'id') return undefined;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    getPrototypeOf() {
      return proxy;
    }
  });
  assert.throws(
    () => descriptorBinding({ skills: [proxy] }),
    error => error?.code === 'R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID'
      && error.field === 'me.skills[0].id'
      && error.valueType === 'prototype_cycle'
  );
}
{
  const original = { id: 'live-skill-1', name: 'Slash' };
  const other = {};
  let proxyA;
  let proxyB;
  proxyA = new Proxy(original, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'id') return undefined;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    getPrototypeOf() { return proxyB; }
  });
  proxyB = new Proxy(other, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'id') return undefined;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    getPrototypeOf() { return proxyA; }
  });
  assert.throws(
    () => descriptorBinding({ skills: [proxyA] }),
    error => error?.code === 'R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID'
      && error.field === 'me.skills[0].id'
      && error.valueType === 'prototype_cycle'
  );
}
{
  const original = { id: 'live-skill-1', name: 'Slash' };
  let calls = 0;
  let deepPrototype = Object.create(null);
  for (let index = 0; index < 130; index += 1) {
    deepPrototype = Object.create(deepPrototype);
  }
  const proxy = new Proxy(original, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'id') return undefined;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    getPrototypeOf() {
      calls += 1;
      return deepPrototype;
    }
  });
  assert.throws(
    () => descriptorBinding({ skills: [proxy] }),
    error => error?.code === 'R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID'
      && error.field === 'me.skills[0].id'
      && error.valueType === 'prototype_depth_limit'
  );
  assert.equal(calls, 1);
}
{
  let codeGetterCalls = 0;
  const thrown = {};
  Object.defineProperty(thrown, 'code', {
    get() {
      codeGetterCalls += 1;
      throw new Error('thrown reflection code getter must not execute');
    }
  });
  const proxy = new Proxy({ id: 'live-skill-1', name: 'Slash' }, {
    getOwnPropertyDescriptor(_target, key) {
      if (key === 'id') throw thrown;
      return undefined;
    }
  });
  assert.throws(
    () => descriptorBinding({ skills: [proxy] }),
    error => error?.code === 'R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID'
      && error.field === 'me.skills[0].id'
      && error.valueType === 'reflection_error'
  );
  assert.equal(codeGetterCalls, 0);
}
{
  let codeGetterCalls = 0;
  const thrown = {};
  Object.defineProperty(thrown, 'code', {
    get() {
      codeGetterCalls += 1;
      throw new Error('thrown prototype code getter must not execute');
    }
  });
  const proxy = new Proxy({ id: 'live-skill-1', name: 'Slash' }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'id') return undefined;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    getPrototypeOf() { throw thrown; }
  });
  assert.throws(
    () => descriptorBinding({ skills: [proxy] }),
    error => error?.code === 'R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID'
      && error.field === 'me.skills[0].id'
      && error.valueType === 'reflection_error'
  );
  assert.equal(codeGetterCalls, 0);
}

// R420 must independently enforce the exact same-response me.user_id
// account identity as R244. Text-normalized identity metadata cannot let a
// number/string lookalike pass merely because turn.user_id matches USER_ID.
for (const fixture of [
  { label: 'string me.user_id vs numeric page ID', meUserId: '4401', pageUserId: 4401 },
  { label: 'numeric me.user_id vs string page ID', meUserId: 4401, pageUserId: '4401' }
]) {
  const state = battlePayload('Slash', 5);
  state.me.user_id = fixture.meUserId;
  state.turn.user_id = fixture.pageUserId;
  state.teams.ally.players_by_num['1'].user_id = fixture.pageUserId;

  const normalized = gameClientState.normalizeGameClientBattleState(state, {
    pageUserId: fixture.pageUserId,
    myBattleSide: 'ally'
  });
  assert.equal(normalized.decision.isViewerTurn, false,
    fixture.label + ': R244 must reject the mixed-type same-text account identity');
  assert.equal(gameClientState.readNormalizedR244CurrentViewerBinding(normalized), null,
    fixture.label + ': the normalizer must not issue a current-viewer capability');
  assert.equal(gameClientState.readNormalizedR244SkillInventoryObservation(normalized), null,
    fixture.label + ': the normalizer must not issue a private inventory capability');

  const context = {
    currentViewerSkillDescriptorBinding: descriptorBinding({
      viewerUserId: String(fixture.meUserId),
      pageUserId: String(fixture.pageUserId),
      pageUserIdType: typeof fixture.pageUserId
    }),
    rootConstruction: {
      matchId: 7001, lastLogId: 12, turnNo: 4,
      actorBattleKey: 'ally:1',
      viewerUserId: String(fixture.meUserId),
      viewerSide: 'ally'
    },
    gameClientState: state,
    gameClientActorId: 'game-client:ally:1',
    gameClientActorBattleKey: 'ally:1',
    gameClientActorUserId: String(fixture.meUserId),
    gameClientBattleSide: 'ally',
    gameClientPageUserId: fixture.pageUserId
  };
  assert.throws(
    () => R420DescriptorMetadata.resolveCurrentViewerSkillDescriptorBinding(
      context, 'game-client:ally:1', 'Slash'
    ),
    error => ['R420_DESCRIPTOR_BINDING_DECISION_NOT_CURRENT_ACTOR',
      'R420_DESCRIPTOR_BINDING_CONTEXT_MISSING'].includes(error?.code),
    fixture.label + ': R420 must not return a descriptor for a text-identical mixed-type account'
  );
}

// resolveCurrentViewerSkillDescriptorBinding() reuses the same identity
// reader when it revalidates the exact same-response current-viewer skills.
{
  const binding = descriptorBinding();
  const stateSkill = new Proxy({ id: 'live-skill-1', name: 'Slash' }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'name') return undefined;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    getPrototypeOf() { return stateSkill; }
  });
  const state = {
    ok: true,
    last_log_id: 12,
    match: { match_id: 7001, turn_no: 4, ended: false },
    me: { user_id: 'u-1', in_match: true, alive: true, skills: [stateSkill] },
    turn: { user_id: 'u-1', side: 'ally', key: 'ally:1' }
  };
  const actorId = 'game-client:ally:1';
  const context = {
    currentViewerSkillDescriptorBinding: binding,
    rootConstruction: {
      matchId: 7001, lastLogId: 12, turnNo: 4,
      actorBattleKey: 'ally:1', viewerUserId: 'u-1', viewerSide: 'ally'
    },
    gameClientState: state,
    gameClientActorId: actorId,
    gameClientActorBattleKey: 'ally:1',
    gameClientActorUserId: 'u-1',
    gameClientBattleSide: 'ally',
    gameClientPageUserId: 'u-1'
  };
  assert.throws(
    () => R420DescriptorMetadata.resolveCurrentViewerSkillDescriptorBinding(
      context, actorId, 'Slash'
    ),
    error => error?.code === 'R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID'
      && error.field === 'me.skills[0].name'
      && error.valueType === 'prototype_cycle'
  );
}

{
  // The inventory observed after a page adapter callback must remain the
  // complete set captured by the pre-callback R420 descriptor binding.
  const payload = battlePayload('Slash', 0);
  payload.me.skills.push({
    id: 'live-skill-2',
    name: 'Fireball',
    target: 'enemy',
    cost: 6,
    resource_cost: 0,
    requires_full_resource: 0
  });
  const bridge = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const normalized = gameClientState.normalizeGameClientBattleState(payload, {
    pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const descriptorBinding = R420.createCurrentViewerSkillDescriptorBinding({
    matchId: normalized.match.matchId,
    lastLogId: normalized.stream.lastLogId,
    turnNo: normalized.match.turnNo,
    actorBattleKey: normalized.turn.key,
    viewerUserId: normalized.me.userId,
    viewerSide: normalized.turn.side,
    pageUserId: 'u-1',
    pageUserIdType: normalized.decision.pageUserIdType,
    skills: payload.me.skills.map((skill, index) => ({
      id: skill.id,
      name: skill.name,
      targetType: skill.target,
      tokenCost: null,
      resourceCost: null,
      requiresFullResource: false,
      descriptorMetadata: R420.normalizeDescriptorMetadata(skill, index)
    }))
  });
  const context = {
    rootConstruction: {
      matchId: normalized.match.matchId,
      lastLogId: normalized.stream.lastLogId,
      turnNo: normalized.match.turnNo,
      actorBattleKey: normalized.turn.key,
      viewerUserId: normalized.me.userId,
      viewerSide: normalized.turn.side
    },
    currentViewerSkillDescriptorBinding: descriptorBinding,
    gameClientState: payload,
    gameClientActorId: bridge.actorId,
    gameClientActorBattleKey: bridge.actorBattleKey,
    gameClientActorUserId: 'u-1',
    gameClientBattleSide: 'ally',
    gameClientPageUserId: 'u-1'
  };
  const completeNames = descriptorBinding.skills.map(row => row.name);
  assert.equal(
    R420.assertCurrentViewerSkillInventoryBinding(context, bridge.actorId, completeNames),
    true,
    'the full same-response descriptor inventory remains admitted'
  );
  assert.throws(
    () => R420.assertCurrentViewerSkillInventoryBinding(context, bridge.actorId, ['Slash']),
    error => error?.code === 'R420_DESCRIPTOR_BINDING_STALE'
      && error.field === 'inventory.skillNames'
      && error.expected === 2
      && error.actual === 1,
    'a post-callback inventory that silently loses one captured skill must be rejected'
  );

  payload.me.skills[1].id = 'changed-after-binding';
  assert.throws(
    () => R420.assertCurrentViewerSkillInventoryBinding(context, bridge.actorId, completeNames),
    error => error?.code === 'R420_DESCRIPTOR_BINDING_STALE'
      && error.field === 'state.skillDescriptorId',
    'all captured descriptors, including non-enumerated skills, must retain their bound IDs'
  );
  assert.equal(
    R420.assertCurrentViewerSkillInventoryBinding({}, bridge.actorId, []),
    null,
    'offline or non-R244 callers without a descriptor binding retain the generic Engine path'
  );
}

console.log('Current-viewer token-cost source contract passed: JSON-number own costs must match canonical skill-book values before R385 can admit a skill.');

// Production-path trust contract: the maintained transport calls native
// Response.json(), and that parser-produced response object is passed directly

// into the same R244 adapter that invokes the R420 descriptor snapshot.
// The fixed-cost gate cites the canonical skill book and tracked named-cost cohort. Proc and
// refund lifecycle mechanics remain separate and are not claimed by this gate.
{
  let downstreamProviderCalls = 0;
  const provider = NativeActionCatalog.createNativeLegalActionProvider({
    catalog: {
      kits: { Mage: ['Fireball'] },
      skills: { Fireball: { kind: 'atk', cost: 6, ult: false } }
    },
    availabilityProvider() {
      downstreamProviderCalls += 1;
      throw new Error('unaffordable Fireball must be excluded before availability');
    },
    targetProvider() {
      downstreamProviderCalls += 1;
      throw new Error('unaffordable Fireball must be excluded before target enumeration');
    },
    actionEnvelopeProvider() {
      downstreamProviderCalls += 1;
      throw new Error('unaffordable Fireball must be excluded before action-envelope resolution');
    }
  });
  const legal = provider([
    {
      id: 'token-evidence-actor', side: 'ally', class: 'Mage',
      alive: true, hp: 100, tokens: 0, tokensMax: 40, stunTurns: 0
    },
    {
      id: 'token-evidence-target', side: 'enemy', class: 'Warrior',
      alive: true, hp: 100, tokens: 40, tokensMax: 40, stunTurns: 0
    }
  ], 'token-evidence-actor', {});
  assert.equal(Array.isArray(legal), true);
  assert.equal(legal.length, 0,
    'the unaffordable action must not enter the legal candidate set');
  const disposition = legal._nativeDecisionMetadata.skillDispositionReport.find(row =>
    row.skillName === 'Fireball');
  assert.ok(disposition, 'the excluded action retains its explicit disposition');
  assert.equal(disposition.status, 'excluded');
  assert.equal(disposition.reasonCode, 'token_affordability_blocked');
  assert.equal(disposition.evidence.tokenReadiness.requiredTokens, 6);
  assert.equal(disposition.evidence.tokenReadiness.currentTokens, 0);
  const evidence = disposition.evidence.tokenReadiness.evidence;
  assert.deepEqual(evidence, [
    'data/skill_book.json',
    'data/skill_cost_reference_2026-11-06.json'
  ]);
  for (const relativePath of evidence) {
    assert.equal(fs.existsSync(path.resolve(__dirname, '..', relativePath)), true,
      relativePath + ' must exist in the tracked repository');
  }
  assert.equal(downstreamProviderCalls, 0,
    'token affordability must be decided before availability and action-envelope callbacks');
}

// Exercise the same affordability boundary through the maintained R244
// current-viewer factory. The R244 inventory capability is built from the same
// response snapshot, while the Native catalog must still reject Fireball
// before invoking the R385/R423/R447 callbacks.
{
  const payload = battlePayload('Fireball', 6);
  payload.me.tokens = 0;
  payload.teams.ally.players_by_num['1'].tokens = 0;
  payload.teams.ally.players_by_num['1'].advanced_class_name = 'Mage';
  payload.teams.ally.players_by_num['1'].role = 'Mage';

  const normalized = gameClientState.normalizeGameClientBattleState(payload, {
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  const bridge = gameClientState.buildGameClientNativeEngineInput({
    payload,
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  const actor = bridge.roster.find(unit => unit.id === bridge.actorId);
  const opponent = bridge.roster.find(unit => unit.side === 'enemy');
  assert.ok(actor && opponent);
  assert.equal(actor.class, 'Mage');
  assert.equal(actor.tokens, 0);
  // The opponent's token maximum is not part of the actor's affordability
  // decision. Keep an own-undefined opponent value while the production R244
  // provider reports the actor's independently unaffordable Fireball.
  Object.defineProperty(opponent, 'tokensMax', {
    value: undefined, enumerable: true, configurable: true, writable: true
  });

  // Use the public production composition exactly as the browser does:
  // its catalog and R385/R423/R447 providers are owned, not test-injected.
  const provider =
    CurrentViewerNativeLegalActionProvider.createCurrentViewerNativeLegalActionProvider();
  const context = {
    ...bridge.context,
    gameClientState: payload,
    gameClientNormalizedState: normalized,
    gameClientBattleSide: 'ally',
    gameClientActorBattleKey: bridge.actorBattleKey,
    gameClientActorId: bridge.actorId,
    gameClientActorUserId: 'u-1',
    gameClientPageUserId: 'u-1'
  };
  const legal = provider(bridge.roster, bridge.actorId, context);
  assert.equal(legal.length, 0,
    'the actual R244 current-viewer provider must exclude the unaffordable Fireball');
  const metadata = legal._nativeDecisionMetadata;
  assert.equal(metadata.runtimeInventory.mode, 'decision_bound_runtime_inventory',
    'the public current-viewer factory must not fall back to the canonical class kit');
  assert.equal(metadata.runtimeInventory.evidence.complete, true);
  assert.equal(metadata.runtimeInventory.evidence.actorId, bridge.actorId,
    'the inventory evidence must bind the current Engine-local actor');
  assert.deepEqual(metadata.runtimeInventory.evidence.skillNames, ['Fireball']);
  assert.ok(metadata.runtimeInventory.evidence.source.includes(
    'server-returned pvp_battle_state.php me.skills'),
  'the decision must be bound to the same-response R244 current-viewer inventory');
  assert.deepEqual(metadata.runtimeInventory.candidateSkillNames, ['Fireball']);
  const disposition = metadata.skillDispositionReport.find(row => row.skillName === 'Fireball');
  assert.ok(disposition);
  assert.equal(disposition.reasonCode, 'token_affordability_blocked');
  assert.equal(disposition.evidence.tokenReadiness.currentTokens, 0);
  assert.equal(disposition.evidence.tokenReadiness.requiredTokens, 6);
  assert.deepEqual(disposition.evidence.tokenReadiness.evidence, [
    'data/skill_book.json',
    'data/skill_cost_reference_2026-11-06.json'
  ]);
}

// End-to-end token-settlement provenance from the real current-viewer
// candidate provider through the maintained Native Engine transition.
// Revive is the source-supported fixed-cost / zero-gain subset; this does not
// infer a general gain, refund or free-token-proc rule.
{
  const payload = battlePayload('Revive', 10);
  payload.me.skills[0].target = 'ally_dead';
  // Raw current-viewer token fields are carried as observations only. The
  // canonical Revive cost remains the skill-book value, and no free-token
  // chance, refund or gain rule is inferred from these fixture fields.
  payload.me.skills[0].cost_base = 6;
  payload.me.skills[0].cost_scaled = 10;
  payload.me.skills[0].cost_multiplier = 1;
  // Keep the admitted Revive descriptor free of token-lifecycle fields.
  // The envelope correctly quarantines a live candidate when free-token
  // proc/chance fields are present but their settlement semantics are unknown.
  // Their raw observation states are tested independently by the projector
  // contract in tests/cost-resource-formula-support.cjs.
  payload.teams.ally.players_by_num['1'].advanced_class_name = 'Cleric';
  payload.teams.ally.players_by_num['1'].role = 'Cleric';
  payload.teams.ally.players_by_num['1'].advanced_resource_name = 'Grace';
  payload.teams.ally.players_by_num['1'].shield = 0;
  payload.teams.ally.players_by_num['1'].reviveShieldAmount = 0;
  payload.teams.ally.players_by_num['1'].reviveShieldTurns = 0;
  payload.teams.ally.players_by_num['1'].chaosMarks = 0;
  payload.teams.ally.players_by_num['1'].stunTurns = 0;
  payload.teams.ally.players_by_num['1'].burnTurns = 0;
  payload.teams.ally.players_by_num['1'].burnDamagePenaltyActive = false;
  payload.teams.ally.players_by_num['1'].burnActionPending = false;
  // Native models the complete combatant ledger even for non-acting rows;
  // give the unrelated public enemy row an explicit fixture balance too.
  payload.teams.enemy.players_by_num['1'].tokens = 20;
  payload.teams.enemy.players_by_num['1'].tokens_max = 40;
  payload.teams.enemy.players_by_num['1'].advanced_resource = 0;
  payload.teams.enemy.players_by_num['1'].advanced_resource_max = 100;
  payload.teams.enemy.players_by_num['1'].advanced_resource_name = 'Rage';
  payload.teams.enemy.players_by_num['1'].chaosMarks = 0;
  payload.teams.enemy.players_by_num['1'].stunTurns = 0;
  payload.teams.enemy.players_by_num['1'].burnTurns = 0;
  payload.teams.enemy.players_by_num['1'].burnDamagePenaltyActive = false;
  payload.teams.enemy.players_by_num['1'].burnActionPending = false;
  payload.teams.ally.players_by_num['2'] = {
    key: 'ally:2',
    username: 'Revive Recipient',
    alive: false,
    hp: 0,
    hp_max: 100,
    shield: 0,
    reviveShieldAmount: 0,
    reviveShieldTurns: 0,
    chaosMarks: 0,
    stunTurns: 0,
    burnTurns: 0,
    burnDamagePenaltyActive: false,
    burnActionPending: false,
    role: 'Warrior',
    advanced_class_name: 'Warrior',
    tokens: 20,
    tokens_max: 40,
    advanced_resource: 0,
    advanced_resource_max: 100,
    advanced_resource_name: 'Rage'
  };

  // The paired counterfactual runner validates the complete mechanics state
  // for every simulated combatant. These are explicit fixture-only current
  // observations, not production defaults for missing client fields.
  for (const unit of [
    payload.teams.ally.players_by_num['1'],
    payload.teams.enemy.players_by_num['1'],
    payload.teams.ally.players_by_num['2']
  ]) {
    unit.chaosMarks = 0;
    unit.stunTurns = 0;
    unit.burnTurns = 0;
    unit.burnDamagePenaltyActive = false;
    unit.burnActionPending = false;
  }

  const normalized = gameClientState.normalizeGameClientBattleState(payload, {
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  const bridge = gameClientState.buildGameClientNativeEngineInput({
    payload,
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  const actor = bridge.roster.find(unit => unit.id === bridge.actorId);
  const recipient = bridge.roster.find(unit => unit.id === 'game-client:ally:2');
  assert.ok(actor && recipient, 'R244 must bind the controlled Cleric and same-side defeated recipient');
  assert.equal(actor.class, 'Cleric');
  assert.equal(actor.tokens, 40);
  assert.equal(recipient.alive, false);
  assert.equal(recipient.hp, 0);

  const descriptorBinding = R420.createCurrentViewerSkillDescriptorBinding({
    matchId: normalized.match.matchId,
    lastLogId: normalized.stream.lastLogId,
    turnNo: normalized.match.turnNo,
    actorBattleKey: normalized.turn.key,
    viewerUserId: normalized.me.userId,
    viewerSide: normalized.turn.side,
    pageUserId: 'u-1',
    pageUserIdType: normalized.decision.pageUserIdType,
    skills: payload.me.skills.map((skill, index) => ({
      id: skill.id,
      name: skill.name,
      targetType: skill.target,
      tokenCost: null,
      resourceCost: null,
      requiresFullResource: false,
      descriptorMetadata: R420.normalizeDescriptorMetadata(skill, index)
    }))
  });
  const provider = CurrentViewerNativeLegalActionProvider.createCurrentViewerNativeLegalActionProvider();
  const context = {
    rootConstruction: {
      matchId: normalized.match.matchId,
      lastLogId: normalized.stream.lastLogId,
      turnNo: normalized.match.turnNo,
      actorBattleKey: normalized.turn.key,
      viewerUserId: normalized.me.userId,
      viewerSide: normalized.turn.side
    },
    currentViewerSkillDescriptorBinding: descriptorBinding,
    gameClientState: payload,
    gameClientNormalizedState: normalized,
    gameClientNativeIdToBattleKey: bridge.nativeIdToBattleKey,
    gameClientBattleSide: 'ally',
    gameClientActorBattleKey: bridge.actorBattleKey,
    gameClientActorId: bridge.actorId,
    gameClientActorUserId: 'u-1',
    gameClientPageUserId: 'u-1'
  };
  const legal = provider(bridge.roster, bridge.actorId, context);
  assert.equal(legal.length, 1,
    'the real R244/R385/R423/R447 catalog must admit the supported current-viewer Revive candidate');
  const candidate = legal[0];
  assert.equal(candidate.actorId, bridge.actorId);
  assert.equal(candidate.targetId, recipient.id);
  assert.equal(candidate.skill.name, 'Revive');
  assert.deepEqual(candidate.tokenTransition, {
    cost: 10,
    gain: 0,
    max: 40,
    costPhase: 'before_action',
    gainPhase: 'after_action',
    gainOnlyIfActorAlive: true
  }, 'the issued Native candidate must retain the shared contract ledger unchanged');
  assert.equal(candidate.legalityEvidence.tokenCost.source, 'data/skill_book.json');
  assert.equal(candidate.legalityEvidence.tokenCost.authority, 'canonical_fixed_game_rule');
  assert.equal(candidate.legalityEvidence.currentViewerSkillDescriptor.sourceFieldsPresent.includes('cost'), true);

  // Same-response free-proc field state enters only the Native hypothesis pool.
  const lifecyclePayload = structuredClone(payload);
  lifecyclePayload.me.skills[0].free_token_proc = false;
  const lifecycleNormalized = gameClientState.normalizeGameClientBattleState(lifecyclePayload, {
    pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const lifecycleBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: lifecyclePayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const lifecycleDescriptorBinding = R420.createCurrentViewerSkillDescriptorBinding({
    matchId: lifecycleNormalized.match.matchId,
    lastLogId: lifecycleNormalized.stream.lastLogId,
    turnNo: lifecycleNormalized.match.turnNo,
    actorBattleKey: lifecycleNormalized.turn.key,
    viewerUserId: lifecycleNormalized.me.userId,
    viewerSide: lifecycleNormalized.turn.side,
    pageUserId: 'u-1',
    pageUserIdType: lifecycleNormalized.decision.pageUserIdType,
    skills: lifecyclePayload.me.skills.map((skill, index) => ({
      id: skill.id, name: skill.name, targetType: skill.target,
      tokenCost: null, resourceCost: null, requiresFullResource: false,
      descriptorMetadata: R420.normalizeDescriptorMetadata(skill, index)
    }))
  });
  const lifecycleProvider = CurrentViewerNativeLegalActionProvider.createCurrentViewerNativeLegalActionProvider();
  const lifecycleContext = {
    ...context,
    rootConstruction: {
      matchId: lifecycleNormalized.match.matchId,
      lastLogId: lifecycleNormalized.stream.lastLogId,
      turnNo: lifecycleNormalized.match.turnNo,
      actorBattleKey: lifecycleNormalized.turn.key,
      viewerUserId: lifecycleNormalized.me.userId,
      viewerSide: lifecycleNormalized.turn.side
    },
    currentViewerSkillDescriptorBinding: lifecycleDescriptorBinding,
    gameClientState: lifecyclePayload,
    gameClientNormalizedState: lifecycleNormalized,
    gameClientNativeIdToBattleKey: lifecycleBridge.nativeIdToBattleKey,
    gameClientActorBattleKey: lifecycleBridge.actorBattleKey,
    gameClientActorId: lifecycleBridge.actorId
  };
  const lifecycleLegal = lifecycleProvider(lifecycleBridge.roster, lifecycleBridge.actorId, lifecycleContext);
  assert.equal(lifecycleLegal.length, 0, 'lifecycle-uncertain candidate is not an ordinary legal action');
  const lifecycleMetadata = lifecycleLegal._nativeDecisionMetadata;
  assert.ok(lifecycleMetadata);
  assert.equal(lifecycleMetadata.hypothesisOnlyTokenCandidates.length, 1);
  const lifecycleCandidate = lifecycleMetadata.hypothesisOnlyTokenCandidates[0];
  assert.equal(lifecycleCandidate.actorId, lifecycleBridge.actorId);
  assert.equal(lifecycleCandidate.targetId, recipient.id);
  assert.equal(lifecycleCandidate.skill.name, 'Revive');
  assert.equal(lifecycleCandidate.legalityEvidence.hypothesisOnlyTokenCandidateKind, 'token_lifecycle_unresolved');
  assert.deepEqual(lifecycleCandidate.legalityEvidence.tokenLifecycleObservation, {
    schema: 'veyra.current_viewer_token_lifecycle_observation.v1',
    status: 'observed_unmodeled',
    source: 'same_response_me_skills',
    authority: 'field_presence_and_type_only_not_settlement_authority',
    probabilitiesAssigned: false,
    fields: [{ name: 'free_token_proc', valueState: 'boolean_false' }]
  });
  assert.deepEqual(lifecycleCandidate.tokenTransition, candidate.tokenTransition,
    'same-response type-state does not change canonical Native settlement');
  const lifecycleIssuerBinding = NativeActionCatalog.getNativeHypothesisOnlyTokenCandidateBinding(lifecycleCandidate);
  assert.equal(lifecycleIssuerBinding.candidateKind, 'token_lifecycle_unresolved');
  assert.deepEqual(lifecycleIssuerBinding.lifecycleFieldNames, ['free_token_proc']);
  assert.equal(Object.isFrozen(lifecycleIssuerBinding.lifecycleFieldNames), true,
    'the issuer-bound lifecycle field inventory is immutable');
  assert.equal(NativeActionCatalog.isNativeHypothesisOnlyTokenCandidate(
    lifecycleCandidate, lifecycleBridge.actorId, 40, 40, 10,
    lifecycleMetadata.decisionKey, 'token_lifecycle_unresolved'), true);
  assert.equal(NativeActionCatalog.isNativeHypothesisOnlyTokenCandidate(
    lifecycleCandidate, lifecycleBridge.actorId, 40, 40, 10,
    lifecycleMetadata.decisionKey, 'token_affordability_blocked'), false,
  'the Native issuer does not permit a lifecycle candidate to be relabelled as an affordability candidate');
  const replacedLifecycleCandidate = structuredClone(lifecycleCandidate);
  replacedLifecycleCandidate.legalityEvidence.hypothesisOnlyTokenCandidateKind = 'token_affordability_blocked';
  assert.equal(NativeActionCatalog.getNativeHypothesisOnlyTokenCandidateBinding(replacedLifecycleCandidate), null);
  assert.equal(NativeActionCatalog.isNativeHypothesisOnlyTokenCandidate(
    replacedLifecycleCandidate, lifecycleBridge.actorId, 40, 40, 10,
    lifecycleMetadata.decisionKey, 'token_affordability_blocked'), false,
  'a replaced/tampered lifecycle candidate cannot inherit the private Native issuer brand');
  assert.equal(NativeActionCatalog.verifyNativeDecisionMetadataForIssuedActionSet(
    lifecycleLegal, lifecycleLegal._nativeDecisionMetadata), true,
  'the full Native-issued set reconciles its lifecycle kind and field inventory');
  assert.equal(NativeActionCatalog.verifyNativeDecisionMetadataForIssuedActionSet(
    Object.freeze([]), lifecycleLegal._nativeDecisionMetadata), false,
  'an unrelated replacement set cannot borrow the lifecycle candidate issuer metadata');
  const lifecycleDisposition = lifecycleMetadata.skillDispositionReport.find(row => row.skillName === 'Revive');
  assert.equal(lifecycleDisposition.status, 'excluded');
  assert.equal(lifecycleDisposition.reasonCode, 'token_lifecycle_unresolved');
  assert.equal(lifecycleDisposition.hypothesisOnlyDisposition, 'token_lifecycle_unresolved');
  assert.equal(lifecycleDisposition.legalActionCount, 0);

  const lifecycleHypothesisSet = LiveMechanicsHypothesisProvider.buildLiveMechanicsHypothesisSet({
    matchId: lifecycleNormalized.match.matchId,
    turnNo: lifecycleNormalized.match.turnNo,
    actorId: lifecycleBridge.actorId,
    currentRoster: lifecycleBridge.roster,
    currentLegalActions: lifecycleLegal,
    nativeIdToBattleKey: lifecycleBridge.nativeIdToBattleKey,
    eventEvidence: {
      matchId: lifecycleNormalized.match.matchId,
      turnNo: lifecycleNormalized.match.turnNo,
      cursor: {
        status: 'contiguous_response_batch_only',
        sinceLogId: 0,
        lastLogId: lifecycleNormalized.stream.lastLogId
      },
      logRows: [], supportObservations: [], effectObservations: [], attackObservations: []
    },
    decisionModule: LiveHypothesisDecision
  });
  assert.ok(lifecycleHypothesisSet,
    'the maintained mechanics provider consumes the Native-issued lifecycle candidate');
  assert.equal(lifecycleHypothesisSet.coverage.hypothesisGroupCount, 1);
  assert.equal(lifecycleHypothesisSet.coverage.generatedScenarioCount, 2);
  assert.equal(lifecycleHypothesisSet.coverage.probabilitiesAssigned, false);
  // Trusted token policy is resolved only from the scenario object created by
  // LiveHypothesisDecision during the maintained Strategy consumer path. The
  // mechanics provider's raw scenarios are inputs, not scorer-issued authority.
  const lifecyclePolicies = [];
  const lifecycleResolverBalances = [];
  const lifecycleConsumerResult = StrategicHypothesisPolicyConsumer.scoreStrategicMovesAcrossMechanicsHypotheses({
    hypothesisSet: lifecycleHypothesisSet,
    actorId: lifecycleBridge.actorId,
    // Preserve the empty array's Native-issued non-enumerable decision sidecar;
    // a fresh [] would discard the exact same-response issuer binding.
    legalActions: lifecycleLegal,
    candidateSetProvider({ scenario, baselineLegalActions, tokenTransitionPolicy }) {
      // The callback receives the consumer-issued branded scenario, unlike the
      // raw mechanics-builder scenarios. Resolve only at this boundary and
      // verify the scorer's callback policy is the same trusted capability.
      const resolvedPolicy =
        LiveHypothesisDecision.resolveTrustedHypothesisScenarioTokenTransitionPolicy(scenario);
      assert.deepEqual(resolvedPolicy, tokenTransitionPolicy ?? null);
      const trace = scenario.hypothesisTrace.find(row =>
        row.engineAssumptions && row.engineAssumptions.tokenTransitionPolicy);
      if (trace) {
        assert.equal(trace.engineAssumptions.tokenTransitionPolicy.candidateKind, 'token_lifecycle_unresolved');
        assert.deepEqual(trace.engineAssumptions.tokenTransitionPolicy.lifecycleFieldNames, ['free_token_proc']);
        assert.deepEqual(trace.engineAssumptions.tokenTransitionPolicy, resolvedPolicy,
          'the trusted callback policy is the policy carried by this scorer-issued scenario trace');
        lifecyclePolicies.push(resolvedPolicy);
      } else {
        assert.equal(resolvedPolicy, null,
          'the baseline consumer-issued scenario has no token lifecycle policy');
      }
      assert.equal(baselineLegalActions.length, 0,
        'hypothesis-only lifecycle candidates are not ordinary source-legal actions');
      return { legalActions: [lifecycleCandidate], complete: true };
    },
    policyOptions: {
      actionResolvers: {
        Revive({ state, actor }) {
          lifecycleResolverBalances.push(actor.tokens);
          return { afterState: structuredClone(state), events: [], uncertainty: [] };
        }
      }
    }
  });
  const lifecycleProcPolicy = lifecyclePolicies.find(policy => policy?.costMode === 'free_proc');
  assert.ok(lifecycleProcPolicy);
  assert.equal(lifecycleProcPolicy.hypothesisOnlyCandidate, true);
  assert.equal(lifecycleProcPolicy.nativeDecisionKey, lifecycleMetadata.decisionKey);
  assert.equal(lifecycleProcPolicy.actorId, lifecycleBridge.actorId);
  assert.equal(lifecycleProcPolicy.canonicalCost, 10);
  assert.equal(lifecycleProcPolicy.candidateKind, 'token_lifecycle_unresolved');
  assert.deepEqual(lifecycleProcPolicy.lifecycleFieldNames, ['free_token_proc']);
  assert.equal(lifecycleProcPolicy.costPhase, 'before_action');
  assert.equal(lifecycleProcPolicy.gainMode, 'none');
  assert.equal(lifecyclePolicies.filter(policy => policy?.hypothesisOnlyCandidate === true).length, 1);
  assert.equal(lifecycleConsumerResult.worldPolicyEvaluations.length, 2);
  assert.deepEqual(lifecycleConsumerResult.worldPolicyEvaluations.map(row => row.status), ['scored', 'scored']);
  assert.deepEqual(lifecycleResolverBalances.slice().sort((a, b) => a - b), [30, 40],
    'the maintained StrategyPolicy/Engine resolver applies paid settlement in baseline and no-debit settlement only in the free-proc hypothesis world');

  // A lifecycle field on a zero-token-cost action cannot produce a distinct
  // token-ledger world. Keep that action in the ordinary legal array; do not
  // withhold it as a hypothesis-only candidate that the mechanics runner will
  // skip because both canonical cost and gain are zero.
  const zeroCostPayload = battlePayload('Slash', 0);
  zeroCostPayload.me.skills[0].free_token_proc = false;
  // Native preflight owns the full combatant token/resource ledger, even for
  // the unrelated opponent row. Keep this fixture source-complete so the test
  // reaches the zero-cost lifecycle decision rather than failing earlier on
  // unrelated missing roster state.
  const zeroCostEnemy = zeroCostPayload.teams.enemy.players_by_num['1'];
  zeroCostEnemy.tokens = 20;
  zeroCostEnemy.tokens_max = 40;
  zeroCostEnemy.advanced_resource = 0;
  zeroCostEnemy.advanced_resource_max = 100;
  zeroCostEnemy.advanced_resource_name = 'Rage';
  // R182's exact Slash resource-readiness pair is five-versus-five scoped.
  // Construct every participant from these same-response row shapes so R244
  // derives mode:'team' from the roster itself; do not use UI mode diagnostics.
  for (let slot = 2; slot <= 5; slot += 1) {
    const ally = JSON.parse(JSON.stringify(zeroCostPayload.teams.ally.players_by_num['1']));
    ally.key = 'ally:' + slot;
    ally.user_id = 'ally-user-' + slot;
    ally.username = 'Ally ' + slot;
    zeroCostPayload.teams.ally.players_by_num[String(slot)] = ally;
    const enemy = JSON.parse(JSON.stringify(zeroCostEnemy));
    enemy.key = 'enemy:' + slot;
    enemy.user_id = 'enemy-user-' + slot;
    enemy.username = 'Enemy ' + slot;
    zeroCostPayload.teams.enemy.players_by_num[String(slot)] = enemy;
  }
  for (const side of ['ally', 'enemy']) {
    const rows = Object.values(zeroCostPayload.teams[side].players_by_num);
    for (const unit of rows) {
      unit.tokens = unit.tokens ?? 20;
      unit.tokens_max = unit.tokens_max ?? 40;
      unit.advanced_resource = 0;
      unit.advanced_resource_max = 100;
      unit.advanced_resource_name = 'Rage';
      unit.shield = unit.shield ?? 0;
      unit.chaosMarks = 0;
      unit.stunTurns = 0;
      unit.burnTurns = 0;
      unit.burnDamagePenaltyActive = false;
      unit.burnActionPending = false;
    }
  }
  const zeroCostNormalized = gameClientState.normalizeGameClientBattleState(zeroCostPayload, {
    pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const zeroCostBridge = gameClientState.buildGameClientNativeEngineInput({
    payload: zeroCostPayload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  assert.equal(zeroCostBridge.context.mode, 'team',
    'R244 must derive the 5v5 resource scope from the complete same-response roster');
  const zeroCostDescriptorBinding = R420.createCurrentViewerSkillDescriptorBinding({
    matchId: zeroCostNormalized.match.matchId,
    lastLogId: zeroCostNormalized.stream.lastLogId,
    turnNo: zeroCostNormalized.match.turnNo,
    actorBattleKey: zeroCostNormalized.turn.key,
    viewerUserId: zeroCostNormalized.me.userId,
    viewerSide: zeroCostNormalized.turn.side,
    pageUserId: 'u-1',
    pageUserIdType: zeroCostNormalized.decision.pageUserIdType,
    skills: zeroCostPayload.me.skills.map((skill, index) => ({
      id: skill.id,
      name: skill.name,
      targetType: skill.target,
      tokenCost: null,
      resourceCost: null,
      requiresFullResource: false,
      descriptorMetadata: R420.normalizeDescriptorMetadata(skill, index)
    }))
  });
  const zeroCostProvider = CurrentViewerNativeLegalActionProvider.createCurrentViewerNativeLegalActionProvider();
  const zeroCostContext = {
    ...zeroCostBridge.context,
    rootConstruction: {
      matchId: zeroCostNormalized.match.matchId,
      lastLogId: zeroCostNormalized.stream.lastLogId,
      turnNo: zeroCostNormalized.match.turnNo,
      actorBattleKey: zeroCostNormalized.turn.key,
      viewerUserId: zeroCostNormalized.me.userId,
      viewerSide: zeroCostNormalized.turn.side
    },
    currentViewerSkillDescriptorBinding: zeroCostDescriptorBinding,
    gameClientState: zeroCostPayload,
    gameClientNormalizedState: zeroCostNormalized,
    gameClientNativeIdToBattleKey: zeroCostBridge.nativeIdToBattleKey,
    gameClientBattleSide: 'ally',
    gameClientActorBattleKey: zeroCostBridge.actorBattleKey,
    gameClientActorId: zeroCostBridge.actorId,
    gameClientActorUserId: 'u-1',
    gameClientPageUserId: 'u-1'
  };
  const zeroCostLegal = zeroCostProvider(zeroCostBridge.roster, zeroCostBridge.actorId, zeroCostContext);
  assert.equal(zeroCostLegal.length, 5,
    'a free-proc field on a canonical zero-cost Slash must leave all five team targets in the ordinary legal set');
  for (let index = 0; index < zeroCostLegal.length; index += 1) {
    const action = zeroCostLegal[index];
    assert.equal(action.tokenTransition.cost, 0);
    assert.equal(action.tokenTransition.gain, 0);
    assert.equal(action.legalityEvidence.tokenLifecycleObservation.status, 'observed_unmodeled');
    assert.equal(Object.hasOwn(action.legalityEvidence, 'hypothesisOnlyTokenCandidateKind'), false);
  }
  assert.equal(zeroCostLegal._nativeDecisionMetadata.hypothesisOnlyTokenCandidates.length, 0);
  const zeroCostDisposition = zeroCostLegal._nativeDecisionMetadata.skillDispositionReport
    .find(row => row.skillName === 'Slash');
  assert.equal(zeroCostDisposition?.status, 'legal_candidates');
  assert.equal(zeroCostDisposition?.legalActionCount, 5);

  function assertR244FrostfireVariant(variant, configureRow, expectedState) {
      const variantPayload = structuredClone(payload);
      const variantRecipientRow = variantPayload.teams.ally.players_by_num['2'];
      configureRow(variantRecipientRow);
      const variantNormalized = gameClientState.normalizeGameClientBattleState(variantPayload, {
        pageUserId: 'u-1',
        myBattleSide: 'ally'
      });
      const variantBridge = gameClientState.buildGameClientNativeEngineInput({
        payload: variantPayload,
        pageUserId: 'u-1',
        myBattleSide: 'ally'
      });
      const variantRecipient = variantBridge.roster.find(unit => unit.id === 'game-client:ally:2');
      assert.equal(variantRecipient.frostfireEffectsFieldState, expectedState);
      assert.equal(Object.hasOwn(variantRecipient, 'frostfireEffects'), false);
      assert.equal(Object.hasOwn(variantRecipient.sourceFieldStates, 'frostfireEffects'), false,
        'Frostfire stays outside the strict Stun/Burn sourceFieldStates map');
  
      const variantDescriptorBinding = R420.createCurrentViewerSkillDescriptorBinding({
        matchId: variantNormalized.match.matchId,
        lastLogId: variantNormalized.stream.lastLogId,
        turnNo: variantNormalized.match.turnNo,
        actorBattleKey: variantNormalized.turn.key,
        viewerUserId: variantNormalized.me.userId,
        viewerSide: variantNormalized.turn.side,
        pageUserId: 'u-1',
        pageUserIdType: variantNormalized.decision.pageUserIdType,
        skills: variantPayload.me.skills.map((skill, index) => ({
          id: skill.id,
          name: skill.name,
          targetType: skill.target,
          tokenCost: null,
          resourceCost: null,
          requiresFullResource: false,
          descriptorMetadata: R420.normalizeDescriptorMetadata(skill, index)
        }))
      });
      const variantProvider = CurrentViewerNativeLegalActionProvider.createCurrentViewerNativeLegalActionProvider();
      const variantContext = {
        ...context,
        rootConstruction: {
          matchId: variantNormalized.match.matchId,
          lastLogId: variantNormalized.stream.lastLogId,
          turnNo: variantNormalized.match.turnNo,
          actorBattleKey: variantNormalized.turn.key,
          viewerUserId: variantNormalized.me.userId,
          viewerSide: variantNormalized.turn.side
        },
        currentViewerSkillDescriptorBinding: variantDescriptorBinding,
        gameClientState: variantPayload,
        gameClientNormalizedState: variantNormalized,
        gameClientNativeIdToBattleKey: variantBridge.nativeIdToBattleKey,
        gameClientActorBattleKey: variantBridge.actorBattleKey,
        gameClientActorId: variantBridge.actorId
      };
      const variantLegal = variantProvider(variantBridge.roster, variantBridge.actorId, variantContext);
      assert.equal(variantLegal.length, 1,
        'the same source-backed Revive candidate remains admissible for each Frostfire state');
      const variantResult = NativeTransition.createNativeActionTransition()(
        variantBridge.roster, variantLegal[0], {
          rng: new RandomStream(1801),
          eventKey: 'r244-revive-frostfire-' + variant
        }
      );
      assert.equal(variantResult.events[0].skill, 'Revive',
        'maintained NativeTransition consumes the R244 roster without widening sourceFieldStates');
    }
  
    assertR244FrostfireVariant('present', row => {
      row.frostfireEffects = [{
        remainingDamage: 20, totalDamage: 20, turns: 2, turnsRemaining: 2
      }];
    }, 'nonempty_array');
  
    let frostfireGetterCalls = 0;
    assertR244FrostfireVariant('accessor', row => {
      Object.defineProperty(row, 'frostfireEffects', {
        enumerable: true,
        configurable: true,
        get() {
          frostfireGetterCalls += 1;
          throw new Error('Frostfire source accessor must not be invoked');
        }
      });
    }, 'accessor');
    assert.equal(frostfireGetterCalls, 0,
      'accessor knownness stays diagnostic and never executes the caller getter');


  // The Engine must revalidate the exact token-readiness receipt that admitted
  // this same-response candidate. Balance, skill cost, post-cost balance and
  // the canonical evidence pair are separate invariants; none can be edited
  // without invalidating the candidate before the resolver or token debit.
  const readinessTamperCases = [
    {
      label: 'stale decision-time token balance',
      field: 'readiness.currentTokens',
      mutate(readiness) { readiness.currentTokens -= 1; }
    },
    {
      label: 'stale required skill cost',
      field: 'readiness.requiredTokens',
      mutate(readiness) { readiness.requiredTokens += 1; }
    },
    {
      label: 'stale post-cost token balance',
      field: 'readiness.remainingAfterCost',
      mutate(readiness) { readiness.remainingAfterCost += 1; }
    },
    {
      label: 'altered canonical cost evidence tuple',
      field: 'readiness.evidence',
      mutate(readiness) { readiness.evidence[1] = 'untrusted/cost-reference.json'; }
    }
  ];
  for (const testCase of readinessTamperCases) {
    const beforeRejectedReadiness = snapshotOwnDescriptorGraph(bridge.roster);
    const alteredCandidate = structuredClone(candidate);
    testCase.mutate(alteredCandidate.legalityEvidence.tokenCost.readiness);
    assert.throws(() => NativeTransition.createNativeActionTransition()(
      bridge.roster,
      alteredCandidate,
      { rng: new RandomStream(1800), eventKey: 'r244-revive-' + testCase.field }
    ), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
      && error.field === testCase.field,
    'Native execution must reject ' + testCase.label);
    assert.deepEqual(snapshotOwnDescriptorGraph(bridge.roster), beforeRejectedReadiness,
      testCase.label + ': rejected decision-time readiness must leave the caller-owned roster unchanged');
  }

  // The generic Native contract deliberately supports simulator-only
  // gains and after-action debits. A current-viewer R244 candidate must retain
  // the narrower source-bound envelope that actually admitted it; changing
  // these ledger fields after admission must fail before any resolver runs.
  const sourceSettlementTamperCases = [
    {
      label: 'invented current-viewer token gain',
      field: 'tokenTransition.gain',
      expectedReason: 'unsupported_current_viewer_gain',
      mutate(action) { action.tokenTransition.gain = 1; }
    },
    {
      label: 'changed current-viewer cost phase',
      field: 'tokenTransition.costPhase',
      expectedReason: 'unsupported_current_viewer_cost_phase',
      mutate(action) { action.tokenTransition.costPhase = 'after_action'; }
    },
    {
      label: 'changed current-viewer gain phase',
      field: 'tokenTransition.gainPhase',
      expectedReason: 'unsupported_current_viewer_gain_phase',
      mutate(action) { action.tokenTransition.gainPhase = 'before_action'; }
    },
    {
      label: 'changed current-viewer alive-gated gain metadata',
      field: 'tokenTransition.gainOnlyIfActorAlive',
      expectedReason: 'unsupported_current_viewer_alive_gate',
      mutate(action) { action.tokenTransition.gainOnlyIfActorAlive = false; }
    }
  ];
  for (const testCase of sourceSettlementTamperCases) {
    const beforeRejectedLedger = snapshotOwnDescriptorGraph(bridge.roster);
    const alteredCandidate = structuredClone(candidate);
    testCase.mutate(alteredCandidate);
    let resolverCalls = 0;
    const sourceBoundTransition = NativeTransition.createNativeActionTransition({
      actionResolvers: {
        Revive() {
          resolverCalls += 1;
          throw new Error('source-bound settlement tampering must fail before the resolver');
        }
      }
    });
    if (testCase.field === 'tokenTransition.gainPhase') {
      // The generic Native parser rejects a non-after_action gain phase before
      // reaching the narrower R244 readiness validator. Assert that public
      // path is still fail-closed, then invoke the shared validator directly
      // with its documented reduced execution-ledger input to cover the
      // R244-specific guard and diagnostic itself.
      assert.throws(() => sourceBoundTransition(
        bridge.roster,
        alteredCandidate,
        { rng: new RandomStream(1800), eventKey: 'r244-revive-' + testCase.field }
      ), error => error instanceof TypeError
        && /tokenTransition\.gainPhase must be after_action/.test(error.message),
      'Native execution must reject ' + testCase.label + ' in the generic transition parser');
      const currentActor = bridge.roster.find(unit => String(unit.id) === String(alteredCandidate.actorId));
      assert.ok(currentActor, 'the source-bound candidate actor must still exist');
      const before = currentActor.tokens;
      const cost = alteredCandidate.tokenTransition.cost;
      assert.throws(() => NativeTokenTransitionContract.validateNativeTokenReadinessEvidence({
        action: alteredCandidate,
        transition: {
          before,
          cost,
          afterCost: before - cost,
          gain: alteredCandidate.tokenTransition.gain,
          max: alteredCandidate.tokenTransition.max,
          costPhase: alteredCandidate.tokenTransition.costPhase,
          gainPhase: alteredCandidate.tokenTransition.gainPhase,
          gainOnlyIfActorAlive: alteredCandidate.tokenTransition.gainOnlyIfActorAlive
        }
      }), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
        && error.field === testCase.field
        && error.reason === testCase.expectedReason,
      'R244 readiness validator must reject ' + testCase.label);
    } else {
      assert.throws(() => sourceBoundTransition(
        bridge.roster,
        alteredCandidate,
        { rng: new RandomStream(1800), eventKey: 'r244-revive-' + testCase.field }
      ), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
        && error.field === testCase.field
        && error.reason === testCase.expectedReason,
      'Native execution must reject ' + testCase.label);
    }
    assert.equal(resolverCalls, 0,
      testCase.label + ': the resolver must not run after the R244 ledger invariant fails');
    assert.deepEqual(snapshotOwnDescriptorGraph(bridge.roster), beforeRejectedLedger,
      testCase.label + ': rejection must leave the caller-owned token/resource/combat ledger unchanged');
  }

  const missingDecisionBindingFieldCases = [
    {
      field: 'runtimeDecisionBinding.decisionKey',
      reason: 'missing_own_data',
      mutate(binding) { delete binding.decisionKey; }
    },
    {
      field: 'runtimeDecisionBinding.decisionStateSha256',
      reason: 'missing_own_data',
      mutate(binding) { delete binding.decisionStateSha256; }
    },
    {
      field: 'runtimeDecisionBinding.invocation',
      reason: 'missing_own_data',
      mutate(binding) { delete binding.invocation; }
    },
    {
      field: 'runtimeDecisionBinding.providerId',
      reason: 'missing_own_data',
      mutate(binding) { delete binding.providerId; }
    },
    {
      field: 'runtimeDecisionBinding.providerConfigSha256',
      reason: 'missing_own_data',
      mutate(binding) { delete binding.providerConfigSha256; }
    }
  ];
  for (const testCase of missingDecisionBindingFieldCases) {
    const alteredCandidate = structuredClone(candidate);
    testCase.mutate(alteredCandidate.legalityEvidence.runtimeDecisionBinding);
    const beforeRejectedBinding = snapshotOwnDescriptorGraph(bridge.roster);
    assert.throws(() => NativeTransition.createNativeActionTransition()(
      bridge.roster,
      alteredCandidate,
      { rng: new RandomStream(1800), eventKey: 'r244-revive-missing-' + testCase.field }
    ), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
      && error.field === testCase.field
      && error.reason === testCase.reason,
    'Native execution must reject a missing Engine decision binding field: ' + testCase.field);
    assert.deepEqual(snapshotOwnDescriptorGraph(bridge.roster), beforeRejectedBinding,
      'missing decision binding fields must be rejected before Native mutation: ' + testCase.field);
  }

  const decisionBindingTamperCases = [
    {
      field: 'runtimeDecisionBinding.decisionKey',
      reason: 'missing_or_invalid',
      mutate(binding) { binding.decisionKey = '   '; }
    },
    {
      field: 'runtimeDecisionBinding.providerId',
      reason: 'missing_or_invalid',
      mutate(binding) { binding.providerId = '   '; }
    },
    {
      field: 'runtimeDecisionBinding.decisionStateSha256',
      reason: 'not_sha256_hex',
      mutate(binding) { binding.decisionStateSha256 = 'not-a-digest'; }
    },
    {
      field: 'runtimeDecisionBinding.invocation',
      reason: 'not_positive_safe_integer',
      mutate(binding) { binding.invocation = 0; }
    },
    {
      field: 'runtimeDecisionBinding.decisionKey',
      reason: 'actor_identity_mismatch',
      mutate(binding) { binding.invocation += 1; }
    },
    {
      field: 'runtimeDecisionBinding.providerConfigSha256',
      reason: 'not_sha256_hex',
      mutate(binding) { binding.providerConfigSha256 = 'not-a-digest'; }
    }
  ];
  for (const testCase of decisionBindingTamperCases) {
    const alteredCandidate = structuredClone(candidate);
    testCase.mutate(alteredCandidate.legalityEvidence.runtimeDecisionBinding);
    const beforeRejectedBinding = snapshotOwnDescriptorGraph(bridge.roster);
    assert.throws(() => NativeTransition.createNativeActionTransition()(
      bridge.roster,
      alteredCandidate,
      { rng: new RandomStream(1800), eventKey: 'r244-revive-' + testCase.field }
    ), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
      && error.field === testCase.field
      && error.reason === testCase.reason,
    'Native execution must reject a stripped or malformed Engine decision binding field: ' + testCase.field);
    assert.deepEqual(snapshotOwnDescriptorGraph(bridge.roster), beforeRejectedBinding,
      'rejected decision binding must leave the caller-owned roster unchanged: ' + testCase.field);
  }

  for (const partialBindingCase of ['missingDecisionBinding', 'missingCurrentViewerIdentity']) {
    const partialCandidate = structuredClone(candidate);
    if (partialBindingCase === 'missingDecisionBinding') {
      delete partialCandidate.legalityEvidence.runtimeDecisionBinding;
    } else {
      delete partialCandidate.legalityEvidence.currentViewerSkillDescriptor.identity;
    }
    const partialBefore = snapshotOwnDescriptorGraph(bridge.roster);
    assert.throws(() => NativeTransition.createNativeActionTransition()(
      bridge.roster,
      partialCandidate,
      { rng: new RandomStream(1800), eventKey: 'r244-revive-partial-binding-' + partialBindingCase }
    ), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
      && error.field === 'decisionSourceBinding'
      && error.reason === 'partial_current_viewer_binding',
    'Native execution must reject a partial R244 decision/descriptor identity pair: ' + partialBindingCase);
    assert.deepEqual(snapshotOwnDescriptorGraph(bridge.roster), partialBefore,
      'a partial R244 binding must be rejected before token or recipient state mutates');
  }

  assert.ok(candidate.currentViewerSkillDescriptor?.identity,
    'the maintained R244 candidate retains its top-level descriptor identity alongside the legality-evidence summary');
  const topLevelDecisionSourceCases = [
    {
      label: 'entire legality evidence removed',
      reason: 'partial_current_viewer_binding',
      mutate(action) { delete action.legalityEvidence; }
    },
    {
      label: 'nested binding and identity removed',
      reason: 'partial_current_viewer_binding',
      mutate(action) {
        delete action.legalityEvidence.runtimeDecisionBinding;
        delete action.legalityEvidence.currentViewerSkillDescriptor.identity;
      }
    },
    {
      label: 'top-level identity disagrees with nested decision',
      reason: 'current_viewer_identity_mismatch',
      mutate(action) {
        action.currentViewerSkillDescriptor.identity.matchId = 'another-match';
      }
    }
  ];
  for (const testCase of topLevelDecisionSourceCases) {
    const alteredCandidate = structuredClone(candidate);
    testCase.mutate(alteredCandidate);
    const beforeRejectedTopLevelBinding = snapshotOwnDescriptorGraph(bridge.roster);
    assert.throws(() => NativeTransition.createNativeActionTransition()(
      bridge.roster,
      alteredCandidate,
      { rng: new RandomStream(1800), eventKey: 'r244-revive-top-level-' + testCase.label }
    ), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
      && error.field === 'decisionSourceBinding'
      && error.reason === testCase.reason,
    'Native execution must not downgrade or split top-level current-viewer provenance: ' + testCase.label);
    assert.deepEqual(snapshotOwnDescriptorGraph(bridge.roster), beforeRejectedTopLevelBinding,
      'top-level decision-source tampering must reject before the caller-owned roster mutates: ' + testCase.label);
  }

  const result = NativeTransition.createNativeActionTransition()(
    bridge.roster,
    candidate,
    {
      rng: new RandomStream(1801),
      eventKey: 'r244-revive-token-settlement-provenance'
    }
  );
  const event = result.events[0];
  const afterActor = result.afterState.find(unit => unit.id === bridge.actorId);
  const afterRecipient = result.afterState.find(unit => unit.id === recipient.id);
  assert.equal(afterActor.tokens, 30,
    'the source-admitted 10-token Revive debit settles exactly once');
  assert.equal(afterRecipient.alive, true,
    'the same candidate is executed by the maintained Revive resolver');
  assert.equal(event.actorId, candidate.actorId,
    'the emitted settlement event retains the candidate actor identity');
  assert.equal(event.targetId, candidate.targetId,
    'the emitted settlement event retains the selected recipient identity');
  assert.equal(event.skill, candidate.skill.name);
  assert.equal(event.tokenSettlement.schema, 'veyra.native_token_settlement.v2');
  const decisionSourceBinding = event.tokenSettlement.provenance.decisionSourceBinding;
  const currentViewerIdentity = candidate.legalityEvidence.currentViewerSkillDescriptor.identity;
  assert.equal(decisionSourceBinding.schema, 'veyra.native_token_settlement_source_binding.v1');
  assert.deepEqual(decisionSourceBinding.runtimeDecisionBinding,
    candidate.legalityEvidence.runtimeDecisionBinding,
    'the settlement event must retain the Engine-issued decision binding');
  assert.deepEqual(decisionSourceBinding.currentViewerDecisionIdentity, {
    matchId: currentViewerIdentity.matchId,
    lastLogId: currentViewerIdentity.lastLogId,
    turnNo: currentViewerIdentity.turnNo,
    actorBattleKey: currentViewerIdentity.actorBattleKey,
    viewerSide: currentViewerIdentity.viewerSide
  }, 'the settlement event must retain the same match/cursor/turn/actor source identity without copying account IDs');
  assert.deepEqual(decisionSourceBinding.tokenReadiness,
    candidate.legalityEvidence.tokenCost.readiness,
    'the settlement event must retain the exact affordability preflight that admitted this candidate');
  assert.equal(decisionSourceBinding.tokenReadiness.currentTokens, event.tokenSettlement.before);
  assert.equal(decisionSourceBinding.tokenReadiness.requiredTokens, event.tokenSettlement.cost);
  assert.equal(decisionSourceBinding.tokenReadiness.remainingAfterCost, event.tokenSettlement.afterCost);
  assert.deepEqual({
    before: event.tokenSettlement.before,
    cost: event.tokenSettlement.cost,
    costPhase: event.tokenSettlement.costPhase,
    declaredGain: event.tokenSettlement.declaredGain,
    requestedGain: event.tokenSettlement.requestedGain,
    appliedGain: event.tokenSettlement.appliedGain,
    after: event.tokenSettlement.after,
    max: event.tokenSettlement.max,
    costRuleSource: event.tokenSettlement.provenance.costRuleSource,
    costRuleAuthority: event.tokenSettlement.provenance.costRuleAuthority,
    currentViewerCostFieldPresent: event.tokenSettlement.provenance.currentViewerCostFieldPresent,
    currentViewerTokenDescriptorObservations:
      event.tokenSettlement.provenance.currentViewerTokenDescriptorObservations
  }, {
    before: 40,
    cost: 10,
    costPhase: 'before_action',
    declaredGain: 0,
    requestedGain: 0,
    appliedGain: 0,
    after: 30,
    max: 40,
    costRuleSource: 'data/skill_book.json',
    costRuleAuthority: 'canonical_fixed_game_rule',
    currentViewerCostFieldPresent: true,
    currentViewerTokenDescriptorObservations: {
      schema: 'veyra.current_viewer_token_descriptor_observations.v1',
      descriptorSchema: 'rich_base',
      fields: [
        {
          field: 'cost',
          sourcePresent: true,
          rawOwnPropertyPresent: true,
          rawOwnDataPresent: true,
          sourcePresenceMatchesSnapshot: true,
          valueType: 'number',
          value: 10
        },
        {
          field: 'cost_base',
          sourcePresent: true,
          rawOwnPropertyPresent: true,
          rawOwnDataPresent: true,
          sourcePresenceMatchesSnapshot: true,
          valueType: 'number',
          value: 6
        },
        {
          field: 'cost_scaled',
          sourcePresent: true,
          rawOwnPropertyPresent: true,
          rawOwnDataPresent: true,
          sourcePresenceMatchesSnapshot: true,
          valueType: 'number',
          value: 10
        },
        {
          field: 'cost_multiplier',
          sourcePresent: true,
          rawOwnPropertyPresent: true,
          rawOwnDataPresent: true,
          sourcePresenceMatchesSnapshot: true,
          valueType: 'number',
          value: 1
        },
        {
          field: 'free_token_chance',
          sourcePresent: false,
          rawOwnPropertyPresent: false,
          rawOwnDataPresent: false,
          sourcePresenceMatchesSnapshot: true,
          valueType: 'absent',
          value: null
        },
        {
          field: 'free_token_chance_mode',
          sourcePresent: false,
          rawOwnPropertyPresent: false,
          rawOwnDataPresent: false,
          sourcePresenceMatchesSnapshot: true,
          valueType: 'absent',
          value: null
        }
      ]
    }
  }, 'the real legal candidate provenance and exact token delta reach the default Native outcome event');

  // The counterfactual runner uses its own bounded simulator schema, not
  // the R244 transport/provenance record. Rebuild a detached simulator row
  // with the Engine constructor, retaining observed Revive, HP, shield,
  // resource and token inputs. Neutral combat channels are fixture-only:
  // Revive does not consume them, and no live profile is inferred here.
  const counterfactualRoster = bridge.roster.map(unit => api.effects.makeCombatant({
    id: unit.id,
    side: unit.side,
    class: unit.class,
    position: unit.position,
    hp: unit.hp,
    maxHP: unit.maxHP,
    shield: unit.shield,
    resource: unit.resource,
    resourceMax: unit.resourceMax,
    advancedResourceName: unit.advancedResourceName,
    tokens: unit.tokens,
    tokensMax: unit.tokensMax,
    reviveShieldAmount: unit.reviveShieldAmount ?? 0,
    reviveShieldTurns: unit.reviveShieldTurns ?? 0,
    chaosMarks: unit.chaosMarks ?? 0,
    stunTurns: unit.stunTurns ?? 0,
    burnTurns: unit.burnTurns ?? 0,
    burnDamagePenaltyActive: unit.burnDamagePenaltyActive ?? false,
    burnActionPending: unit.burnActionPending ?? false,
    poisonTurns: unit.poisonTurns ?? 0,
    poisoned: unit.poisoned ?? false,
    bleedStacks: unit.bleedStacks ?? 0,
    bleedTurns: unit.bleedTurns ?? 0,
    attackCore: 0,
    attackEquipment: 0,
    petAttackContribution: 0,
    defenseCore: 0,
    defenseEquipment: 0,
    petDefenseContribution: 0,
    petDefenseRaw: 0,
    critChance: 0,
    critMultiplier: 1,
    armorPenBuff: 0,
    retaliationCritChance: 0,
    retaliationCritMultiplier: 1,
    evadeChance: 0
  }));
  const counterfactualTrace = [];
  const counterfactualResult = StrategicCounterfactualRunner.resolveAction(
    counterfactualRoster,
    { ...candidate, skill: candidate.skill.name },
    'r244-revive-token-settlement-counterfactual',
    counterfactualTrace
  );
  assert.equal(counterfactualTrace.length, 1);
  const tracedEvent = counterfactualResult.event;
  assert.deepEqual(tracedEvent.tokenSettlement, event.tokenSettlement,
    'the paired counterfactual runner must carry the exact Native settlement record');
  assert.equal(tracedEvent.tokenTransition.cost, event.tokenSettlement.cost);
  assert.equal(tracedEvent.tokenTransition.requestedGain, event.tokenSettlement.declaredGain,
    'the legacy summary alias retains its declared-gain semantics');
  assert.equal(tracedEvent.tokenTransition.eligibleGain, event.tokenSettlement.requestedGain,
    'the counterfactual summary exposes the post-gate eligible gain separately');
  assert.equal(tracedEvent.tokenTransition.settlementSchema, 'veyra.native_token_settlement.v2');
  assert.deepEqual(tracedEvent.tokenTransition.provenance, event.tokenSettlement.provenance,
    'settlement provenance survives the strategic counterfactual trace boundary');
  assert.equal(counterfactualResult.afterState.find(unit => unit.id === bridge.actorId).tokens, 30);
}

// R182's supported Fireball pair is already represented by the canonical
// current-viewer pipeline, but it must be proven through Native settlement too:
// the same response admits the cost-6 candidate, Native debits it exactly once,
// and the resource transition remains the captured 5v5 +25 grant.
{
  const payload = {
    ok: true,
    season_match: { id: 7002 },
    match_id: 7002,
    match: { match_id: 7002, turn_no: 7, ended: false },
    me: {
      user_id: 'fireball-viewer',
      in_match: true,
      alive: true,
      tokens: 40,
      advanced_resource: 0,
      advanced_resource_max: 100,
      skills: [{
        id: 'live-fireball-token-settlement',
        name: 'Fireball',
        type: 'atk',
        target: 'enemy',
        cost: 6,
        resource_cost: 0,
        requires_full_resource: 0
      }]
    },
    turn: { user_id: 'fireball-viewer', side: 'ally', key: 'ally:1' },
    teams: { ally: { players_by_num: {} }, enemy: { players_by_num: {} } },
    last_log_id: 21,
    new_logs: []
  };

  for (let slot = 1; slot <= 5; slot += 1) {
    const actor = slot === 1;
    payload.teams.ally.players_by_num[String(slot)] = {
      key: 'ally:' + slot,
      ...(actor ? { user_id: 'fireball-viewer' } : {}),
      alive: true,
      hp: 100,
      hp_max: 100,
      shield: 0,
      attack_core_effective: 0,
      equipment_attack: 0,
      pet_attack_contribution: 0,
      defense_core_effective: 0,
      equipment_defense: 0,
      pet_defense_contribution: 0,
      pet_defense_raw_total: 0,
      role: actor ? 'Mage' : 'Paladin',
      advanced_class_name: actor ? 'Mage' : 'Paladin',
      tokens: actor ? 40 : 20,
      tokens_max: actor ? 40 : 40,
      advanced_resource: actor ? 0 : 25,
      advanced_resource_max: 100,
      advanced_resource_name: actor ? 'Arcane Charge' : 'Oath',
      stunTurns: 0,
      chaosMarks: 0,
      burnTurns: 0,
      burnDamagePenaltyActive: false,
      burnActionPending: false
    };
    payload.teams.enemy.players_by_num[String(slot)] = {
      key: 'enemy:' + slot,
      alive: true,
      hp: 100,
      hp_max: 100,
      shield: 0,
      attack_core_effective: 0,
      equipment_attack: 0,
      pet_attack_contribution: 0,
      defense_core_effective: 0,
      equipment_defense: 0,
      pet_defense_contribution: 0,
      pet_defense_raw_total: 0,
      role: 'Paladin',
      advanced_class_name: 'Paladin',
      tokens: 20,
      tokens_max: 40,
      advanced_resource: 25,
      advanced_resource_max: 100,
      advanced_resource_name: 'Oath',
      stunTurns: 0,
      chaosMarks: 0,
      burnTurns: 0,
      burnDamagePenaltyActive: false,
      burnActionPending: false
    };
  }

  const normalized = gameClientState.normalizeGameClientBattleState(payload, {
    pageUserId: 'fireball-viewer',
    myBattleSide: 'ally'
  });
  const bridge = gameClientState.buildGameClientNativeEngineInput({
    payload,
    pageUserId: 'fireball-viewer',
    myBattleSide: 'ally'
  });
  const actor = bridge.roster.find(unit => unit.id === bridge.actorId);
  assert.ok(actor, 'R244 must bind the current-viewer Fireball actor');
  assert.equal(actor.class, 'Mage');
  assert.equal(actor.tokens, 40);
  assert.equal(actor.tokensMax, 40);
  assert.equal(actor.resource, 0);
  assert.equal(actor.resourceMax, 100);
  assert.equal(actor.advancedResourceName, 'Arcane Charge');

  const descriptorBinding = R420.createCurrentViewerSkillDescriptorBinding({
    matchId: normalized.match.matchId,
    lastLogId: normalized.stream.lastLogId,
    turnNo: normalized.match.turnNo,
    actorBattleKey: normalized.turn.key,
    viewerUserId: normalized.me.userId,
    viewerSide: normalized.turn.side,
    pageUserId: 'fireball-viewer',
    pageUserIdType: normalized.decision.pageUserIdType,
    skills: normalized.me.skills
  });
  const provider = CurrentViewerNativeLegalActionProvider.createCurrentViewerNativeLegalActionProvider();
  const context = {
    ...(bridge.context || {}),
    rootConstruction: {
      matchId: normalized.match.matchId,
      lastLogId: normalized.stream.lastLogId,
      turnNo: normalized.match.turnNo,
      actorBattleKey: normalized.turn.key,
      viewerUserId: normalized.me.userId,
      viewerSide: normalized.turn.side
    },
    currentViewerSkillDescriptorBinding: descriptorBinding,
    gameClientState: payload,
    gameClientNormalizedState: normalized,
    gameClientNativeIdToBattleKey: bridge.nativeIdToBattleKey,
    gameClientBattleSide: 'ally',
    gameClientActorBattleKey: bridge.actorBattleKey,
    gameClientActorId: bridge.actorId,
    gameClientActorUserId: 'fireball-viewer',
    gameClientPageUserId: 'fireball-viewer',
    gameClientIsSoloBattle: false
  };

  const legal = provider(bridge.roster, bridge.actorId, context);
  assert.equal(legal.length, 5,
    'the live R244/R385/R423/R447 pipeline must issue all five same-response Fireball targets');
  assert.ok(legal.every(candidate => candidate.skill.name === 'Fireball'));
  assert.deepEqual(legal.map(candidate => candidate.targetId).sort(),
    bridge.roster.filter(unit => unit.side === 'enemy').map(unit => unit.id).sort());
  const candidate = legal.find(action => action.targetId === 'game-client:enemy:1') || legal[0];
  assert.equal(candidate.tokenTransition.cost, 6);
  assert.equal(candidate.tokenTransition.gain, 0);
  assert.equal(candidate.tokenTransition.max, 40);
  assert.equal(candidate.tokenTransition.costPhase, 'before_action');
  assert.equal(candidate.tokenTransition.gainPhase, 'after_action');
  assert.equal(candidate.tokenTransition.gainOnlyIfActorAlive, true);
  assert.deepEqual(candidate.resourceTransition, {
    gain: 25,
    max: 100,
    consumeAtMax: false,
    gainOnlyIfAlive: true
  });
  assert.equal(candidate.legalityEvidence.tokenCost.source, 'data/skill_book.json');
  assert.equal(candidate.legalityEvidence.tokenCost.authority, 'canonical_fixed_game_rule');
  assert.equal(candidate.legalityEvidence.currentViewerSkillDescriptor.sourceFieldsPresent.includes('cost'), true);

  // R244's bridge is a source-bound observation projection, not a completed
  // simulator combatant ledger. Build the explicit fixture-only Native rows
  // with the maintained constructor, keeping every observed actor/resource
  // value while letting the Engine own its empty shield/effect ledgers.
  const nativeRoster = bridge.roster.map(unit => api.effects.makeCombatant({
    id: unit.id,
    side: unit.side,
    class: unit.class,
    position: unit.position,
    hp: unit.hp,
    maxHP: unit.maxHP,
    shield: unit.shield,
    resource: unit.resource,
    resourceMax: unit.resourceMax,
    advancedResourceName: unit.advancedResourceName,
    tokens: unit.tokens,
    tokensMax: unit.tokensMax,
    reviveShieldAmount: unit.reviveShieldAmount ?? 0,
    reviveShieldTurns: unit.reviveShieldTurns ?? 0,
    chaosMarks: unit.chaosMarks ?? 0,
    stunTurns: unit.stunTurns ?? 0,
    burnTurns: unit.burnTurns ?? 0,
    burnDamagePenaltyActive: unit.burnDamagePenaltyActive ?? false,
    burnActionPending: unit.burnActionPending ?? false,
    attackCore: unit.attackCore ?? 0,
    attackEquipment: unit.attackEquipment ?? 0,
    petAttackContribution: unit.petAttackContribution ?? 0,
    defenseCore: unit.defenseCore ?? 0,
    defenseEquipment: unit.defenseEquipment ?? 0,
    petDefenseContribution: unit.petDefenseContribution ?? 0,
    petDefenseRaw: unit.petDefenseRaw ?? 0,
    critChance: 0,
    critMultiplier: 1,
    armorPenBuff: 0,
    retaliationCritChance: 0,
    retaliationCritMultiplier: 1,
    evadeChance: 0
  }));
  const beforeRoster = snapshotOwnDescriptorGraph(nativeRoster);
  const beforeDecisionRoster = snapshotOwnDescriptorGraph(bridge.roster);
  const result = NativeTransition.createNativeActionTransition()(
    nativeRoster,
    candidate,
    {
      rng: new RandomStream(18201),
      eventKey: 'r182-current-viewer-fireball-token-settlement'
    }
  );
  const event = result.events[0];
  const afterActor = result.afterState.find(unit => unit.id === bridge.actorId);
  assert.equal(afterActor.tokens, 34,
    'Native must debit the canonical six-token Fireball cost exactly once');
  assert.equal(afterActor.tokensMax, 40);
  assert.equal(afterActor.resource, 25,
    'the same supported 5v5 Fireball action applies the captured +25 resource transition');
  assert.equal(event.skill, 'Fireball');
  assert.equal(event.actorId, candidate.actorId);
  assert.equal(event.targetId, candidate.targetId);
  assert.deepEqual({
    before: event.tokenSettlement.before,
    cost: event.tokenSettlement.cost,
    costPhase: event.tokenSettlement.costPhase,
    declaredGain: event.tokenSettlement.declaredGain,
    appliedGain: event.tokenSettlement.appliedGain,
    afterCost: event.tokenSettlement.afterCost,
    after: event.tokenSettlement.after,
    max: event.tokenSettlement.max,
    costRuleSource: event.tokenSettlement.provenance.costRuleSource,
    costRuleAuthority: event.tokenSettlement.provenance.costRuleAuthority,
    currentViewerCostFieldPresent: event.tokenSettlement.provenance.currentViewerCostFieldPresent
  }, {
    before: 40,
    cost: 6,
    costPhase: 'before_action',
    declaredGain: 0,
    appliedGain: 0,
    afterCost: 34,
    after: 34,
    max: 40,
    costRuleSource: 'data/skill_book.json',
    costRuleAuthority: 'canonical_fixed_game_rule',
    currentViewerCostFieldPresent: true
  }, 'Native settlement must retain the exact source-bound Fireball cost and result');
  const readiness = event.tokenSettlement.provenance.decisionSourceBinding.tokenReadiness;
  assert.equal(readiness.currentTokens, 40);
  assert.equal(readiness.requiredTokens, 6);
  assert.equal(readiness.remainingAfterCost, 34);
  assert.equal(event.tokenSettlement.provenance.decisionSourceBinding.currentViewerDecisionIdentity.matchId,
    '7002', 'settlement provenance must remain bound to the same match response');
  const costObservation = event.tokenSettlement.provenance.currentViewerTokenDescriptorObservations.fields
    .find(field => field.field === 'cost');
  assert.equal(costObservation.sourcePresent, true);
  assert.equal(costObservation.rawOwnDataPresent, true);
  assert.equal(costObservation.value, 6);

  assert.notStrictEqual(result.afterState, nativeRoster,
    'Native execution returns a detached committed state');
  assert.deepEqual(
    snapshotOwnDescriptorGraph(nativeRoster),
    beforeRoster,
    'the Native input roster remains unchanged after detached execution'
  );
  assert.deepEqual(
    snapshotOwnDescriptorGraph(bridge.roster),
    beforeDecisionRoster,
    'the original R244 current-viewer decision input remains unchanged'
  );
}

(async () => {
  const livePayload = battlePayload('Slash', 5);
  livePayload.me.skills[0].advanced_effect_json = [{
    effect_id: 17,
    turns: 2,
    modifiers: [{ stat: 'attack', amount: 4 }]
  }];
  const responseBody = JSON.stringify(livePayload);
  let fetchCalls = 0;
  const transport = createGameClientActionTransport({
    fetchImpl: async (url, init) => {
      fetchCalls += 1;
      assert.equal(init.method, 'GET');
      assert.equal(new URL(url, 'https://veyra.test').searchParams.get('match_id'), '7001');
      return new Response(responseBody, {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    }
  });
  const parsedPayload = await transport.readBattleState(7001, 12);
  assert.equal(fetchCalls, 1, 'the maintained state transport performs one GET');
  assert.notStrictEqual(parsedPayload, livePayload,
    'Response.json() must return a parsed graph, not the caller-held fixture');
  const normalized = gameClientState.normalizeGameClientBattleState(parsedPayload, {
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  assert.deepEqual(
    normalized.me.skills[0].descriptorMetadata.advancedEffectJson,
    [{
      effect_id: 17,
      turns: 2,
      modifiers: [{ stat: 'attack', amount: 4 }]
    }],
    'the exact Response.json() result reaches R420 through the maintained R244 adapter'
  );
  assert.equal(
    Object.getPrototypeOf(parsedPayload.me.skills[0].advanced_effect_json),
    Array.prototype,
    'the production parser yields ordinary parsed arrays at the R420 input boundary'
  );
  console.log('R420 production-path contract passed: native Response.json() payload reaches the R244 adapter and descriptor snapshot unchanged.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

