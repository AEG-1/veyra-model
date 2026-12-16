'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Engine = global.__require('src/core/engine.js');
const { createNativeActionTransition } = global.__require('src/core/native_transition.js');
const { RandomStream: NativeRandomStream } = global.__require('src/core/random_triggers.js');
const RuntimeRandomStream = api.triggers.RandomStream;

function fighter(id, side) {
  const unit = api.effects.makeCombatant({
    id, side, class: 'Warrior', maxHP: 100000, hp: 100000,
    shield: 0, resource: 0, resourceMax: 100,
    attackCore: 100, attackEquipment: 20, petAttackContribution: 0,
    defenseCore: 50, defenseEquipment: 10, petDefenseContribution: 0, petDefenseRaw: 0,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, chaosMarks: 0, tokens: 10, tokensMax: 10
  });
  Object.assign(unit, {
    reviveShieldAmount: 0, reviveShieldTurns: 0,
    oathShieldLayer: null, manaShieldLayer: null, manaShieldTurns: 0,
    divineBarrierLayer: null, runicMomentumLayer: null, runeboundSlashLayer: null,
    coGrantShieldBundle: null, radiantGuardShieldLayer: null,
    sacredOathShieldLayer: null, radiantGuardSacredOathBundle: null
  });
  return unit;
}

const unknownTriggerCases = [
  {
    name: 'Keraunion thunder chain estimate',
    effect: 'keraunion_thunder_chain',
    chance: 0.3,
    reason: 'estimate_only_do_not_sample'
  },
  {
    name: 'Palladion reflection',
    effect: 'palladion_reflection',
    chance: 0.3,
    reason: 'trigger_eligibility_unknown'
  },
  {
    name: 'Mirror Aegis counter',
    effect: 'mirror_aegis_counter',
    chance: 0.3,
    reason: 'trigger_eligibility_unknown'
  },
  {
    name: 'Varkhoryn crit curse',
    effect: 'varkhoryn_crit_curse',
    chance: 0.3,
    reason: 'trigger_eligibility_unknown'
  },
  {
    name: 'Mana Shield actor trigger profile required',
    effect: 'mana_shield',
    chance: 1,
    reason: 'actor_trigger_profile_required_no_sample',
    payload: { coreAttackUsed: 120, rate: 0.25, flatBonus: 1 }
  },
  {
    name: 'Cleric Passive',
    effect: 'cleric_passive',
    chance: 1,
    reason: 'trigger_eligibility_unknown'
  },
  {
    name: 'Unregistered caller proc',
    effect: 'unregistered_passive_effect',
    chance: 0.3,
    status: 'unsupported_proc_effect',
    reason: 'effect_not_registered_no_sample',
    applied: {
      status: 'unsupported_proc_effect',
      effect: 'unregistered_passive_effect',
      reason: 'effect_not_registered_no_sample',
      sampled: false
    }
  }
];


 
// Inherited-field detection must use prototype descriptors, never the
// Proxy HasProperty trap. The trap deliberately mutates a participant and
// throws so any accidental inherited-field lookup is observable.
function runProcProxyEngineAttack(makeProcConfig, eventKey) {
  const attacker = fighter('proc-proxy-boundary-attacker', 'ally');
  const defender = fighter('proc-proxy-boundary-defender', 'enemy');
  const procConfig = makeProcConfig(attacker, defender);
  let draws = 0;
  const originalNext = NativeRandomStream.prototype.next;
  NativeRandomStream.prototype.next = function countedProcProxyNext() {
    draws += 1;
    return originalNext.call(this);
  };
  let result;
  try {
    result = Engine.resolveAttack({
      attacker,
      defender,
      skill: { name: 'Slash' },
      eventKey,
      rng: new NativeRandomStream(81051),
      procConfig,
      combatants: [attacker, defender],
      resourceTransition: null,
      riderOutcomes: {}
    });
  } finally {
    NativeRandomStream.prototype.next = originalNext;
  }
  return { combatants: structuredClone([attacker, defender]), result, draws };
}

function runProcProxyDeterministicPreview(makeProcConfig, eventKey) {
  const { resolveDeterministicAttackPreview } = global.__require('src/strategy/deterministic_forecast.js');
  const attacker = fighter('proc-proxy-preview-attacker', 'ally');
  const defender = fighter('proc-proxy-preview-defender', 'enemy');
  const before = structuredClone([attacker, defender]);
  const procConfig = makeProcConfig(attacker, defender);
  let draws = 0;
  const originalNext = NativeRandomStream.prototype.next;
  NativeRandomStream.prototype.next = function countedProcProxyPreviewNext() {
    draws += 1;
    return originalNext.call(this);
  };
  let preview;
  try {
    preview = resolveDeterministicAttackPreview({
      attacker,
      defender,
      skill: { name: 'Slash' },
      eventKey,
      procConfig,
      combatants: [attacker, defender],
      resourceTransition: null,
      riderOutcomes: {}
    });
  } finally {
    NativeRandomStream.prototype.next = originalNext;
  }
  assert.deepEqual([attacker, defender], before,
    'deterministic preview must not mutate source combatants while inspecting proc input');
  return { preview, draws };
}

function makeHasTrapProc(target, attacker, defender, counters) {
  return new Proxy(target, {
    has() {
      counters.has += 1;
      attacker.hp = 1;
      defender.hp = 1;
      throw new Error('proc snapshot must not invoke Proxy has');
    },
    get(record, key, receiver) {
      counters.get += 1;
      return Reflect.get(record, key, receiver);
    }
  });
}

