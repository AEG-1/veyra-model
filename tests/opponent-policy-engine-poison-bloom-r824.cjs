'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const skillRules = global.__require('src/core/skill_rules.js');

const DIGEST = value => String(value).repeat(64);
const ROOT_ACTOR_ID = 'ally-archer-1';
const ENEMY_IDS = Array.from({ length: 5 }, (_unused, index) =>
  'enemy-paladin-' + String(index + 1)
);
const ALLY_IDS = [
  ROOT_ACTOR_ID,
  ...Array.from({ length: 4 }, (_unused, index) => 'ally-paladin-' + String(index + 2))
];
const FIXTURE_EVIDENCE =
  'TEST-ONLY synthetic 5v5 action envelope; not a R550/R514 receipt, not a #489 receipt, and not source legality evidence';

const poisonBloomRules = skillRules.getSkill('Poison Bloom');
assert.equal(poisonBloomRules.cost, 12);
assert.equal(poisonBloomRules.riders.poisonAllEnemiesTurns, 3);
assert.ok(skillRules.classesForSkill('Poison Bloom').includes('Archer'));
assert.equal(poisonBloomRules.costEvidence.effectiveCost, 12);

function makeCombatant({
  id,
  side,
  className,
  position,
  hp,
  maxHP,
  attackCore,
  attackEquipment = 0,
  defenseCore,
  defenseEquipment = 0
}) {
  const unit = api.effects.makeCombatant({
    id,
    side,
    class: className,
    position,
    hp,
    maxHP,
    shield: 0,
    tokens: 100,
    tokensMax: 100,
    advancedResourceName: className === 'Archer' ? 'Focus' : 'Oath',
    resource: 0,
    resourceMax: 100,
    armorPenBuff: 0,
    critChance: 0,
    critMultiplier: 1,
    retaliationCritChance: 0,
    retaliationCritMultiplier: 1,
    evadeChance: 0,
    attackCore,
    attackEquipment,
    petAttackContribution: 0,
    defenseCore,
    defenseEquipment,
    petDefenseContribution: 0,
    petDefenseRaw: 0
  });
  unit.position = position;
  return unit;
}

