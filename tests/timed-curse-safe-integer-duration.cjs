'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

function fighter(id, side) {
  return api.effects.makeCombatant({
    id, side, maxHP: 100000, hp: 100000, shield: 0,
    attackCore: 100, attackEquipment: 20,
    defenseCore: 50, defenseEquipment: 10,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, class: 'Warrior', chaosMarks: 0
  });
}

const unsafeDurations = [2 ** 53, 2 ** 54];

// Direct effect consumers and the shared timed-modifier primitive must reject
// clocks that cannot be reliably decremented by advanceApplierAction().
for (const turns of unsafeDurations) {
  const target = { id: 'timed-curse-direct-' + String(turns), effects: [] };
  assert.throws(() => api.effects.applyTimedModifier(target, 'attack_core', 0.80, turns),
    error => error instanceof TypeError && /Invalid timed modifier/.test(error.message));
  assert.deepEqual(target.effects, [], 'unsafe generic modifier duration must not append a row');

  assert.throws(() => api.effects.applyCritCurse(target, { turns }),
    error => error instanceof TypeError && /Invalid critical curse/.test(error.message));
  assert.deepEqual(target.effects, [], 'unsafe critical-curse duration must not append either penalty');

  assert.throws(() => api.effects.applyVarkhorynCurse(target, { curse: 'attack_down', turns }),
    error => error instanceof TypeError && /positive safe integer/.test(error.message));
  assert.deepEqual(target.effects, [], 'unsafe Varkhoryn duration must not append a timed modifier');
}

// The maintained Engine must reject both proc durations before primary damage,
// shield/resource work or any other participant mutation.
for (const effect of ['crit_curse', 'varkhoryn_curse']) {
  for (const duration of unsafeDurations) {
    const eventKey = effect + '-unsafe-duration-' + String(duration);
    const attacker = fighter(eventKey + '-attacker', 'ally');
    const defender = fighter(eventKey + '-defender', 'enemy');
    const before = structuredClone([attacker, defender]);
    const proc = {
      name: eventKey,
      chance: 1,
      effect,
      duration
    };
    if (effect === 'varkhoryn_curse') proc.curse = 'attack_down';

    assert.throws(() => api.engine.resolveAttack({
      attacker, defender, skill: { name: 'Slash' }, eventKey,
      rng: new api.triggers.RandomStream(56220),
      procConfig: [proc],
      combatants: [attacker, defender],
      resourceTransition: null,
      riderOutcomes: {}
    }), error => error instanceof TypeError
      && error.code === 'STRATEGY_STATUS_PROC_INPUT_INVALID'
      && error.effect === effect
      && error.field === 'duration'
      && /positive safe integer/.test(error.message));
    assert.deepEqual([attacker, defender], before,
      effect + ' unsafe duration must fail before exchange mutation');
  }
}

// Ordinary safe two-turn durations retain the existing effect behavior.
{
  const attacker = fighter('crit-curse-safe-duration-attacker', 'ally');
  const defender = fighter('crit-curse-safe-duration-defender', 'enemy');
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' },
    eventKey: 'crit-curse-safe-duration',
    rng: new api.triggers.RandomStream(56221),
    procConfig: [{ name: 'crit-curse-safe-duration', chance: 1, effect: 'crit_curse', duration: 2 }],
    combatants: [attacker, defender],
    resourceTransition: null,
    riderOutcomes: {}
  });
  assert.equal(result.procs.find(row => row.effect === 'crit_curse').applied.turns, 2);
  assert.equal(defender.effects.filter(row => row.turns === 2).length, 2);
}