// Missing own effect through a Proxy is a legal unresolved input, not a
// reason to execute caller has/get traps. Direct Engine output must match the
// no-proc state transition and consume no trigger randomness.
{
  const baseline = runProcProxyEngineAttack(() => [], 'proc-proxy-missing-effect');
  const counters = { has: 0, get: 0 };
  const actual = runProcProxyEngineAttack((attacker, defender) => [
    makeHasTrapProc({
      name: 'proxy missing effect',
      chance: 0.3
    }, attacker, defender, counters)
  ], 'proc-proxy-missing-effect');
  assert.equal(counters.has, 0, 'missing effect detection must not invoke Proxy has');
  assert.equal(counters.get, 0, 'missing effect detection must not read caller Proxy values');
  assert.equal(actual.draws, baseline.draws);
  assert.equal(actual.draws, 0, 'an unregistered missing-effect proc must not draw RNG');
  assert.deepEqual(actual.combatants, baseline.combatants,
    'missing-effect Proxy validation must not mutate participants beyond the ordinary attack control');
  const row = actual.result.procs[0];
  assert.equal(row.status, 'unsupported_proc_effect');
  assert.equal(row.triggered, null);
  assert.equal(row.recipientId, null);
  assert.equal(row.applied.sampled, false);
}

// The same missing-own-effect Proxy reaches deterministic preview, which must
// use the shared Engine descriptor snapshot before any caller value access.
{
  const counters = { has: 0, get: 0 };
  const actual = runProcProxyDeterministicPreview((attacker, defender) => [
    makeHasTrapProc({
      name: 'preview proxy missing effect',
      chance: 0.3
    }, attacker, defender, counters)
  ], 'preview-proxy-missing-effect');
  assert.equal(counters.has, 0);
  assert.equal(counters.get, 0);
  assert.equal(actual.draws, 0);
  assert.ok(actual.preview,
    'deterministic preview must complete using the descriptor-only proc snapshot');
}

// Mana Shield's optional flatBonus preserves its established unresolved
// disposition when inherited. Descriptor inspection must recognize that
// inheritance without invoking a Proxy has/get trap or applying a shield.
{
  const baseline = runProcProxyEngineAttack(() => [], 'proc-proxy-mana-inherited-flat-bonus');
  const counters = { has: 0, get: 0 };
  const actual = runProcProxyEngineAttack((attacker, defender) => {
    const prototype = { flatBonus: 2 };
    const record = Object.assign(Object.create(prototype), {
      name: 'proxy inherited Mana Shield flatBonus',
      effect: 'mana_shield',
      chance: 1,
      coreAttackUsed: 100,
      rate: 0.1
    });
    return [makeHasTrapProc(record, attacker, defender, counters)];
  }, 'proc-proxy-mana-inherited-flat-bonus');
  assert.equal(counters.has, 0, 'Mana Shield inherited flatBonus detection must not invoke Proxy has');
  assert.equal(counters.get, 0, 'Mana Shield inherited flatBonus detection must not read the Proxy');
  assert.equal(actual.draws, 0, 'deterministic chance-1 Mana Shield must not consume a random draw');
  assert.deepEqual(actual.combatants, baseline.combatants,
    'inherited Mana Shield flatBonus remains unresolved and must not mutate combatants');
  const row = actual.result.procs.find(item => item.effect === 'mana_shield');
  assert.ok(row);
  assert.equal(row.status, 'unknown_probability');
  assert.equal(row.triggered, null);
  assert.equal(row.reason, 'actor_trigger_profile_required_no_sample');
  assert.equal(row.recipientId, null);
  assert.equal(Object.hasOwn(row, 'probability'), false);
  assert.deepEqual(row.applied, {
    status: 'trigger_eligibility_unknown_no_sample',
    reason: 'actor_trigger_profile_required_no_sample',
    sampled: false
  });
}

// The same inherited optional payload remains unresolved through deterministic
// preview as well, without caller Proxy code or source participant mutation.
{
  const counters = { has: 0, get: 0 };
  const actual = runProcProxyDeterministicPreview((attacker, defender) => {
    const prototype = { flatBonus: 2 };
    const record = Object.assign(Object.create(prototype), {
      name: 'preview inherited Mana Shield flatBonus',
      effect: 'mana_shield',
      chance: 1,
      coreAttackUsed: 100,
      rate: 0.1
    });
    return [makeHasTrapProc(record, attacker, defender, counters)];
  }, 'preview-proxy-mana-inherited-flat-bonus');
  assert.equal(counters.has, 0);
  assert.equal(counters.get, 0);
  assert.equal(actual.draws, 0);
  const row = actual.preview.result.procs.find(item => item.effect === 'mana_shield');
  assert.ok(row, 'deterministic preview must retain the Mana Shield proc result');
  assert.equal(row.status, 'unknown_probability');
  assert.equal(row.triggered, null);
  assert.equal(row.reason, 'actor_trigger_profile_required_no_sample');
  assert.equal(row.recipientId, null);
  assert.equal(Object.hasOwn(row, 'probability'), false);
  assert.deepEqual(row.applied, {
    status: 'trigger_eligibility_unknown_no_sample',
    reason: 'actor_trigger_profile_required_no_sample',
    sampled: false
  }, 'inherited amount payload is not an actor trigger profile');
}

