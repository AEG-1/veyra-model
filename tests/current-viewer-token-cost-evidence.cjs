'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const path = require('node:path');

global.__require = id => require(path.join(__dirname, '..', id));

const gameClientState = require('../runtime/adapters/game_client_state_adapter.js');
const { createGameClientActionTransport } = require('../runtime/adapters/game_client_action_transport.js');
const R385 = require('../src/actions/native_availability_evidence_adapter.js');
const { getSkill } = require('../src/core/skill_rules.js');
const R420 = __require('src/actions/current_viewer_skill_descriptor_metadata.js');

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
        key: 'ally:1', user_id: 'u-1', alive: true, hp: 100, hp_max: 100,
        role: 'Warrior', advanced_class_name: 'Warrior', tokens: 40,
        tokens_max: 40, advanced_resource: 0, advanced_resource_max: 100,
        advanced_resource_name: 'Rage'
      } } },
      enemy: { players_by_num: { '1': {
        key: 'enemy:1', alive: true, hp: 100, hp_max: 100,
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
  return R385.assessSkillAvailabilityR385({
    roster: bridge.roster,
    actor,
    skill: getSkill(skillName),
    ...(currentViewerSkillDescriptor ? { currentViewerSkillDescriptor } : {}),
    context
  });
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

// Direct exported R385 callers without a catalog-supplied R420 snapshot
// must reuse the detached R244/R422 normalized skill snapshot. No raw me,
// me.skills array or skill-row property read may escape into page Proxies.
{
  const rawGetCalls = {
    meSkills: 0, arrayLength: 0, arrayIndex: 0, arrayFilter: 0,
    skillName: 0, skillId: 0, resourceCost: 0, fullResource: 0
  };
  const result = assess('Slash', 0, {
    useBoundDescriptorSnapshot: false,
    configureAfterBridge(descriptor, payload) {
      const skillRow = new Proxy(descriptor, {
        get(target, key, receiver) {
          if (key === 'name') rawGetCalls.skillName += 1;
          if (key === 'id') rawGetCalls.skillId += 1;
          if (key === 'resource_cost' || key === 'resCost') rawGetCalls.resourceCost += 1;
          if (key === 'requires_full_resource' || key === 'full') rawGetCalls.fullResource += 1;
          return Reflect.get(target, key, receiver);
        }
      });
      const skillsArray = new Proxy([skillRow], {
        get(target, key, receiver) {
          if (key === 'length') rawGetCalls.arrayLength += 1;
          if (key === '0') rawGetCalls.arrayIndex += 1;
          if (key === 'filter') rawGetCalls.arrayFilter += 1;
          return Reflect.get(target, key, receiver);
        }
      });
      const me = payload.me;
      Object.defineProperty(me, 'skills', {
        value: skillsArray, enumerable: true, configurable: true, writable: true
      });
      payload.me = new Proxy(me, {
        get(target, key, receiver) {
          if (key === 'skills') rawGetCalls.meSkills += 1;
          return Reflect.get(target, key, receiver);
        }
      });
    }
  });
  assert.equal(result.gates.resourceReadiness.status, 'not_applicable',
    'direct R385 compatibility must preserve the normalized same-response resource facts');
  assert.equal(result.gates.skillSpecificRestrictions.status, 'satisfied');
  assert.equal(result.status, 'available');
  assert.deepEqual(rawGetCalls, {
    meSkills: 0, arrayLength: 0, arrayIndex: 0, arrayFilter: 0,
    skillName: 0, skillId: 0, resourceCost: 0, fullResource: 0
  }, 'R385 compatibility must consume normalized R244/R422 data without raw page-object [[Get]] traps');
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

// R420 must refuse a same-text account identity when the underlying R244
// raw own-data viewer binding cannot be issued for mixed JavaScript types.
for (const fixture of [
  { label: 'string me.user_id vs numeric page ID', meUserId: '4401', pageUserId: 4401 },
  { label: 'numeric me.user_id vs string page ID', meUserId: 4401, pageUserId: '4401' }
]) {
  const r244MixedIdentityState = battlePayload('Slash', 5);
  r244MixedIdentityState.me.user_id = fixture.meUserId;
  r244MixedIdentityState.turn.user_id = fixture.pageUserId;
  r244MixedIdentityState.teams.ally.players_by_num['1'].user_id = fixture.pageUserId;
  const r244MixedIdentityNormalized = gameClientState.normalizeGameClientBattleState(
    r244MixedIdentityState,
    { pageUserId: fixture.pageUserId, myBattleSide: 'ally' }
  );
  assert.equal(r244MixedIdentityNormalized.decision.isViewerTurn, false, fixture.label);
  assert.equal(gameClientState.readNormalizedR244CurrentViewerBinding(r244MixedIdentityNormalized), null,
    fixture.label + ': R244 must not issue the private current-viewer identity capability');
  assert.equal(gameClientState.readNormalizedR244SkillInventoryObservation(r244MixedIdentityNormalized), null,
    fixture.label + ': R244 must not issue the private skill-inventory capability');
  const r420MixedIdentityContext = {
    currentViewerSkillDescriptorBinding: descriptorBinding({
      viewerUserId: String(fixture.meUserId),
      pageUserId: String(fixture.pageUserId),
      pageUserIdType: typeof fixture.pageUserId
    }),
    rootConstruction: {
      matchId: 7001, lastLogId: 12, turnNo: 4,
      actorBattleKey: 'ally:1', viewerUserId: String(fixture.meUserId), viewerSide: 'ally'
    },
    gameClientState: r244MixedIdentityState,
    gameClientActorId: 'game-client:ally:1',
    gameClientActorBattleKey: 'ally:1',
    gameClientActorUserId: String(fixture.meUserId),
    gameClientBattleSide: 'ally',
    gameClientPageUserId: fixture.pageUserId
  };
  assert.throws(
    () => R420DescriptorMetadata.resolveCurrentViewerSkillDescriptorBinding(
      r420MixedIdentityContext, 'game-client:ally:1', 'Slash'
    ),
    error => error?.code === 'R420_DESCRIPTOR_BINDING_CONTEXT_MISSING',
    fixture.label + ': R420 must require the normalizer-issued strict viewer capability'
  );
}

// resolveCurrentViewerSkillDescriptorBinding() consumes the non-mintable
// normalizer-issued R244 inventory capability. Replacing a raw descriptor
// after normalization must not make R420 reflect over the callback-owned graph.
{
  const payload = battlePayload('Slash', 5);
  const bridge = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const normalized = gameClientState.normalizeGameClientBattleState(payload, {
    pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const rawDescriptor = payload.me.skills[0];
  const binding = R420DescriptorMetadata.createCurrentViewerSkillDescriptorBinding({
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
      tokenCost: null,
      resourceCost: null,
      requiresFullResource: false,
      descriptorMetadata: R420DescriptorMetadata.normalizeDescriptorMetadata(rawDescriptor, 0)
    }]
  });
  const traps = { get: 0, getOwnPropertyDescriptor: 0, getPrototypeOf: 0 };
  let stateSkill;
  stateSkill = new Proxy({ ...rawDescriptor }, {
    get() {
      traps.get += 1;
      throw new Error('post-callback descriptor get trap must not run');
    },
    getOwnPropertyDescriptor(target, key) {
      traps.getOwnPropertyDescriptor += 1;
      if (key === 'name') return undefined;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    getPrototypeOf() {
      traps.getPrototypeOf += 1;
      return stateSkill;
    }
  });
  payload.me.skills[0] = stateSkill;
  const actorId = bridge.actorId;
  const context = {
    ...bridge.context,
    currentViewerSkillDescriptorBinding: binding,
    rootConstruction: {
      matchId: normalized.match.matchId,
      lastLogId: normalized.stream.lastLogId,
      turnNo: normalized.match.turnNo,
      actorBattleKey: normalized.turn.key,
      viewerUserId: normalized.me.userId,
      viewerSide: normalized.turn.side
    },
    gameClientState: payload,
    gameClientActorId: actorId,
    gameClientActorBattleKey: bridge.actorBattleKey,
    gameClientActorUserId: 'u-1',
    gameClientBattleSide: 'ally',
    gameClientPageUserId: 'u-1'
  };
  const resolved = R420DescriptorMetadata.resolveCurrentViewerSkillDescriptorBinding(
    context, actorId, 'Slash'
  );
  assert.equal(resolved.descriptor.id, rawDescriptor.id);
  assert.equal(resolved.descriptor.name, 'Slash');
  assert.deepEqual(traps, { get: 0, getOwnPropertyDescriptor: 0, getPrototypeOf: 0 },
    'R420 uses the detached pre-callback descriptor and never reflects over the replacement Proxy');
}

console.log('Current-viewer token-cost source contract passed: JSON-number own costs must match canonical skill-book values before R385 can admit a skill.');

// Production-path trust contract: the maintained transport calls native
// Response.json(), and that parser-produced response object is passed directly
// into the same R244 adapter that invokes the R420 descriptor snapshot.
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