{
  const attacker = fighter('varkhoryn-safe-duration-attacker', 'ally');
  const defender = fighter('varkhoryn-safe-duration-defender', 'enemy');
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' },
    eventKey: 'varkhoryn-safe-duration',
    rng: new api.triggers.RandomStream(56222),
    procConfig: [{
      name: 'varkhoryn-safe-duration', chance: 1, effect: 'varkhoryn_curse',
      curse: 'attack_down', duration: 2
    }],
    combatants: [attacker, defender],
    resourceTransition: null,
    riderOutcomes: {}
  });
  assert.equal(result.procs.find(row => row.effect === 'varkhoryn_curse').applied.turns, 2);
  assert.equal(defender.effects.some(row => row.key === 'attack_core' && row.turns === 2), true);
}

// Direct curse helpers consume caller options only through own data
// descriptors. Accessors/inherited fields must fail before either modifiers or
// status state are changed, and a conflicting Proxy [[Get]] cannot replace a
// value already captured by its own descriptor.
for (const method of ['critical', 'varkhoryn']) {
  const optionFields = method === 'critical'
    ? ['chancePenalty', 'damagePenalty', 'turns', 'source']
    : ['curse', 'turns', 'source'];
  for (const field of optionFields) {
    let getterCalls = 0;
    const options = method === 'critical'
      ? { chancePenalty: 0.3, damagePenalty: 0.6, turns: 2, source: 'captured' }
      : { curse: 'attack_down', turns: 2, source: 'captured' };
    Object.defineProperty(options, field, {
      configurable: true, enumerable: true,
      get() {
        getterCalls += 1;
        return field === 'turns' ? 2 : field === 'curse' ? 'attack_down'
          : field === 'source' ? 'getter-source' : 0.1;
      }
    });
    const target = { id: method + '-own-accessor-' + field, effects: [] };
    assert.throws(() => method === 'critical'
      ? api.effects.applyCritCurse(target, options)
      : api.effects.applyVarkhorynCurse(target, options), TypeError);
    assert.equal(getterCalls, 0, method + ' own ' + field + ' getter must not execute');
    assert.deepEqual(target.effects, [], method + ' own ' + field + ' accessor must not append any modifier');
  }

  for (const field of optionFields) {
    let getterCalls = 0;
    const defaults = method === 'critical'
      ? { chancePenalty: 0.3, damagePenalty: 0.6, turns: 2, source: 'captured' }
      : { curse: 'attack_down', turns: 2, source: 'captured' };
    const prototype = {};
    Object.defineProperty(prototype, field, {
      configurable: true,
      get() {
        getterCalls += 1;
        return field === 'turns' ? 2 : field === 'curse' ? 'attack_down'
          : field === 'source' ? 'inherited-source' : 0.1;
      }
    });
    const options = Object.create(prototype);
    for (const [key, value] of Object.entries(defaults)) {
      if (key === field) continue;
      Object.defineProperty(options, key, {
        value, enumerable: true, configurable: true, writable: true
      });
    }
    const target = { id: method + '-inherited-' + field, effects: [] };
    assert.throws(() => method === 'critical'
      ? api.effects.applyCritCurse(target, options)
      : api.effects.applyVarkhorynCurse(target, options), TypeError);
    assert.equal(getterCalls, 0, method + ' inherited ' + field + ' getter must not execute');
    assert.deepEqual(target.effects, [], method + ' inherited ' + field + ' accessor must not mutate target');
  }
}

{
  let getterCalls = 0;
  const proxy = new Proxy({
    chancePenalty: 0.3, damagePenalty: 0.6, turns: 2, source: 'own-data-source'
  }, {
    get(target, key, receiver) {
      getterCalls += 1;
      if (key === 'turns') return Number.MAX_SAFE_INTEGER;
      if (key === 'source') return 'conflicting-proxy-source';
      return Reflect.get(target, key, receiver);
    }
  });
  const target = { id: 'critical-curse-proxy-own-snapshot', effects: [] };
  const result = api.effects.applyCritCurse(target, proxy);
  assert.equal(getterCalls, 0);
  assert.equal(result.turns, 2);
  assert.equal(result.source, 'own-data-source');
  assert.deepEqual(target.effects.map(row => [row.key, row.turns, row.source]), [
    ['crit_chance_add', 2, 'own-data-source'],
    ['crit_damage_add', 2, 'own-data-source']
  ]);
}

