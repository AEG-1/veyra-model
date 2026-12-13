'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const path = require('node:path');

global.__require = id => require(path.join(__dirname, '..', id));

const gameClientState = require('../runtime/adapters/game_client_state_adapter.js');
const R385 = require('../src/actions/native_availability_evidence_adapter.js');
const { getSkill } = require('../src/core/skill_rules.js');

function battlePayload(skillName, descriptorCost, { omitCost = false } = {}) {
  const descriptor = {
    id: 'live-skill-cost-test',
    name: skillName,
    target: 'enemy',
    resource_cost: 0,
    requires_full_resource: 0
  };
  if (!omitCost) descriptor.cost = descriptorCost;
  return {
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
  };
}

function assess(skillName, descriptorCost, options = {}) {
  const payload = battlePayload(skillName, descriptorCost, options);
  const bridge = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const actor = bridge.roster.find(unit => unit.id === bridge.actorId);
  assert.ok(actor, 'same-response turn actor must be in the native roster');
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


// R420 rich descriptor metadata may preserve numeric strings for diagnostics,
// but object/function values must never reach Number(), where they can execute
// caller-controlled Symbol.toPrimitive/toString or Proxy get hooks.
const R420DescriptorMetadata = require('../src/actions/current_viewer_skill_descriptor_metadata.js');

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

console.log('Current-viewer token-cost source contract passed: JSON-number own costs must match canonical skill-book values before R385 can admit a skill.');