// Proxy-wrapped arrays still satisfy Array.isArray. The proc snapshot must
// read the own data "length" descriptor exactly once and never invoke [[Get]].
// A hostile get trap would otherwise mutate both participants before the
// descriptor-only entry snapshot has completed.
{
  const baseline = runProcProxyEngineAttack(() => [], 'proc-array-proxy-length-get');
  const counters = { get: 0, lengthDescriptorReads: 0 };
  const actual = runProcProxyEngineAttack((attacker, defender) => new Proxy([], {
    get(target, property, receiver) {
      if (property === 'length') {
        counters.get += 1;
        attacker.hp = 1;
        defender.hp = 1;
        return 1;
      }
      return Reflect.get(target, property, receiver);
    },
    getOwnPropertyDescriptor(target, property) {
      if (property === 'length') counters.lengthDescriptorReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, property);
    }
  }), 'proc-array-proxy-length-get');
  assert.equal(counters.get, 0, 'procConfig length must never use caller Proxy [[Get]]');
  assert.equal(counters.lengthDescriptorReads, 1,
    'procConfig length own data descriptor must be captured exactly once');
  assert.equal(actual.draws, baseline.draws);
  assert.equal(actual.draws, 0, 'safe array descriptor snapshot must consume no RNG draws');
  assert.deepEqual(actual.combatants, baseline.combatants,
    'a hostile array length get trap must not mutate participants');
  assert.deepEqual(actual.result, baseline.result,
    'a hostile array length get trap must preserve the direct Engine result');

  const previewBaseline = runProcProxyDeterministicPreview(
    () => [], 'preview-proc-array-proxy-length-get'
  );
  const previewCounters = { get: 0, lengthDescriptorReads: 0 };
  const preview = runProcProxyDeterministicPreview((attacker, defender) => new Proxy([], {
    get(target, property, receiver) {
      if (property === 'length') {
        previewCounters.get += 1;
        attacker.hp = 1;
        defender.hp = 1;
        return 1;
      }
      return Reflect.get(target, property, receiver);
    },
    getOwnPropertyDescriptor(target, property) {
      if (property === 'length') previewCounters.lengthDescriptorReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, property);
    }
  }), 'preview-proc-array-proxy-length-get');
  assert.equal(previewCounters.get, 0,
    'deterministic preview must not invoke caller Proxy [[Get]] for procConfig length');
  assert.equal(previewCounters.lengthDescriptorReads, 1,
    'deterministic preview must consume the single captured length descriptor');
  assert.equal(preview.draws, 0);
  assert.deepEqual(preview.preview.result, previewBaseline.preview.result,
    'a hostile array length get trap must preserve the deterministic preview result');
  assert.ok(preview.preview,
    'deterministic preview must complete from the descriptor-only array snapshot');
}

// A Proxy around the procConfig array can throw from getPrototypeOf before
// any proc is inspected. Normalize that reflection failure to the same typed
// pre-sampling rejection; do not draw RNG or mutate either combatant.
{
  const attacker = fighter('proc-array-proxy-attacker', 'ally');
  const defender = fighter('proc-array-proxy-defender', 'enemy');
  const before = structuredClone([attacker, defender]);
  let prototypeReads = 0;
  const procConfig = new Proxy([], {
    getPrototypeOf() {
      prototypeReads += 1;
      throw new Error('hostile procConfig array prototype');
    }
  });
  let draws = 0;
  const originalNext = NativeRandomStream.prototype.next;
  NativeRandomStream.prototype.next = function countedProcArrayNext() {
    draws += 1;
    return originalNext.call(this);
  };
  try {
    assert.throws(() => Engine.resolveAttack({
      attacker,
      defender,
      skill: { name: 'Slash' },
      eventKey: 'proc-array-proxy-reflection-failure',
      rng: new NativeRandomStream(81052),
      procConfig,
      combatants: [attacker, defender],
      resourceTransition: null,
      riderOutcomes: {}
    }), error => error.code === 'STRATEGY_PROC_CONFIG_INVALID',
    'a throwing procConfig array prototype trap must become a typed input rejection');
  } finally {
    NativeRandomStream.prototype.next = originalNext;
  }
  assert.equal(prototypeReads, 1, 'the procConfig array prototype must be inspected once');
  assert.equal(draws, 0, 'procConfig array reflection rejection must happen before RNG draws');
  assert.deepEqual([attacker, defender], before,
    'procConfig array reflection rejection must not mutate source combatants');
}

// A Proxy may report itself as its own prototype, or synthesize an endless
// sequence of fresh prototypes. Reject both within a finite descriptor bound.
{
  let selfPrototypeReads = 0;
  let selfHasCalls = 0;
  let selfProxy;
  selfProxy = new Proxy({ effect: 'unregistered_passive_effect' }, {
    getPrototypeOf() {
      selfPrototypeReads += 1;
      return selfProxy;
    },
    has() {
      selfHasCalls += 1;
      throw new Error('self-prototype validation must not invoke Proxy has');
    }
  });
  assert.throws(() => Engine.snapshotStatusProcConfig([selfProxy]),
    error => error.code === 'STRATEGY_PROC_CONFIG_INVALID' && error.field === 'prototype');
  assert.equal(selfPrototypeReads, 1);
  assert.equal(selfHasCalls, 0);
}
{
  let prototypeReads = 0;
  let descriptorReads = 0;
  let hasCalls = 0;
  const makeFreshPrototype = () => new Proxy({}, {
    getOwnPropertyDescriptor() {
      descriptorReads += 1;
      return undefined;
    },
    getPrototypeOf() {
      prototypeReads += 1;
      return makeFreshPrototype();
    }
  });
  const proc = new Proxy({
    effect: 'unregistered_passive_effect',
    name: 'fresh-prototype chain',
    chance: 0.3
  }, {
    getPrototypeOf() {
      prototypeReads += 1;
      return makeFreshPrototype();
    },
    has() {
      hasCalls += 1;
      throw new Error('fresh-prototype validation must not invoke Proxy has');
    }
  });
  assert.throws(() => Engine.snapshotStatusProcConfig([proc]),
    error => error.code === 'STRATEGY_PROC_CONFIG_INVALID' && error.field === 'prototype');
  assert.equal(prototypeReads, 65,
    'the prototype walk must stop after the initial proxy and 64 finite prototype steps');
  assert.equal(descriptorReads, 64 * 4,
    'only the four known proc header descriptors may be inspected at each bounded level');
  assert.equal(hasCalls, 0);
}

