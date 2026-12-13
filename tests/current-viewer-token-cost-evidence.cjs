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

console.log('Current-viewer token-cost source contract passed: JSON-number own costs must match canonical skill-book values before R385 can admit a skill.');
