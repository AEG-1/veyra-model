'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const skillRiders = require('../data/skill_riders.json');

const sourceRule = skillRiders.nonSkillEffects['Keraunion thunder chain'];
assert.equal(sourceRule.estimatedChance, 0.3);
assert.equal(sourceRule.triggerStatus, 'estimate_only_do_not_sample',
  'the standalone amount helper must not promote the estimate into trigger eligibility');

function target(id) {
  return api.effects.makeCombatant({
    id,
    side: 'enemy',
    hp: 1000,
    maxHP: 1000,
    shield: 0,
    resource: 0,
    resourceMax: 100
  });
}

const validTarget = target('keraunion-valid');
const valid = api.effects.keraunionThunderChain(validTarget, {
  baseDamage: 12,
  turnBonusMultiplier: 1.25
});
assert.equal(valid.source, 'Keraunion thunder chain');
assert.equal(valid.tag, 'passive_chain');
assert.equal(valid.input, 75);
assert.equal(valid.dealt, 75);
assert.equal(validTarget.hp, 925);
assert.deepEqual(valid.formula, {
  baseDamage: 12,
  turnBonusMultiplier: 1.25,
  fixedMultiplier: 10,
  globalMultiplier: 0.5,
  damageInput: 75
});

function expectUnknown(label, options) {
  const recipient = target('keraunion-' + label);
  const before = structuredClone(recipient);
  const result = api.effects.keraunionThunderChain(recipient, options);
  assert.deepEqual(result, {
    status: 'unknown_keraunion_inputs',
    damage: 0,
    required: ['baseDamage', 'turnBonusMultiplier']
  }, label + ' must retain the typed unresolved amount result');
  assert.deepEqual(recipient, before, label + ' must not mutate the target');
}

expectUnknown('missing', { baseDamage: 12 });
expectUnknown('undefined-options', undefined);
expectUnknown('null-options', null);
expectUnknown('array-options', []);
expectUnknown('negative-base', { baseDamage: -1, turnBonusMultiplier: 1 });
expectUnknown('non-finite-base', { baseDamage: Infinity, turnBonusMultiplier: 1 });
expectUnknown('string-base', { baseDamage: '12', turnBonusMultiplier: 1 });
expectUnknown('null-turn-bonus', { baseDamage: 12, turnBonusMultiplier: null });
expectUnknown('overflow', {
  baseDamage: Number.MAX_VALUE,
  turnBonusMultiplier: 2
});

let getterCalls = 0;
const accessorOptions = { turnBonusMultiplier: 1 };
Object.defineProperty(accessorOptions, 'baseDamage', {
  enumerable: true,
  get() {
    getterCalls += 1;
    return 12;
  }
});
expectUnknown('accessor', accessorOptions);
assert.equal(getterCalls, 0, 'accessor-backed baseDamage must not execute');

const inheritedPrototype = {};
Object.defineProperty(inheritedPrototype, 'baseDamage', {
  get() {
    getterCalls += 1;
    return 12;
  }
});
const inheritedOptions = Object.create(inheritedPrototype);
inheritedOptions.turnBonusMultiplier = 1;
expectUnknown('inherited-getter', inheritedOptions);
assert.equal(getterCalls, 0, 'inherited baseDamage getter must not execute');

const uninspectableOptions = new Proxy({
  baseDamage: 12,
  turnBonusMultiplier: 1
}, {
  getOwnPropertyDescriptor(_target, property) {
    if (property === 'baseDamage') throw new Error('descriptor inspection unavailable');
    return undefined;
  }
});
expectUnknown('proxy-descriptor-failure', uninspectableOptions);

let hasTrapCalls = 0;
const absentOperandOptions = new Proxy({ turnBonusMultiplier: 1 }, {
  has() {
    hasTrapCalls += 1;
    throw new Error('missing own operand must not perform a second reflection');
  }
});
expectUnknown('proxy-missing-own-descriptor', absentOperandOptions);
assert.equal(hasTrapCalls, 0, 'missing own operands must not invoke the Proxy has trap');

console.log('Keraunion amount helper own-input contract passed: valid formula preserved; missing, inherited, accessor, proxy, malformed and overflow inputs fail closed without mutation; trigger remains estimate-only');