// Accessor-backed unregistered proc discriminators and chances are rejected
// before the Engine can inspect them, draw randomness or mutate participants.
for (const accessorField of ['effect', 'chance']) {
  const attacker = fighter('no-sample-accessor-attacker', 'ally');
  const defender = fighter('no-sample-accessor-defender', 'enemy');
  let getterCalls = 0;
  let draws = 0;
  const proc = {
    name: 'unregistered accessor ' + accessorField,
    effect: 'unregistered_passive_effect',
    chance: 0.3
  };
  Object.defineProperty(proc, accessorField, {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return accessorField === 'effect' ? 'unregistered_passive_effect' : 0.3;
    }
  });
  const before = structuredClone([attacker, defender]);
  const originalNext = RuntimeRandomStream.prototype.next;
  RuntimeRandomStream.prototype.next = function countedAccessorNext() {
    draws += 1;
    return originalNext.call(this);
  };
  try {
    assert.throws(() => api.engine.resolveAttack({
      attacker,
      defender,
      skill: { name: 'Slash' },
      eventKey: 'no-sample-accessor:' + accessorField,
      rng: new RuntimeRandomStream(81014),
      procConfig: [proc],
      combatants: [attacker, defender],
      resourceTransition: null,
      riderOutcomes: {}
    }), error => error.code === 'STRATEGY_PROC_CONFIG_INVALID'
      && error.field === accessorField);
  } finally {
    RuntimeRandomStream.prototype.next = originalNext;
  }
  assert.equal(getterCalls, 0, accessorField + ' getter must not execute');
  assert.equal(draws, 0, accessorField + ' accessor rejection must consume no random draws');
  assert.deepEqual([attacker, defender], before,
    accessorField + ' accessor rejection must happen before combatant mutation');
}

// Deterministic preview must consume the same descriptor-safe Engine
// snapshot before it reads any caller-provided proc header. Own accessors on
// fields that the preview classifies must fail without invoking their getters.
{
  const { resolveDeterministicAttackPreview } = global.__require('src/strategy/deterministic_forecast.js');
  for (const field of ['name', 'chance', 'effect']) {
    const attacker = fighter('deterministic-accessor-attacker-' + field, 'ally');
    const defender = fighter('deterministic-accessor-defender-' + field, 'enemy');
    const before = structuredClone([attacker, defender]);
    let getterCalls = 0;
    const proc = {
      name: 'deterministic accessor probe',
      effect: 'unregistered_passive_effect',
      chance: 0.3
    };
    Object.defineProperty(proc, field, {
      configurable: true,
      enumerable: true,
      get() {
        getterCalls += 1;
        return field === 'name' ? 'deterministic accessor probe'
          : field === 'chance' ? 0.3 : 'unregistered_passive_effect';
      }
    });
    let draws = 0;
    const originalNext = NativeRandomStream.prototype.next;
    NativeRandomStream.prototype.next = function countedPreviewAccessorNext() {
      draws += 1;
      return originalNext.call(this);
    };
    try {
      assert.throws(() => resolveDeterministicAttackPreview({
        attacker, defender, skill: { name: 'Slash' }, procConfig: [proc],
        combatants: [attacker, defender], resourceTransition: null, riderOutcomes: {}
      }), error => error.code === 'STRATEGY_PROC_CONFIG_INVALID' && error.field === field,
      'deterministic preview must reject accessor-backed ' + field + ' before classification');
    } finally {
      NativeRandomStream.prototype.next = originalNext;
    }
    assert.equal(getterCalls, 0, field + ' getter must not execute in deterministic preview');
    assert.equal(draws, 0, field + ' accessor rejection must precede deterministic preview RNG draws');
    assert.deepEqual([attacker, defender], before,
      field + ' accessor rejection must precede all deterministic preview mutation');
  }

  // Exercise the same boundary through the public one-ply decision consumer.
  // normalizeAction must preserve the proc reference until the preview's
  // descriptor-safe snapshot rejects it; no policy score or action may escape.
  for (const field of ['name', 'chance', 'effect']) {
    const policy = global.__require('src/strategy/strategic_policy.js');
    const actor = fighter('one-ply-accessor-actor-' + field, 'ally');
    const target = fighter('one-ply-accessor-target-' + field, 'enemy');
    const before = structuredClone([actor, target]);
    let getterCalls = 0;
    const proc = {
      name: 'one-ply accessor probe',
      effect: 'unregistered_passive_effect',
      chance: 0.3
    };
    Object.defineProperty(proc, field, {
      configurable: true,
      enumerable: true,
      get() {
        getterCalls += 1;
        return field === 'name' ? 'one-ply accessor probe'
          : field === 'chance' ? 0.3 : 'unregistered_passive_effect';
      }
    });
    const action = {
      actionId: 'one-ply-accessor-proc-' + field,
      actorId: actor.id,
      targetId: target.id,
      targetIds: [],
      skill: { name: 'Slash', kind: 'atk', cost: 0, ultimate: false },
      turnBonus: 1,
      tokenTransition: {
        cost: 0, gain: 0, max: 10,
        costPhase: 'before_action', gainPhase: 'after_action',
        gainOnlyIfActorAlive: false
      },
      resourceTransition: null,
      procCatalogComplete: true,
      procConfig: [proc],
      riderOutcomes: {}
    };
    let policyDraws = 0;
    const policyOriginalNext = NativeRandomStream.prototype.next;
    NativeRandomStream.prototype.next = function countedOnePlyAccessorNext() {
      policyDraws += 1;
      return policyOriginalNext.call(this);
    };
    let decision;
    try {
      decision = policy.chooseStrategicMove({
        state: { combatants: [actor, target] },
        actorId: actor.id,
        legalActions: [action, {
          ...action,
          actionId: 'one-ply-safe-sibling-' + field,
          procConfig: []
        }],
        luckSamples: 0,
        randomSeed: 81020
      });
    } finally {
      NativeRandomStream.prototype.next = policyOriginalNext;
    }
    assert.equal(decision.selectionStatus, 'abstained_unresolved_proc_outcomes',
      'one-ply Strategic Move must abstain on accessor-backed ' + field);
    assert.equal(decision.chosenAction, null, field + ' must not produce a chosen action');
    assert.equal(decision.chosenScore, null, field + ' must not produce a policy score');
    const rejected = decision.rankedActions.find(row => row.inputValidation?.field === field);
    const validSibling = decision.rankedActions.find(row =>
      row.action.actionId === 'one-ply-safe-sibling-' + field);
    assert.ok(rejected, field + ' must retain its rejected candidate diagnostics');
    assert.equal(rejected.rankingEligible, false, field + ' must be excluded from decision ranking');
    assert.equal(rejected.decisionScore, null, field + ' must not receive a candidate score');
    assert.deepEqual(rejected.inputValidation, {
      status: 'rejected',
      code: 'STRATEGY_PROC_CONFIG_INVALID',
      field
    }, field + ' must retain the structured input rejection');
    assert.ok(validSibling?.rankingEligible,
      'the positive sibling remains diagnosable, but cannot win an incomplete candidate set');
    assert.equal(getterCalls, 0, field + ' getter must not execute in one-ply Strategic Move');
    assert.equal(policyDraws, 0, field + ' rejection must precede one-ply RNG draws');
    assert.deepEqual([actor, target], before,
      field + ' rejection must leave the one-ply source roster unchanged');
  }
}