{
  let getterCalls = 0;
  const proxy = new Proxy({
    curse: 'attack_down', turns: 2, source: 'own-data-source'
  }, {
    get(target, key, receiver) {
      getterCalls += 1;
      if (key === 'turns') return Number.MAX_SAFE_INTEGER;
      if (key === 'curse') return 'poison';
      if (key === 'source') return 'conflicting-proxy-source';
      return Reflect.get(target, key, receiver);
    }
  });
  const target = { id: 'varkhoryn-curse-proxy-own-snapshot', effects: [] };
  const result = api.effects.applyVarkhorynCurse(target, proxy);
  assert.equal(getterCalls, 0);
  assert.equal(result.curse, 'attack_down');
  assert.equal(result.turns, 2);
  assert.equal(result.source, 'own-data-source');
  assert.deepEqual(target.effects.map(row => [row.key, row.turns, row.source]), [
    ['attack_core', 2, 'own-data-source']
  ]);
}

// Missing option defaults are supported without invoking an arbitrary Proxy
// has trap. Inherited descriptors remain rejected by the prototype walk.
for (const method of ['critical', 'varkhoryn']) {
  let hasTrapCalls = 0;
  const options = method === 'critical'
    ? { chancePenalty: 0.3, damagePenalty: 0.6, turns: 2 }
    : { curse: 'attack_down', turns: 2 };
  const proxy = new Proxy(options, {
    has() {
      hasTrapCalls += 1;
      throw new Error('unexpected Proxy has trap');
    }
  });
  const target = fighter('curse-proxy-missing-source-' + method, 'enemy');
  const result = method === 'critical'
    ? api.effects.applyCritCurse(target, proxy)
    : api.effects.applyVarkhorynCurse(target, proxy);
  assert.equal(hasTrapCalls, 0, method + ' absent source must not execute a Proxy has trap');
  assert.equal(result.source, 'Varkhoryn');
  assert.equal(target.effects.length, method === 'critical' ? 2 : 1);
}