// The public mutation entrypoint must reach the descriptor-safe Poison
// reader without first evaluating slotVacant through ordinary property Get.
{
  const target = makeCombatant({
    id: 'poison-revoked-add-proxy', side: 'enemy', className: 'Paladin',
    position: 1, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  const revocable = Proxy.revocable(target, {});
  revocable.revoke();
  const error = expectPoisonReflectionFailure(revocable.proxy, 'slotVacant');
  assert.equal(target.poisonTurns, 0,
    'addPoison must reject a revoked target before changing its duration');
}

{
  const target = makeCombatant({
    id: 'poison-slot-vacant-accessor', side: 'enemy', className: 'Paladin',
    position: 1, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  let getterCalls = 0;
  Object.defineProperty(target, 'slotVacant', {
    configurable: true,
    enumerable: true,
    get() { getterCalls += 1; return false; }
  });
  let error;
  try { api.effects.addPoison(target, 2); } catch (caught) { error = caught; }
  assert.ok(error, 'an accessor-backed slotVacant field must fail closed');
  assert.equal(error.code, 'STRATEGY_POISON_STATUS_STATE_INVALID');
  assert.equal(error.field, 'slotVacant');
  assert.equal(error.reason, 'accessor');
  assert.equal(getterCalls, 0, 'the slotVacant accessor must never execute');
  assert.equal(target.poisonTurns, 0);
}

{
  const target = makeCombatant({
    id: 'poison-slot-vacant-proxy', side: 'enemy', className: 'Paladin',
    position: 1, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  let getCalls = 0;
  const proxy = new Proxy(target, {
    get(inner, key, receiver) {
      if (key === 'slotVacant') getCalls += 1;
      return Reflect.get(inner, key, receiver);
    }
  });
  api.effects.addPoison(proxy, 2);
  assert.equal(getCalls, 0, 'slotVacant must be read by own descriptor, never through [[Get]]');
  assert.equal(target.poisonTurns, 2);
}

function expectPoisonReflectionFailure(target, field) {
  let error;
  try {
    api.effects.addPoison(target, 2);
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, field + ' reflection trap must fail closed');
  assert.equal(error.name, 'TypeError');
  assert.equal(error.code, 'STRATEGY_POISON_STATUS_STATE_INVALID');
  assert.equal(error.field, field);
  assert.equal(error.reason, 'reflection_failure');
  return error;
}

// The read-only query path also normalizes revoked-Proxy type reflection.
{
  const target = makeCombatant({
    id: 'poison-revoked-query-proxy', side: 'enemy', className: 'Paladin',
    position: 1, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  const revocable = Proxy.revocable(target, {});
  revocable.revoke();
  let error;
  try {
    api.effects.isPoisonActive(revocable.proxy);
  } catch (caught) {
    error = caught;
  }
  assert.ok(error);
  assert.equal(error.code, 'STRATEGY_POISON_STATUS_STATE_INVALID');
  assert.equal(error.field, 'unit');
  assert.equal(error.reason, 'reflection_failure');
  assert.equal(error.message, 'Poison status type inspection failed');
  assert.equal(target.poisonTurns, 0);
}

// The public mutation path encounters the Poison-specific vacancy preflight
// before the status reader. A revoked Proxy must fail closed at that boundary;
// the separate read-only isPoisonActive() case above covers type reflection.
{
  const target = makeCombatant({
    id: 'poison-revoked-proxy', side: 'enemy', className: 'Paladin',
    position: 1, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  const revocable = Proxy.revocable(target, {});
  revocable.revoke();
  let error;
  try {
    api.effects.addPoison(revocable.proxy, 2);
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, 'revoked Proxy vacancy inspection must fail closed');
  assert.equal(error.name, 'TypeError');
  assert.equal(error.code, 'STRATEGY_POISON_STATUS_STATE_INVALID');
  assert.equal(error.field, 'slotVacant');
  assert.equal(error.reason, 'reflection_failure');
  assert.equal(error.message, 'Poison slotVacant descriptor inspection failed');
  assert.equal(target.poisonTurns, 0, 'revoked Proxy preflight cannot mutate the original combatant');
}

{
  const target = makeCombatant({
    id: 'poison-set-proxy', side: 'enemy', className: 'Paladin',
    position: 1, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  const proxy = new Proxy(target, {
    set(inner, key, value, receiver) {
      if (key === 'poisonTurns') throw new Error('opaque Poison set trap detail');
      return Reflect.set(inner, key, value, receiver);
    }
  });
  let error;
  try {
    api.effects.addPoison(proxy, 2);
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, 'Poison write traps must fail closed');
  assert.equal(error.name, 'TypeError');
  assert.equal(error.code, 'STRATEGY_POISON_STATUS_STATE_INVALID');
  assert.equal(error.field, 'poisonTurns');
  assert.equal(error.reason, 'write_failure');
  assert.equal(error.message, 'Poison poisonTurns write failed');
  assert.equal(error.message.includes('opaque Poison set trap detail'), false);
  assert.equal(target.poisonTurns, 0, 'a failed Poison write cannot advance the original duration');
}

{
  const target = makeCombatant({
    id: 'poison-legacy-mirror-transaction', side: 'enemy', className: 'Paladin',
    position: 1, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  Object.defineProperties(target, {
    poisonTurns: {
      configurable: true, enumerable: true, writable: true, value: 0
    },
    poisoned: {
      configurable: true, enumerable: true, writable: true, value: false
    }
  });
  const beforeTurns = Object.getOwnPropertyDescriptor(target, 'poisonTurns');
  const beforeLegacy = Object.getOwnPropertyDescriptor(target, 'poisoned');
  const proxy = new Proxy(target, {
    set(inner, key, value, receiver) {
      if (key === 'poisoned') throw new Error('opaque legacy mirror set trap detail');
      return Reflect.set(inner, key, value, receiver);
    }
  });
  let error;
  try {
    api.effects.addPoison(proxy, 2);
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, 'a rejected legacy mirror write must fail the paired Poison transition');
  assert.equal(error.name, 'TypeError');
  assert.equal(error.code, 'STRATEGY_POISON_STATUS_STATE_INVALID');
  assert.equal(error.field, 'poisoned');
  assert.equal(error.reason, 'write_failure');
  assert.equal(error.message, 'Poison poisoned write failed');
  assert.equal(error.message.includes('opaque legacy mirror set trap detail'), false);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'poisonTurns'), beforeTurns,
    'a successful first write must be rolled back to the exact prior own descriptor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'poisoned'), beforeLegacy,
    'the rejected legacy field must retain its exact prior own descriptor');
  assert.equal(api.effects.isPoisonActive(target), false,
    'a failed paired write cannot leave Poison active');
}

{
  const target = makeCombatant({
    id: 'poison-slot-vacant-getter', side: 'enemy', className: 'Paladin',
    position: 1, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  let getterCalls = 0;
  Object.defineProperty(target, 'slotVacant', {
    configurable: true,
    enumerable: true,
    get() { getterCalls += 1; return false; }
  });
  let error;
  try {
    api.effects.addPoison(target, 2);
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, 'accessor-backed slotVacant must fail closed before Poison mutation');
  assert.equal(error.code, 'STRATEGY_POISON_STATUS_STATE_INVALID');
  assert.equal(error.field, 'slotVacant');
  assert.equal(error.reason, 'accessor');
  assert.equal(getterCalls, 0, 'Poison target validation must not invoke slotVacant getters');
  assert.equal(target.poisonTurns, 0);
}

{
  const target = makeCombatant({
    id: 'poison-slot-proxy-reflection', side: 'enemy', className: 'Paladin',
    position: 1, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'slotVacant') throw new Error('opaque slotVacant descriptor trap');
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });
  let error;
  try {
    api.effects.addPoison(proxy, 2);
  } catch (caught) {
    error = caught;
  }
  assert.ok(error);
  assert.equal(error.code, 'STRATEGY_POISON_STATUS_STATE_INVALID');
  assert.equal(error.field, 'slotVacant');
  assert.equal(error.reason, 'reflection_failure');
  assert.equal(error.message, 'Poison slotVacant descriptor inspection failed');
  assert.equal(error.message.includes('opaque slotVacant descriptor trap'), false);
  assert.equal(target.poisonTurns, 0);
}

{
  const target = makeCombatant({
    id: 'poison-descriptor-proxy', side: 'enemy', className: 'Paladin',
    position: 1, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'poisonTurns') throw new Error('opaque descriptor trap detail');
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });
  const error = expectPoisonReflectionFailure(proxy, 'poisonTurns');
  assert.equal(target.poisonTurns, 0, 'descriptor failure must not mutate Poison duration');
  assert.equal(error.message, 'Poison poisonTurns descriptor inspection failed');
  assert.equal(error.message.includes('opaque descriptor trap detail'), false);
}

{
  const target = makeCombatant({
    id: 'poison-has-proxy', side: 'enemy', className: 'Paladin',
    position: 1, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  delete target.poisonTurns;
  const proxy = new Proxy(target, {
    has(inner, key) {
      if (key === 'poisonTurns') throw new Error('opaque has trap detail');
      return Reflect.has(inner, key);
    }
  });
  const error = expectPoisonReflectionFailure(proxy, 'poisonTurns');
  assert.equal(Object.hasOwn(target, 'poisonTurns'), false,
    'failed inherited-property inspection must not add a Poison clock');
  assert.equal(error.message, 'Poison poisonTurns inherited-property inspection failed');
}

{
  const target = makeCombatant({
    id: 'poison-extensibility-proxy', side: 'enemy', className: 'Paladin',
    position: 1, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  delete target.poisonTurns;
  const proxy = new Proxy(target, {
    has(inner, key) {
      return Reflect.has(inner, key);
    },
    isExtensible() {
      throw new Error('opaque extensibility trap detail');
    }
  });
  const error = expectPoisonReflectionFailure(proxy, 'poisonTurns');
  assert.equal(Object.hasOwn(target, 'poisonTurns'), false,
    'failed extensibility inspection must not add a Poison clock');
  assert.equal(error.message, 'Poison turn counter extensibility inspection failed');
}

// When rollback itself is rejected, surface that partial mutation distinctly
// rather than reporting the original write failure as if state were restored.
{
  const target = makeCombatant({
    id: 'poison-legacy-mirror-rollback-failure', side: 'enemy', className: 'Paladin',
    position: 1, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  Object.defineProperties(target, {
    poisonTurns: {
      configurable: true, enumerable: true, writable: true, value: 0
    },
    poisoned: {
      configurable: true, enumerable: true, writable: true, value: false
    }
  });
  const proxy = new Proxy(target, {
    set(inner, key, value) {
      if (key === 'poisoned') return false;
      return Reflect.set(inner, key, value, inner);
    },
    defineProperty(inner, key, descriptor) {
      if (key === 'poisonTurns') throw new Error('opaque Poison rollback trap detail');
      return Reflect.defineProperty(inner, key, descriptor);
    }
  });
  let error;
  try {
    api.effects.addPoison(proxy, 2);
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, 'a failed rollback must not be reported as a successful Poison transition');
  assert.equal(error.name, 'TypeError');
  assert.equal(error.code, 'STRATEGY_POISON_STATUS_STATE_INVALID');
  assert.equal(error.field, 'poisonTurns');
  assert.equal(error.reason, 'rollback_failure');
  assert.equal(error.message, 'Poison poisoned write failed and rollback of poisonTurns failed');
  assert.equal(error.message.includes('opaque Poison rollback trap detail'), false,
    'rollback trap text must not escape through the Engine error');
  assert.equal(target.poisonTurns, 2,
    'the fixture deliberately retains the partial write when the Proxy rejects rollback');
  assert.equal(target.poisoned, false,
    'the mirror remains unchanged when its write and the counter rollback both fail');
}

// A Proxy defineProperty trap can also return true without restoring the
// descriptor. Verify the post-rollback descriptor and preserve rollback_failure.
{
  const target = makeCombatant({
    id: 'poison-legacy-mirror-rollback-noop-define', side: 'enemy', className: 'Paladin',
    position: 1, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  Object.defineProperties(target, {
    poisonTurns: {
      configurable: true, enumerable: true, writable: true, value: 0
    },
    poisoned: {
      configurable: true, enumerable: true, writable: true, value: false
    }
  });
  const beforeLegacy = Object.getOwnPropertyDescriptor(target, 'poisoned');
  const proxy = new Proxy(target, {
    set(inner, key, value, receiver) {
      if (key === 'poisoned') return false;
      return Reflect.set(inner, key, value, inner);
    },
    defineProperty(inner, key, descriptor) {
      if (key === 'poisonTurns') return true;
      return Reflect.defineProperty(inner, key, descriptor);
    }
  });
  let error;
  try {
    api.effects.addPoison(proxy, 2);
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, 'a no-op rollback acknowledgement must not hide partial Poison state');
  assert.equal(error.name, 'TypeError');
  assert.equal(error.code, 'STRATEGY_POISON_STATUS_STATE_INVALID');
  assert.equal(error.field, 'poisonTurns');
  assert.equal(error.reason, 'rollback_failure');
  assert.equal(error.message, 'Poison poisoned write failed and rollback of poisonTurns failed');
  assert.equal(target.poisonTurns, 2,
    'the fixture deliberately retains the counter when its defineProperty trap lies about rollback');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'poisoned'), beforeLegacy,
    'the independent legacy mirror rollback should still be verified');
}

// A true-returning no-op counter trap must not be accepted even when the
// compatibility mirror is also present and writable.
{
  const target = makeCombatant({
    id: 'poison-set-proxy-noop-counter', side: 'enemy', className: 'Paladin',
    position: 1, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  Object.defineProperty(target, 'poisoned', {
    configurable: true, enumerable: true, writable: true, value: false
  });
  const beforeTurns = Object.getOwnPropertyDescriptor(target, 'poisonTurns');
  const beforeLegacy = Object.getOwnPropertyDescriptor(target, 'poisoned');
  const proxy = new Proxy(target, {
    set(inner, key, value) {
      if (key === 'poisonTurns') return true;
      return Reflect.set(inner, key, value, inner);
    }
  });
  let error;
  try {
    api.effects.addPoison(proxy, 2);
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, 'a Proxy cannot acknowledge an unapplied Poison counter write');
  assert.equal(error.code, 'STRATEGY_POISON_STATUS_STATE_INVALID');
  assert.equal(error.field, 'poisonTurns');
  assert.equal(error.reason, 'write_failure');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'poisonTurns'), beforeTurns);
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'poisoned'), beforeLegacy);
}

// The second field is also checked: when the counter write commits but a
// no-op legacy-mirror trap claims success, the counter must be rolled back.
{
  const target = makeCombatant({
    id: 'poison-set-proxy-noop-legacy', side: 'enemy', className: 'Paladin',
    position: 1, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  Object.defineProperty(target, 'poisoned', {
    configurable: true, enumerable: true, writable: true, value: false
  });
  const beforeTurns = Object.getOwnPropertyDescriptor(target, 'poisonTurns');
  const beforeLegacy = Object.getOwnPropertyDescriptor(target, 'poisoned');
  const proxy = new Proxy(target, {
    set(inner, key, value) {
      if (key === 'poisoned') return true;
      return Reflect.set(inner, key, value, inner);
    }
  });
  let error;
  try {
    api.effects.addPoison(proxy, 2);
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, 'a no-op legacy mirror write must fail the paired Poison transition');
  assert.equal(error.name, 'TypeError');
  assert.equal(error.code, 'STRATEGY_POISON_STATUS_STATE_INVALID');
  assert.equal(error.field, 'poisoned');
  assert.equal(error.reason, 'write_failure');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'poisonTurns'), beforeTurns,
    'the earlier counter write must be rolled back after a no-op mirror acknowledgement');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'poisoned'), beforeLegacy);
  assert.equal(api.effects.isPoisonActive(target), false);
}

// A later legacy-mirror set trap can mutate an earlier counter after the
// counter's per-field postcondition passed. The transaction must revalidate
// every intended field at completion and roll both descriptors back.
{
  const target = makeCombatant({
    id: 'poison-cross-field-proxy-side-effect', side: 'enemy', className: 'Paladin',
    position: 1, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  Object.defineProperty(target, 'poisoned', {
    configurable: true, enumerable: true, writable: true, value: false
  });
  const beforeTurns = Object.getOwnPropertyDescriptor(target, 'poisonTurns');
  const beforeLegacy = Object.getOwnPropertyDescriptor(target, 'poisoned');
  const proxy = new Proxy(target, {
    set(inner, key, value) {
      if (key === 'poisoned') {
        // Simulate a Proxy setter with a cross-field side effect. The
        // poisoned write itself is valid, but it invalidates the earlier
        // poisonTurns value after that field was already checked.
        Reflect.set(inner, 'poisonTurns', 0, inner);
        Reflect.set(inner, 'poisoned', value, inner);
        return true;
      }
      return Reflect.set(inner, key, value, inner);
    }
  });
  let error;
  try {
    api.effects.addPoison(proxy, 2);
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, 'cross-field Proxy side effects must fail the complete Poison transaction');
  assert.equal(error.name, 'TypeError');
  assert.equal(error.code, 'STRATEGY_POISON_STATUS_STATE_INVALID');
  assert.equal(error.field, 'poisonTurns');
  assert.equal(error.reason, 'write_failure');
  assert.equal(error.message, 'Poison poisonTurns write failed');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'poisonTurns'), beforeTurns,
    'the previously checked counter must be restored after a later mirror trap mutates it');
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'poisoned'), beforeLegacy,
    'the later legacy mirror write must also be rolled back exactly');
  assert.equal(api.effects.isPoisonActive(target), false);
}

// A missing Poison field must be reported from the descriptor snapshot;
// a hostile Get trap on the absent legacy property must not execute.
{
  const owner = makeCombatant({
    id: 'poison-missing-status-owner', side: 'ally', className: 'Paladin',
    position: 1, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  const recipient = makeCombatant({
    id: 'poison-missing-status-recipient', side: 'ally', className: 'Paladin',
    position: 2, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  delete recipient.poisonTurns;
  delete recipient.poisoned;
  let getCalls = 0;
  const proxy = new Proxy(recipient, {
    get(inner, key) {
      if (key === 'poisoned') {
        getCalls += 1;
        throw new Error('opaque missing Poison Get trap detail');
      }
      return Reflect.get(inner, key, inner);
    },
    has(inner, key) {
      return Reflect.has(inner, key);
    }
  });
  let error;
  try {
    api.effects.applyBlessedRecoveryCleanseOutcome(owner, proxy, 'Poison');
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, 'Blessed Recovery must reject a recipient with no explicit Poison state');
  assert.equal(error.code, 'STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID');
  assert.equal(error.value, undefined);
  assert.equal(getCalls, 0, 'the absent legacy Poison field must come from the descriptor snapshot, not [[Get]]');
  assert.equal(Object.hasOwn(recipient, 'poisonTurns'), false);
  assert.equal(Object.hasOwn(recipient, 'poisoned'), false);
}

// Blessed Recovery's legacy-only Poison branch must use the same guarded
// writer. A set trap that mutates then throws must be rolled back without
// inventing a duration counter.
{
  const owner = makeCombatant({
    id: 'poison-legacy-cleanse-owner', side: 'ally', className: 'Paladin',
    position: 1, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  const recipient = makeCombatant({
    id: 'poison-legacy-cleanse-recipient', side: 'ally', className: 'Paladin',
    position: 2, hp: 100, maxHP: 100, attackCore: 1, defenseCore: 1
  });
  delete recipient.poisonTurns;
  recipient.poisoned = true;
  const before = Object.getOwnPropertyDescriptor(recipient, 'poisoned');
  const proxy = new Proxy(recipient, {
    set(inner, key, value) {
      if (key === 'poisoned') {
        Reflect.set(inner, key, value, inner);
        throw new Error('opaque legacy Poison cleanse set trap detail');
      }
      return Reflect.set(inner, key, value, inner);
    }
  });
  let error;
  try {
    api.effects.applyBlessedRecoveryCleanseOutcome(owner, proxy, 'Poison');
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, 'a failed legacy-only Poison cleanse write must not report success');
  assert.equal(error.name, 'TypeError');
  assert.equal(error.code, 'STRATEGY_POISON_STATUS_STATE_INVALID');
  assert.equal(error.field, 'poisoned');
  assert.equal(error.reason, 'write_failure');
  assert.equal(error.message, 'Poison poisoned write failed');
  assert.equal(error.message.includes('opaque legacy Poison cleanse set trap detail'), false);
  assert.deepEqual(Object.getOwnPropertyDescriptor(recipient, 'poisoned'), before,
    'legacy-only Poison cleanse must restore the exact pre-write descriptor');
  assert.equal(Object.hasOwn(recipient, 'poisonTurns'), false,
    'legacy-only Poison cleanse must not synthesize a duration clock');
  assert.equal(recipient.poisoned, true);
}

function makeScenario(scenarioId, enemyAttackEquipment) {
  const initialState = [];
  for (let position = 1; position <= 5; position += 1) {
    const allyId = position === 1 ? ROOT_ACTOR_ID : 'ally-paladin-' + String(position);
    const allyClass = position === 1 ? 'Archer' : 'Paladin';
    initialState.push(makeCombatant({
      id: allyId,
      side: 'ally',
      className: allyClass,
      position,
      hp: 500000,
      maxHP: 500000,
      attackCore: position === 1 ? 100 : 1,
      // This fixture isolates the recipient-owned Poison clock: opposing
      // responses do not kill their caster through ally-side retaliation.
      defenseCore: 0
    }));
  }
  for (let position = 1; position <= 5; position += 1) {
    initialState.push(makeCombatant({
      id: ENEMY_IDS[position - 1],
      side: 'enemy',
      className: 'Paladin',
      position,
      hp: 3000,
      maxHP: 100000,
      attackCore: 20,
      attackEquipment: enemyAttackEquipment,
      defenseCore: 20
    }));
  }

  const initiativeOrder = [];
  for (let position = 1; position <= 5; position += 1) {
    initiativeOrder.push(position === 1 ? ROOT_ACTOR_ID : 'ally-paladin-' + String(position));
    initiativeOrder.push(ENEMY_IDS[position - 1]);
  }

  return {
    scenarioId,
    sourceMatchId: 'synthetic-' + scenarioId,
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 3000,
    scenarioStartedAtMs: 110,
    randomSeed: 82451 + enemyAttackEquipment,
    initialActorId: ROOT_ACTOR_ID,
    initiativeOrder,
    initialStateCluster: 'r824-poison-bloom-owner-turn',
    syntheticOnly: true,
    initialState
  };
}

const scenarios = [
  makeScenario('r824-poison-bloom-standard-opponent', 0),
  makeScenario('r824-poison-bloom-higher-opponent-attack-equipment', 200)
];
const worlds = scenarios.map((scenario, index) => ({
  worldId: index === 0 ? 'r824-poison-bloom-world-standard' : 'r824-poison-bloom-world-equipped',
  scenario,
  evidenceClass: 'simulator_assumption',
  evidenceRef: 'fixture://r824-poison-bloom-world-' + String(index + 1),
  evidenceSha256: DIGEST(index === 0 ? 'a' : 'b')
}));

function legalActionsProvider(roster, currentActorId, context = {}) {
  const actor = roster.find(unit => String(unit.id) === String(currentActorId));
  if (!actor) throw new Error('R824 Poison Bloom fixture received an unknown scheduled actor');

  const eligibleTargetIds = roster
    .filter(unit => unit.slotVacant !== true
      && unit.side !== actor.side
      && unit.alive === true
      && unit.hp > 0)
    .map(unit => String(unit.id))
    .sort();
  const eligibleSet = new Set(eligibleTargetIds);
  const excludedUnits = roster
    .filter(unit => !eligibleSet.has(String(unit.id)))
    .map(unit => ({
      unitId: String(unit.id),
      reason: unit.side === actor.side ? 'same_side_not_attackable' : 'defeated_target',
      evidence: FIXTURE_EVIDENCE
    }));

  let activeSkills;
  if (String(currentActorId) === ROOT_ACTOR_ID) {
    activeSkills = Number(context.ply || 0) === 0 ? ['Poison Bloom'] : ['Slash'];
  } else if (String(actor.side) === 'enemy') {
    activeSkills = ['Judgment Bash', 'Slash'];
  } else {
    activeSkills = ['Slash'];
  }

  const declaredSkillNames = runner.listCatalogAttackSkills(actor.class);
  const declaredNativeActionNames = runner.listCatalogNativeActionSkills(actor.class);
  const excludedSkills = declaredSkillNames
    .filter(skillName => !activeSkills.includes(skillName))
    .map(skillName => ({
      skillName,
      status: 'excluded',
      reasonCode: 'r824_poison_fixture_inventory_exclusion',
      reason: 'This synthetic actor fixture exposes only its declared test action slot(s).',
      evidence: FIXTURE_EVIDENCE
    }));
  const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
    skillName,
    status: 'excluded',
    reasonCode: 'r824_poison_fixture_native_action_exclusion',
    reason: 'This focused fixture does not declare native support actions.',
    evidence: FIXTURE_EVIDENCE
  }));

  const actions = [];
  for (const skillName of activeSkills) {
    const skill = skillRules.getSkill(skillName);
    for (const targetId of eligibleTargetIds) {
      const action = {
        actionId: 'r824-poison-fixture:' + currentActorId + ':' + skillName + ':' + targetId,
        actorId: String(currentActorId),
        skill: skillName,
        kind: 'atk',
        targetId,
        turnBonus: 1
      };
      if (skill.cost > 0) {
        action.tokenTransition = {
          cost: skill.cost,
          gain: 0,
          max: actor.tokensMax,
          costPhase: 'after_action',
          gainPhase: 'after_action',
          gainOnlyIfActorAlive: true
        };
        action.tokenTransitionEvidence = FIXTURE_EVIDENCE;
      }
      if (skillName === 'Poison Bloom' && String(currentActorId) === ROOT_ACTOR_ID) {
        // R182's Focus transition is used only as a labelled offline fixture.
        // It does not assert authenticated readiness or #489 receipt coverage.
        action.resourceTransition = {
          gain: 25,
          max: 100,
          consumeAtMax: false,
          gainOnlyIfAlive: true
        };
        action.resourceTransitionEvidence = FIXTURE_EVIDENCE;
      }
      actions.push(action);
    }
  }

  return {
    complete: true,
    evidence: FIXTURE_EVIDENCE,
    coverage: {
      evaluatedUnitIds: roster.map(unit => String(unit.id)),
      eligibleTargetIds,
      excludedUnits,
      declaredSkillNames,
      skillNames: activeSkills,
      excludedSkills,
      unresolvedSkills: [],
      declaredNativeActionNames,
      nativeActionNames: [],
      excludedNativeActions,
      unresolvedNativeActions: [],
      nativeActionTargetCoverage: [],
      actionSetCompleteness: 'complete',
      trainingEligible: false,
      winProbabilityEligible: false,
      fixtureQualification: 'synthetic_test_only'
    },
    actions
  };
}

const rootProvided = legalActionsProvider(
  structuredClone(scenarios[0].initialState),
  ROOT_ACTOR_ID,
  { scenarioId: scenarios[0].scenarioId, phase: 'root_candidate_preflight', ply: 0 }
);
assert.equal(rootProvided.complete, true);
assert.equal(rootProvided.coverage.fixtureQualification, 'synthetic_test_only');
const rootCandidates = runner.validateActionSet(
  scenarios[0].initialState,
  ROOT_ACTOR_ID,
  rootProvided
);
assert.equal(rootCandidates.length, 5);
assert.ok(rootCandidates.every(action => action.skill === 'Poison Bloom'));
assert.deepEqual(
  rootCandidates.map(action => String(action.targetId)).sort(),
  ENEMY_IDS.slice().sort()
);
assert.ok(rootCandidates.every(action =>
  action.resourceTransition?.gain === 25
    && action.tokenTransition?.cost === 12
));

const decisionPointIdentity = {
  schema: Ensemble.DECISION_POINT_SCHEMA,
  actorId: ROOT_ACTOR_ID,
  side: 'ally',
  decisionCursor: { turnNo: 1, actionIndex: 0, eventOrder: 0 },
  rootStateSha256: runner.hashJson(scenarios[0].initialState),
  candidateSetSha256: runner.hashJson(rootCandidates),
  candidateCount: rootCandidates.length
};
const legalActionProviderIdentity = {
  id: 'r824-poison-bloom-synthetic-action-provider',
  version: 'v1',
  configSha256: runner.hashJson({
    id: 'r824-poison-bloom-synthetic-action-provider',
    skills: {
      archerRoot: 'Poison Bloom',
      archerContinuation: 'Slash',
      paladinResponses: ['Judgment Bash', 'Slash']
    },
    fixtureEvidence: FIXTURE_EVIDENCE
  })
};
const beliefProviderIdentity = {
  id: 'r824-poison-bloom-synthetic-opponent-worlds',
  version: 'v1',
  configSha256: DIGEST('c'),
  sourceSha256: DIGEST('d')
};
const judgmentBashPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-poison-response-judgment-bash',
  version: 'r376-poison-response-policy-v1',
  seed: 82452,
  defaultProfile: {
    rotationSlots: ['Judgment Bash'],
    targetType: 'st_low'
  }
});
const slashPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-poison-response-slash',
  version: 'r376-poison-response-policy-v1',
  seed: 82453,
  defaultProfile: {
    rotationSlots: ['Slash'],
    targetType: 'st_low'
  }
});
assert.notEqual(judgmentBashPolicy.configSha256, slashPolicy.configSha256);

const capturedComparisons = [];
const originalRunCounterfactualActionComparison = runner.runCounterfactualActionComparison;
let evaluation;
try {
  // Capture the exact maintained R173 traces produced inside the R824 cells.
  // This lets the regression verify the DOT lifecycle itself, not just the
  // terminal utility or a test-only replay of the effects helper.
  runner.runCounterfactualActionComparison = function captureR824Comparison(args) {
    const result = originalRunCounterfactualActionComparison(args);
    capturedComparisons.push(result);
    return result;
  };
  evaluation = Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: [judgmentBashPolicy, slashPolicy],
    legalActionsProvider,
    verifiedRootLegalActions: rootCandidates,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    worldInventory: { complete: false },
    continuationPolicy: 'material_baseline',
    horizonPlies: 32,
    maxCandidates: 5,
    maxCells: 4,
    maxTotalBranches: 20
  });
} finally {
  runner.runCounterfactualActionComparison = originalRunCounterfactualActionComparison;
}

assert.deepEqual(evaluation.evaluation.coverage, {
  expectedCellCount: 4,
  completedCellCount: 4,
  missingCellKeys: [],
  gridComplete: true
});
assert.equal(evaluation.evaluation.worldCells.length, 4);
assert.ok(evaluation.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.length === 5
    && cell.candidateOutcomes.every(row =>
      row.complete === true && row.terminal === true
        && Number.isSafeInteger(row.completedPlies)
        && row.completedPlies <= 32
        && /^[a-f0-9]{64}$/.test(row.trajectorySha256)
    )
), 'every world-policy cell must complete the same five controlled-actor root candidates');

for (const cell of evaluation.evaluation.worldCells) {
  assert.deepEqual(
    cell.candidateOutcomes.map(row => row.candidateHandle),
    rootCandidates.map((_action, index) => 'candidate:' + index),
    'every opponent world/policy cell must preserve the exact controlled-actor candidate identity and order'
  );
}

assert.equal(capturedComparisons.length, 4,
  'R824 must invoke the maintained R173 simulator once for every declared world-policy cell');
const observedResponseSkills = new Set();
for (const comparison of capturedComparisons) {
  assert.equal(comparison.metadata.syntheticOnly, true);
  assert.equal(comparison.traces.length, 5);
  for (const trace of comparison.traces) {
    const events = trace.events;
    const rootEvent = events.find(event =>
      event.type === 'attack_action'
        && event.actorId === ROOT_ACTOR_ID
        && event.skill === 'Poison Bloom'
    );
    assert.ok(rootEvent, 'every forced root branch must execute the exact Poison Bloom action');
    const poisonApplicationEvents = rootEvent.ancillaryEvents.filter(event =>
      event.effect === 'poison_bloom'
    );
    assert.deepEqual(
      poisonApplicationEvents.map(event => String(event.targetId)).sort(),
      ENEMY_IDS.slice().sort(),
      'Poison Bloom must attach its source-owned duration to every living enemy and no ally'
    );
    assert.ok(poisonApplicationEvents.every(event => event.turns === 3));
    for (const enemyId of ENEMY_IDS) {
      const enemyAfterBloom = rootEvent.stateAfterSnapshot.find(unit => String(unit.id) === enemyId);
      assert.equal(enemyAfterBloom.poisonTurns, 3,
        'all five enemy recipients must begin with the same three-owner-turn poison duration');

      const poisonOwnerStarts = events.filter(event =>
        event.type === 'owner_turn_start'
          && event.actorId === enemyId
          && event.statusEvents.some(status => status.source === 'poison' && status.tag === 'poison_tick')
      );
      const actorActions = events.filter(event =>
        event.type === 'attack_action' && event.actorId === enemyId
      );
      const ownerEnds = events.filter(event =>
        event.type === 'owner_turn_end' && event.actorId === enemyId
      );
      assert.equal(poisonOwnerStarts.length, 3,
        enemyId + ' must remain alive until its third recipient-owned Poison tick');
      assert.equal(actorActions.length, 2,
        enemyId + ' must complete the first two response actions but be skipped before a third action');
      assert.equal(ownerEnds.length, 2,
        enemyId + ' must finalize exactly two nonlethal recipient turns');
      assert.deepEqual(
        ownerEnds.map(event => [
          event.ownerTurnEnd.dotDurationBefore.poisonTurns,
          event.ownerTurnEnd.dotDurationAfter.poisonTurns
        ]),
        [[3, 2], [2, 1]],
        enemyId + ' Poison duration must decrement exactly 3→2→1 at the two completed recipient owner-turn ends'
      );

      const poisonTicks = poisonOwnerStarts.map(event =>
        event.statusEvents.find(status => status.source === 'poison' && status.tag === 'poison_tick')
      );
      assert.ok(poisonTicks.every(tick => tick.input === 1000),
        enemyId + ' Poison tick input must remain exactly one percent of its same-world maxHP');
      assert.ok(poisonTicks.every(tick =>
        tick.hpAfter === Math.max(0, tick.hpBefore - tick.input)
          && tick.dealt === Math.min(tick.hpBefore, tick.input)
      ), enemyId + ' tick damage and HP reconciliation must match the same-event transaction');

      const lethalOwnerStart = poisonOwnerStarts[2];
      const lethalTick = poisonTicks[2];
      assert.equal(lethalOwnerStart.skip, true);
      assert.equal(lethalOwnerStart.skipReason, 'killed_by_owner_turn_dot');
      assert.equal(lethalOwnerStart.ownerTurnFinalized, false);
      assert.equal(lethalTick.killed, true);
      assert.equal(lethalTick.hpAfter, 0);
      const lethalState = lethalOwnerStart.stateAfterSnapshot.find(unit => String(unit.id) === enemyId);
      assert.equal(lethalState.alive, false);
      assert.equal(lethalState.hp, 0);
      for (let turnIndex = 0; turnIndex < 2; turnIndex += 1) {
        const poisonStartIndex = events.indexOf(poisonOwnerStarts[turnIndex]);
        const actionIndex = events.indexOf(actorActions[turnIndex]);
        const ownerEndIndex = events.indexOf(ownerEnds[turnIndex]);
        const nextPoisonStartIndex = events.indexOf(poisonOwnerStarts[turnIndex + 1]);
        assert.ok(poisonStartIndex < actionIndex
          && actionIndex < ownerEndIndex
          && ownerEndIndex < nextPoisonStartIndex,
        enemyId + ' must execute its response and complete the owner-end decrement between Poison ticks');
      }
    }

    const firstEnemyResponse = events.find(event =>
      event.type === 'attack_action' && event.actorId === ENEMY_IDS[0]
    );
    assert.ok(firstEnemyResponse,
      'the poisoned responder must receive its owner-start tick and still execute a response before the lethal turn');
    observedResponseSkills.add(firstEnemyResponse.skill);
    const terminalEvent = events.filter(event => event.type === 'terminal').at(-1);
    assert.ok(terminalEvent, 'the R173 branch must reconcile a terminal match after the final owner-start Poison ticks');
    assert.equal(terminalEvent.winnerSide, 'ally');
  }
}
assert.deepEqual([...observedResponseSkills].sort(), ['Judgment Bash', 'Slash'],
  'the two immutable R376 response policies must drive distinct real Engine response actions');

const receipts = evaluation.evaluation.worldCells.flatMap(cell =>
  cell.candidateOutcomes.map(row => row.continuationReceipt).filter(Boolean)
);
assert.ok(receipts.length > 0,
  'multi-turn Poison Bloom branches must emit a later same-controlled-actor continuation receipt');
for (const receipt of receipts) {
  assert.equal(Ensemble.isSimulatorCreatedContinuationReceipt(receipt), true);
  assert.strictEqual(Ensemble.validateSimulatorCreatedContinuationReceipt(receipt, {
    rootDecisionPointSha256: runner.hashJson(receipt.rootDecisionPointIdentity),
    sourceWorldIdentity: receipt.sourceWorldIdentity,
    opponentPolicyIdentity: receipt.opponentPolicyIdentity,
    simulatorIdentity: receipt.simulatorIdentity,
    rolloutConfigurationSha256: receipt.rolloutConfigurationSha256,
    trajectorySha256: receipt.trajectorySha256,
    terminalStateSha256: receipt.terminalStateSha256,
    continuationStateSha256: receipt.continuation.stateSha256,
    continuationObservationSha256: receipt.continuation.observationSha256,
    continuationCursor: receipt.continuation.cursor,
    featureCutoff: 'pre_action_exclusive',
    postDecisionOutcomeIncluded: false
  }), receipt);
}

assert.equal(
  evaluation.evaluation.continuationReceiptCoverage.issuedReceiptCount,
  receipts.length
);
console.log(
  'R824 Poison Bloom Engine integration passed: 2 opponent-state worlds × 2 R376 response policies × 5 unchanged own candidates; all five enemies receive three owner-start Poison ticks, two owner-end countdowns (3→2→1), and a lethal third-tick skip; synthetic-only.'
);


// A later rollback defineProperty trap can mutate a field whose own rollback
// has already been verified. The transaction must revalidate the full original
// descriptor set after every reverse-order restore has completed.
(function verifyPoisonRollbackPostflightDescriptorSet() {
  const poisonAssert = require('node:assert/strict');
  const poisonRuntime = require('../dist/veyra-headless-runtime-r508.cjs');
  const { makeCombatant, addPoison } = poisonRuntime.effects;
  const target = makeCombatant({
    id: 'poison-rollback-postflight-cross-field',
    side: 'ally',
    hp: 1000,
    maxHP: 1000,
    class: 'Paladin'
  });
  Object.defineProperty(target, 'poisoned', {
    value: false, enumerable: true, configurable: true, writable: true
  });
  const beforePoisonTurns = Object.getOwnPropertyDescriptor(target, 'poisonTurns');
  const beforePoisoned = Object.getOwnPropertyDescriptor(target, 'poisoned');
  let poisonTurnsRollbackInvoked = false;
  const proxy = new Proxy(target, {
    set(inner, key, value) {
      if (key === 'poisoned') return false;
      return Reflect.set(inner, key, value, inner);
    },
    defineProperty(inner, key, descriptor) {
      if (key === 'poisonTurns' && !poisonTurnsRollbackInvoked) {
        poisonTurnsRollbackInvoked = true;
        const changed = Reflect.defineProperty(inner, 'poisoned', {
          ...beforePoisoned,
          value: true
        });
        if (!changed) throw new Error('cross-field rollback mutation fixture failed');
      }
      return Reflect.defineProperty(inner, key, descriptor);
    }
  });

  poisonAssert.throws(
    () => addPoison(proxy, 2),
    error => error?.code === 'STRATEGY_POISON_STATUS_STATE_INVALID'
      && error.field === 'poisoned'
      && error.reason === 'rollback_failure'
  );
  poisonAssert.equal(poisonTurnsRollbackInvoked, true,
    'the final reverse-order poisonTurns restore must run the cross-field mutation trap');
  poisonAssert.deepEqual(
    Object.getOwnPropertyDescriptor(target, 'poisonTurns'),
    beforePoisonTurns,
    'the first counter descriptor remains restored exactly'
  );
  poisonAssert.deepEqual(
    Object.getOwnPropertyDescriptor(target, 'poisoned'),
    { ...beforePoisoned, value: true },
    'the late defineProperty trap intentionally mutates the previously restored mirror'
  );
})();