// Stun/Oathshield retains its dedicated input error while the preview shares
// the exact immutable Engine record (and its private invalid-field marker)
// through deterministic classification and the filtered resolution list.
{
  const { resolveDeterministicAttackPreview } = global.__require('src/strategy/deterministic_forecast.js');
  const attacker = fighter('deterministic-stun-accessor-attacker', 'ally');
  const defender = fighter('deterministic-stun-accessor-defender', 'enemy');
  const before = structuredClone([attacker, defender]);
  let getterCalls = 0;
  const proc = {
    name: 'Stun with accessor Oathshield rate',
    effect: 'stun',
    chance: 1,
    duration: 1,
    oathshieldRate: 0.12
  };
  Object.defineProperty(proc, 'oathshieldRate', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return 0.12;
    }
  });
  assert.throws(() => resolveDeterministicAttackPreview({
    attacker, defender, skill: { name: 'Slash' }, procConfig: [proc],
    combatants: [attacker, defender], resourceTransition: null, riderOutcomes: {}
  }), error => error.code === 'STRATEGY_OATHSHIELD_PROC_INPUT_INVALID'
    && error.field === 'oathshieldRate',
  'deterministic proc filtering must preserve the Engine Stun/Oathshield invalid-field marker');
  assert.equal(getterCalls, 0, 'the Stun Oathshield-rate getter must not execute in deterministic preview');
  assert.deepEqual([attacker, defender], before,
    'invalid Stun duration must reject before deterministic preview mutation');
}

function runDirect(procConfig, eventKey, prepare = null) {
  const attacker = fighter('no-sample-attacker', 'ally');
  const defender = fighter('no-sample-defender', 'enemy');
  if (typeof prepare === 'function') prepare(attacker, defender);
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new RuntimeRandomStream(81014),
    procConfig, combatants: [attacker, defender],
    resourceTransition: null, riderOutcomes: {}
  });
  return { attacker, defender, result };
}

// The actual Engine entry point must not call RandomStream.next for any of the
// six named unknown/estimate-only effects, even when an arbitrary numeric chance is
// supplied. Their trigger, amount and recipient all remain unresolved.
for (const row of unknownTriggerCases) {
  const baseline = runDirect([], 'no-sample:' + row.effect);
  let draws = 0;
  const originalNext = RuntimeRandomStream.prototype.next;
  RuntimeRandomStream.prototype.next = function countedNext() {
    draws += 1;
    return originalNext.call(this);
  };
  let actual;
  try {
    actual = runDirect([{
      name: row.name,
      effect: row.effect,
      chance: row.chance,
      ...(row.payload || {})
    }], 'no-sample:' + row.effect);
  } finally {
    RuntimeRandomStream.prototype.next = originalNext;
  }

  assert.equal(draws, 0, row.effect + ' must not consume a trigger draw');
  assert.deepEqual([actual.attacker, actual.defender], [baseline.attacker, baseline.defender],
    row.effect + ' must not mutate combatants without an event-bound trigger');
  assert.equal(actual.result.procs.length, 1);
  const proc = actual.result.procs[0];
  assert.equal(proc.status, row.status ?? 'unknown_probability');
  assert.equal(proc.triggered, null);
  assert.equal(proc.reason, row.reason);
  assert.equal(Object.hasOwn(proc, 'probability'), false,
    row.effect + ' must not echo a caller chance as an accepted probability');
  assert.equal(proc.recipientId, null,
    row.effect + ' must not invent a proc recipient');
  assert.deepEqual(proc.applied, row.applied ?? {
    status: 'trigger_eligibility_unknown_no_sample',
    reason: row.reason,
    sampled: false
  });
  const expectedUncertainty = row.status === 'unsupported_proc_effect'
    ? row.effect + ':unsupported_proc_effect' : row.name;
  assert.ok(actual.result.uncertainty.includes(expectedUncertainty),
    row.effect + ' must remain visible in Engine uncertainty with its unresolved disposition');
}

// A normal source-configured proc retains the existing deterministic path.
{
  const { defender, result } = runDirect([{
    name: 'explicit Poison',
    effect: 'poison',
    chance: 1,
    duration: 2
  }], 'no-sample:ordinary-poison');
  assert.equal(result.procs[0].triggered, true);
  assert.equal(result.procs[0].applied.status, 'applied',
    'the maintained Engine marks a successful Poison application with an explicit resolved status');
  assert.equal(result.procs[0].applied.turns, 2);
  assert.deepEqual(Engine.collectProcResolutionUncertainty(result.procs), [],
    'an explicitly applied Poison proc remains scoreable under the fail-closed shared status contract');
  assert.equal(defender.poisonTurns, 2);
}