// Prototype inspection failures are typed rejections before any recipient
// change. Both a Proxy options getPrototypeOf trap and a Proxy prototype's
// getOwnPropertyDescriptor trap must be caught without consulting [[Has]].
{
  let prototypeTrapCalls = 0;
  const options = new Proxy({
    chancePenalty: 0.3,
    damagePenalty: 0.6,
    turns: 2
  }, {
    getPrototypeOf() {
      prototypeTrapCalls += 1;
      throw new Error('prototype inspection unavailable');
    }
  });
  const target = fighter('critical-curse-prototype-trap', 'enemy');
  const before = structuredClone(target);
  assert.throws(() => api.effects.applyCritCurse(target, options), TypeError);
  assert.equal(prototypeTrapCalls, 1);
  assert.deepEqual(target, before);
}
{
  let descriptorTrapCalls = 0;
  const hostilePrototype = new Proxy({}, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'source') {
        descriptorTrapCalls += 1;
        throw new Error('prototype descriptor inspection unavailable');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const options = Object.assign(Object.create(hostilePrototype), {
    curse: 'attack_down',
    turns: 2
  });
  const target = fighter('varkhoryn-prototype-descriptor-trap', 'enemy');
  const before = structuredClone(target);
  assert.throws(() => api.effects.applyVarkhorynCurse(target, options), TypeError);
  assert.equal(descriptorTrapCalls, 1);
  assert.deepEqual(target, before);
}

// Hostile prototype chains must fail closed in finite time. A self-returning
// Proxy is detected as a cycle; a chain of fresh Proxy prototypes is stopped by
// the fixed depth ceiling. Both checks happen before recipient mutation.
{
  let selfPrototypeTrapCalls = 0;
  let selfOptions;
  selfOptions = new Proxy({
    chancePenalty: 0.3,
    damagePenalty: 0.6,
    turns: 2
  }, {
    getPrototypeOf() {
      selfPrototypeTrapCalls += 1;
      return selfOptions;
    }
  });
  const target = fighter('critical-curse-self-prototype-cycle', 'enemy');
  const before = structuredClone(target);
  assert.throws(() => api.effects.applyCritCurse(target, selfOptions),
    error => error instanceof TypeError && error.message === 'Invalid critical curse');
  assert.equal(selfPrototypeTrapCalls, 1,
    'self-returning prototype must be detected after one prototype trap');
  assert.deepEqual(target, before,
    'self-returning prototype rejection must occur before either critical modifier is written');
}
{
  let freshPrototypeTrapCalls = 0;
  function makeFreshPrototype() {
    return new Proxy({}, {
      getPrototypeOf() {
        freshPrototypeTrapCalls += 1;
        return makeFreshPrototype();
      }
    });
  }
  const options = new Proxy({
    curse: 'attack_down',
    turns: 2
  }, {
    getPrototypeOf() {
      freshPrototypeTrapCalls += 1;
      return makeFreshPrototype();
    }
  });
  const target = fighter('varkhoryn-fresh-prototype-depth-limit', 'enemy');
  const before = structuredClone(target);
  assert.throws(() => api.effects.applyVarkhorynCurse(target, options),
    error => error instanceof TypeError && error.message === 'Invalid critical curse');
  assert.ok(freshPrototypeTrapCalls > 1 && freshPrototypeTrapCalls <= 33,
    'fresh-prototype chain must be stopped by the 32-level bound with a finite trap count');
  assert.deepEqual(target, before,
    'fresh-prototype depth rejection must not mutate the Varkhoryn recipient');
}

// A well-formed but unrecognized outcome remains an explicit unresolved string
// disposition rather than being coerced, sampled or applied.
{
  const target = fighter('varkhoryn-unknown-string-outcome', 'enemy');
  const before = structuredClone(target);
  assert.deepEqual(api.effects.applyVarkhorynCurse(target, {
    curse: 'unobserved_named_outcome',
    turns: 1
  }), {
    applied: false,
    status: 'unknown_curse_outcome',
    curse: 'unobserved_named_outcome'
  });
  assert.deepEqual(target, before);
}

// The direct helpers must not let malformed source labels or non-string
// Varkhoryn outcome values escape into timed rows or unresolved diagnostics.
for (const source of [{ label: 'caller-object' }, Symbol('source'), 42]) {
  for (const method of ['critical', 'varkhoryn']) {
    const target = fighter('curse-invalid-source-' + method + '-' + String(typeof source), 'enemy');
    const options = method === 'critical'
      ? { chancePenalty: 0.3, damagePenalty: 0.6, turns: 2, source }
      : { curse: 'attack_down', turns: 2, source };
    const before = structuredClone(target);
    assert.throws(() => method === 'critical'
      ? api.effects.applyCritCurse(target, options)
      : api.effects.applyVarkhorynCurse(target, options), TypeError);
    assert.deepEqual(target, before, method + ' invalid source must reject before mutation');
  }
}
{
  let coercionGetterCalls = 0;
  const malformedCurse = {};
  Object.defineProperty(malformedCurse, 'toString', {
    get() {
      coercionGetterCalls += 1;
      return () => 'attack_down';
    }
  });
  const target = fighter('varkhoryn-non-string-outcome', 'enemy');
  const before = structuredClone(target);
  assert.throws(() => api.effects.applyVarkhorynCurse(target, {
    curse: malformedCurse,
    turns: 2
  }), TypeError);
  assert.equal(coercionGetterCalls, 0, 'non-string outcome must be rejected without coercion');
  assert.deepEqual(target, before, 'non-string outcome must not mutate the recipient');
}

console.log('Timed curse duration contract passed: unsafe direct and Engine clocks reject before mutation; safe durations remain applicable.');