// Confirmed triggers can also be known not to apply for two exact Engine
// reasons: the attack was evaded, or the selected recipient is no longer alive
// after the exchange. These are explicit outcomes, not missing applied payloads.
const knownNoApplicationCases = [
  {
    name: 'evaded',
    expected: 'not_applied_evaded',
    prepare(_attacker, defender) {
      defender.class = 'Assassin';
      defender.evadeChance = 1;
    },
    verify(result, defender) {
      assert.equal(result.damage.evasion.triggered, true);
      assert.equal(defender.alive, true);
    }
  },
  {
    name: 'recipient-unavailable',
    expected: 'not_applied_recipient_unavailable',
    prepare(attacker, defender) {
      attacker.attackCore = 100000;
      defender.hp = 1;
      defender.alive = true;
    },
    verify(result, defender) {
      assert.equal(result.damage.target.killed, true);
      assert.equal(defender.alive, false);
    }
  }
];

function createKnownNoApplicationAction(actor, target, name) {
  return {
    actionId: 'known-no-application-' + name,
    actorId: actor.id,
    targetId: target.id,
    targetIds: [],
    skill: { name: 'Slash', kind: 'atk', cost: 0, ultimate: false },
    tokenTransition: {
      cost: 0, gain: 0, max: 10,
      costPhase: 'before_action', gainPhase: 'after_action',
      gainOnlyIfActorAlive: false
    },
    resourceTransition: null,
    resourceTransitionDeclared: true,
    turnBonus: 1,
    turnBonusDeclared: true,
    procCatalogComplete: true,
    procConfig: [{
      name: 'Poison ' + name,
      effect: 'poison',
      chance: 1,
      duration: 2
    }],
    riderOutcomes: {}
  };
}

for (const row of knownNoApplicationCases) {
  const direct = runDirect([{
    name: 'Poison ' + row.name,
    effect: 'poison',
    chance: 1,
    duration: 2
  }], 'known-no-application-direct:' + row.name, row.prepare);
  row.verify(direct.result, direct.defender);
  assert.equal(direct.result.procs[0].triggered, true);
  assert.equal(direct.result.procs[0].applied.status, row.expected);
  assert.equal(direct.defender.poisonTurns, 0);
  assert.deepEqual(Engine.collectProcResolutionUncertainty(direct.result.procs), [],
    row.name + ' is a typed, known non-application rather than unresolved mechanics');

  // Exercise the same Engine outcome through Native's public event projection.
  const nativeActor = fighter('known-no-application-native-actor-' + row.name, 'ally');
  const nativeTarget = fighter('known-no-application-native-target-' + row.name, 'enemy');
  row.prepare(nativeActor, nativeTarget);
  const nativeAction = createKnownNoApplicationAction(nativeActor, nativeTarget, row.name);
  const transition = createNativeActionTransition({
    publicEventProjector: ({ result }) => [{ procResults: structuredClone(result.procs) }]
  });
  const nativeResult = transition([nativeActor, nativeTarget], nativeAction, {
    rng: new NativeRandomStream(81017),
    eventKey: nativeAction.actionId
  });
  const nativeProc = nativeResult.events[0].procResults[0];
  assert.equal(nativeProc.triggered, true);
  assert.equal(nativeProc.applied.status, row.expected);
  assert.equal(nativeResult.uncertainty.some(item => item.includes('proc resolution')), false,
    row.name + ' must not create false Native proc uncertainty');

  // Deterministic one-ply Strategic Move uses the direct Engine preview and
  // must keep this completely resolved action rankable as well.
  const policyActor = fighter('known-no-application-policy-actor-' + row.name, 'ally');
  const policyTarget = fighter('known-no-application-policy-target-' + row.name, 'enemy');
  row.prepare(policyActor, policyTarget);
  const policyAction = createKnownNoApplicationAction(policyActor, policyTarget, row.name);
  const policy = global.__require('src/strategy/strategic_policy.js');
  const decision = policy.chooseStrategicMove({
    state: { combatants: [policyActor, policyTarget] },
    actorId: policyActor.id,
    legalActions: [policyAction],
    luckSamples: 0,
    randomSeed: 81018
  });
  assert.ok(decision.chosenAction,
    row.name + ' remains eligible for deterministic Strategic Move ranking');
  assert.equal(decision.selectionStatus, 'ranked');
  assert.equal(decision.rankedActions[0].rankingEligible, true);
  assert.equal(decision.rankedActions[0].procResolutionUncertainty.length, 0);
}

// An invalid own-accessor proc operand is rejected by the descriptor-safe
// Engine snapshot without invoking caller code. The exported Strategic Move
// consumer must surface that rejection and suppress selection across the
// entire candidate set rather than allowing a valid sibling to win alone.
{
  const policy = global.__require('src/strategy/strategic_policy.js');
  const actor = fighter('policy-invalid-proc-actor', 'ally');
  const target = fighter('policy-invalid-proc-target', 'enemy');
  let chanceGetterCalls = 0;
  const invalidProc = { name: 'Accessor Poison', effect: 'poison' };
  Object.defineProperty(invalidProc, 'chance', {
    enumerable: true,
    configurable: false,
    get() {
      chanceGetterCalls += 1;
      throw new Error('caller accessor must not execute');
    }
  });
  const invalidAction = createKnownNoApplicationAction(actor, target, 'invalid-proc-config');
  invalidAction.actionId = 'invalid-proc-config-action';
  invalidAction.procConfig = [invalidProc];
  const validSiblingAction = createKnownNoApplicationAction(actor, target, 'valid-sibling');
  validSiblingAction.actionId = 'valid-sibling-action';
  validSiblingAction.procConfig = [];

  const decision = policy.chooseStrategicMove({
    state: { combatants: [actor, target] },
    actorId: actor.id,
    legalActions: [invalidAction, validSiblingAction],
    luckSamples: 0,
    randomSeed: 81019
  });

  assert.equal(chanceGetterCalls, 0,
    'descriptor validation must reject the proc accessor without executing it');
  assert.equal(decision.chosenAction, null,
    'a rejected candidate must suppress selection across the whole candidate set');
  assert.equal(decision.chosenScore, null);
  assert.equal(decision.selectionStatus, 'abstained_unresolved_proc_outcomes');
  assert.equal(decision.rankedActions.length, 2);

  const rejected = decision.rankedActions.find(row => row.action.actionId === invalidAction.actionId);
  const sibling = decision.rankedActions.find(row => row.action.actionId === validSiblingAction.actionId);
  assert.ok(rejected);
  assert.equal(rejected.rankingEligible, false);
  assert.equal(rejected.decisionScore, null);
  assert.equal(rejected.decisionBasis, 'invalid_proc_configuration_abstention');
  assert.deepEqual(rejected.inputValidation, {
    status: 'rejected',
    code: 'STRATEGY_PROC_CONFIG_INVALID',
    field: 'chance'
  });
  assert.equal(rejected.luck.sampling.status, 'not_sampled_invalid_proc_config');
  assert.equal(rejected.luck.sampling.samples, 0);
  assert.ok(sibling);
  assert.equal(sibling.rankingEligible, true,
    'the valid sibling remains diagnostic-only; it must not become a partial-set recommendation');
}

// The native strategy transition must carry the unresolved result into its
// decision uncertainty ledger rather than price it as a harmless no-op.
{
  const actor = fighter('native-no-sample-actor', 'ally');
  const target = fighter('native-no-sample-target', 'enemy');
  const transition = createNativeActionTransition({
    publicEventProjector: ({ result }) => [{ procResults: structuredClone(result.procs) }]
  });
  const action = {
    actionId: 'native-no-sample-keraunion',
    actorId: actor.id,
    targetId: target.id,
    targetIds: [],
    skill: { name: 'Slash', kind: 'atk', cost: 0, ultimate: false },
    tokenTransition: {
      cost: 0, gain: 0, max: 10,
      costPhase: 'before_action', gainPhase: 'after_action',
      gainOnlyIfActorAlive: false
    },
    resourceTransition: null,
    resourceTransitionDeclared: true,
    turnBonus: 1,
    turnBonusDeclared: true,
    procCatalogComplete: true,
    procConfig: [{
      name: 'Keraunion estimate-only',
      effect: 'keraunion_thunder_chain',
      chance: 0.3
    }, {
      name: 'Unregistered caller proc',
      effect: 'unregistered_passive_effect',
      chance: 0.3
    }, {
      name: 'Cleric Passive',
      effect: 'cleric_passive',
      chance: 1
    }],
    riderOutcomes: {}
  };
  let nativeDraws = 0;
  const originalNativeNext = NativeRandomStream.prototype.next;
  NativeRandomStream.prototype.next = function countedNativeNext() {
    nativeDraws += 1;
    return originalNativeNext.call(this);
  };
  let result;
  try {
    result = transition([actor, target], action, {
      rng: new NativeRandomStream(81015),
      eventKey: action.actionId
    });
  } finally {
    NativeRandomStream.prototype.next = originalNativeNext;
  }
  assert.equal(nativeDraws, 0,
    'native transition must not consume random draws for an unregistered proc effect');
  assert.ok(result.uncertainty.some(item =>
    item === 'Keraunion estimate-only'),
  'native transition must preserve the Engine trigger label in decision uncertainty');
  assert.ok(result.uncertainty.some(item =>
    item.includes('keraunion_thunder_chain')
    && item.includes('trigger_eligibility_unknown_no_sample')),
  'native transition must preserve the explicit non-sampled disposition keyed by effect');
  assert.equal(result.events[0].procResults[0].recipientId, null);
  assert.equal(result.events[0].procResults[1].status, 'unsupported_proc_effect');
  assert.equal(result.events[0].procResults[1].triggered, null);
  assert.equal(result.events[0].procResults[1].recipientId, null);
  assert.equal(result.events[0].procResults[1].applied.reason, 'effect_not_registered_no_sample');
  assert.ok(result.uncertainty.some(item => item === 'Cleric Passive'));
  assert.ok(result.uncertainty.some(item => item.includes('cleric_passive')
    && item.includes('trigger_eligibility_unknown_no_sample')));
  assert.equal(result.events[0].procResults[2].status, 'unknown_probability');
  assert.equal(result.events[0].procResults[2].triggered, null);
  assert.equal(result.events[0].procResults[2].recipientId, null);
  assert.deepEqual(result.events[0].procResults[2].applied, {
    status: 'trigger_eligibility_unknown_no_sample',
    reason: 'trigger_eligibility_unknown', sampled: false
  });
  assert.ok(result.uncertainty.some(item =>
    item.includes('unregistered_passive_effect')
      && item.endsWith(':unsupported_proc_effect')),
  'native transition must retain an unregistered proc effect as unresolved mechanics');
}

(async () => {
  // The exported strategy consumer rejects native unresolved mechanics before
  // it scores or ranks even a single candidate.
  const policy = global.__require('src/strategy/strategic_policy.js');
  const actor = fighter('policy-no-sample-actor', 'ally');
  const target = fighter('policy-no-sample-target', 'enemy');
  const action = {
    actionId: 'policy-no-sample-keraunion',
    actorId: actor.id,
    targetId: target.id,
    targetIds: [],
    skill: { name: 'Slash', kind: 'atk', cost: 0, ultimate: false },
    turnBonus: 1,
    tokenTransition: {
      cost: 0, gain: 0, max: 10,
      costPhase: 'before_action', gainPhase: 'after_action',
      gainOnlyIfActorAlive: false
    },
    resourceTransition: null,
    procCatalogComplete: true,
    procConfig: [{
      name: 'Keraunion estimate-only',
      effect: 'keraunion_thunder_chain',
      chance: 0.3
    }, {
      name: 'Unregistered caller proc',
      effect: 'unregistered_passive_effect',
      chance: 0.3
    }, {
      name: 'Cleric Passive',
      effect: 'cleric_passive',
      chance: 1
    }],
    riderOutcomes: {}
  };
  // The deterministic one-ply consumer uses the direct Engine preview rather
  // than Native's stochastic transition. It must preserve the same unresolved
  // disposition for all named non-sampled procs and arbitrary unregistered
  // effects, and must not rank a resolved sibling from an incomplete set.
  {
    const deterministicActor = fighter('policy-no-sample-deterministic-actor', 'ally');
    const deterministicTarget = fighter('policy-no-sample-deterministic-target', 'enemy');
    const deterministicAction = {
      actionId: 'policy-no-sample-deterministic-all-unknown',
      actorId: deterministicActor.id,
      targetId: deterministicTarget.id,
      targetIds: [],
      skill: { name: 'Slash', kind: 'atk', cost: 0, ultimate: false },
      turnBonus: 1,
      tokenTransition: {
        cost: 0, gain: 0, max: 10,
        costPhase: 'before_action', gainPhase: 'after_action',
        gainOnlyIfActorAlive: false
      },
      resourceTransition: null,
      procCatalogComplete: true,
      procConfig: unknownTriggerCases.map(row => ({
        name: row.name,
        effect: row.effect,
        chance: row.chance,
        ...(row.payload || {})
      })),
      riderOutcomes: {}
    };
    const deterministic = policy.chooseStrategicMove({
      state: { combatants: [deterministicActor, deterministicTarget] },
      actorId: deterministicActor.id,
      legalActions: [deterministicAction],
      luckSamples: 0,
      randomSeed: 81019
    });
    assert.equal(deterministic.selectionStatus, 'abstained_unresolved_proc_outcomes');
    assert.equal(deterministic.chosenAction, null);
    assert.equal(deterministic.rankedActions.length, 1);
    assert.equal(deterministic.rankedActions[0].rankingEligible, false);
    const uncertainty = deterministic.rankedActions[0].procResolutionUncertainty;
    for (const row of unknownTriggerCases.filter(item => item.status == null)) {
      // The shared policy collector keys its uncertainty by the stable effect
      // ID. The Engine event separately retains the caller-readable label.
      const event = deterministic.rankedActions[0].deterministic.stateDelta.procEvents.find(proc =>
        proc.effect === row.effect
      );
      assert.ok(event, row.effect + ' must retain its stable Engine event identity');
      assert.ok(uncertainty.some(item => item.includes(row.effect)
        && item.endsWith(':trigger_eligibility_unknown_no_sample')),
      row.effect + ' must prevent deterministic one-ply ranking; uncertainty='
        + JSON.stringify(uncertainty) + '; event=' + JSON.stringify(event));
      assert.equal(event.label, row.name);
      assert.equal(event.status, 'unknown_probability');
      assert.equal(event.triggered, null);
      assert.equal(event.recipientId, null);
      assert.equal(event.applied.status, 'trigger_eligibility_unknown_no_sample');
      assert.equal(event.applied.reason, row.reason);
      assert.equal(event.applied.sampled, false);
      assert.equal(Object.hasOwn(event, 'probability'), false);
    }
    assert.ok(uncertainty.some(item => item.includes('unregistered_passive_effect')
      && item.endsWith(':unsupported_proc_effect')),
    'the deterministic uncertainty ledger must preserve the stable unregistered effect ID and unresolved status');
    const unregisteredEvent = deterministic.rankedActions[0].deterministic.stateDelta.procEvents.find(proc =>
      proc.effect === 'unregistered_passive_effect'
    );
    assert.ok(unregisteredEvent, 'the deterministic Engine event must retain the stable unregistered effect ID');
    assert.equal(unregisteredEvent.label, 'Unregistered caller proc');
    assert.equal(unregisteredEvent.status, 'unsupported_proc_effect');
    assert.equal(unregisteredEvent.triggered, null);
    assert.equal(unregisteredEvent.recipientId, null);
    assert.equal(unregisteredEvent.applied.reason, 'effect_not_registered_no_sample');
    assert.equal(deterministic.rankedActions[0].decisionScore, null);
    assert.equal(deterministic.rankedActions[0].decisionBasis, 'unresolved_proc_outcome_abstention');
  }

  await assert.rejects(policy.chooseStrategicMoveStochastic({
    state: { combatants: [actor, target] },
    actorId: actor.id,
    legalActions: [action],
    transitionAction: createNativeActionTransition(),
    maxPlies: 1,
    maxScenarios: 2,
    minimumInfoSetScenarios: 2,
    informationMode: 'full_information',
    nodeBudget: 4,
    randomSeed: 81016
  }), error => error.code === 'STRATEGY_UNRESOLVED_MECHANICS'
    && error.uncertainty.some(item => item === 'Keraunion estimate-only')
    && error.uncertainty.some(item => item === 'Cleric Passive')
    && error.uncertainty.some(item => item.includes('trigger_eligibility_unknown_no_sample'))
    && error.uncertainty.some(item => item.includes('unregistered_passive_effect')
      && item.endsWith(':unsupported_proc_effect')),
  'stochastic strategic move policy must also abstain rather than rank unresolved proc effects');
  console.log('Unknown-trigger proc policy passed: six named unknown-trigger effects and unregistered effects never sample caller chances, mutate combatants or invent recipients; both deterministic and stochastic Strategic Move consumers abstain.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
