
'use strict';

/**
 * Recovered user-configured game-AI behavior model (R2.9.5/R2.9.8), integrated
 * with the native R375 actor-observable legal-action boundary.
 *
 * Important contract:
 * - Rotation controls preference/order, never legality. Only current native
 *   candidate handles can be returned.
 * - Explicit saved six-slot patterns (including blanks) are supported.
 * - Historical action sequences can be used to infer consistent patterns.
 * - The old per-unit skip-if-active semantics are retained only for the five
 *   evidence-backed skill durations below.
 * - Target types are observational priors, not an authenticated server rule.
 * - This is a configurable game-managed/timeout opponent proxy. It is not
 *   claimed to reproduce manually controlled humans or every server policy.
 */

const { getSkill, skillBook } = __require('src/core/skill_rules.js');
const { applySkillHeal } = __require('src/core/effects.js');
const crypto = nativeRequire('crypto');

const SKIP_DURATION_OWN_ACTIONS = Object.freeze({
  'Warrior Aura': 2,
  'Ironclad Strike': 2,
  'Blood Pact': 2,
  'Taunt': 1,
  'Sanctified Breach': 1
});
const SKIP_FLAG_PRIOR = 0.25;
const MAX_ROTATION_SLOTS = 6;
const TARGET_RANDOMIZATION_PROTOCOL = 'sha256_policy_seed_actor_ply_target_type_canonical_slot_key_order_r376_v2';
const TARGET_TYPES = Object.freeze([
  'dyn_low', 'st_low', 'st_rand', 'st_front', 'st_mage', 'st_cleric', 'st_high'
]);
const POISONED_TARGET_DIRECT_DAMAGE_RIDER_FIELDS = Object.freeze([
  'poisonedTargetMaxHpDamage'
]);
const POISONED_TARGET_CRIT_DAMAGE_RIDER_FIELD = 'poisonedCritDamageBonus';
const R384_POISON_SYNERGY_POLICY_VERSION = 'r384-poisoned-target-synergy-v1';
const R386_SHIELD_SYNERGY_POLICY_VERSION = 'r386-shield-aware-target-synergy-v1';
const R387_FINAL_SENTENCE_LIFESTEAL_POLICY_VERSION = 'r387-final-sentence-poisoned-lifesteal-v1';
const R388_MAX_HP_RIDER_VALUE_POLICY_VERSION = 'r388-max-hp-rider-target-value-v1';
const R391_APPLIED_HEAL_POLICY_VERSION = 'r391-applied-heal-value-v1';
const R394_REVIVE_RESOURCE_FRACTION_POLICY_VERSION = 'r394-revive-highest-resource-fraction-v1';
const R395_COMPOUND_TARGET_VALUE_POLICY_VERSION = 'r395-compound-target-value-policy-v1';

// R391 evaluates caller-supplied selector input before applying its own-data
// recipient read sets. Capture the intrinsic surface at module initialization
// and detach the complete decision input before the maintained R376 selector
// or any R391 policy helper can inspect it.
const R391_INPUT_INTRINSICS = (() => {
  const objectGetPrototypeOf = Object.getPrototypeOf;
  const objectGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const objectDefineProperty = Object.defineProperty;
  const objectCreate = Object.create;
  const objectIs = Object.is;
  const reflectOwnKeys = Reflect.ownKeys;
  const reflectApply = Reflect.apply;
  const hasOwnProperty = Object.prototype.hasOwnProperty;
  const arrayIsArray = Array.isArray;
  const ArrayConstructor = Array;
  const NumberConstructor = Number;
  const numberIsSafeInteger = Number.isSafeInteger;
  const ErrorConstructor = Error;
  const TypeErrorConstructor = TypeError;
  const objectPrototype = Object.prototype;
  const arrayPrototype = Array.prototype;
  const structuredClone = globalThis.structuredClone;

  const arrayIteratorPrototype = objectGetPrototypeOf(
    reflectApply(Array.prototype[Symbol.iterator], [], [])
  );
  const mapIteratorPrototype = objectGetPrototypeOf(
    reflectApply(Map.prototype.entries, new Map(), [])
  );
  const setIteratorPrototype = objectGetPrototypeOf(
    reflectApply(Set.prototype.values, new Set(), [])
  );
  const iteratorBasePrototype = objectGetPrototypeOf(arrayIteratorPrototype);

  const prototypeTargets = [
    objectPrototype, arrayPrototype, arrayIteratorPrototype,
    Map.prototype, mapIteratorPrototype, Set.prototype, setIteratorPrototype,
    iteratorBasePrototype, String.prototype, Number.prototype,
    Boolean.prototype, Function.prototype, Date.prototype, RegExp.prototype,
    Error.prototype, TypeError.prototype, RangeError.prototype, Promise.prototype
  ];
  const constructorTargets = [
    Object, Array, Map, Set, String, Number, Boolean,
    Function, Date, RegExp, Math, JSON, Reflect,
    Error, TypeError, RangeError, Promise
  ];
  const globalNames = [
    'Object', 'Array', 'Map', 'Set', 'String', 'Number', 'Boolean',
    'Function', 'Date', 'RegExp', 'Math', 'JSON', 'Reflect',
    'Error', 'TypeError', 'RangeError', 'Promise', 'structuredClone'
  ];

  function captureDescriptorSet(target) {
    const keys = reflectOwnKeys(target);
    const descriptors = new ArrayConstructor(keys.length);
    for (let index = 0; index < keys.length; index += 1) {
      objectDefineProperty(descriptors, '' + index, {
        value: objectGetOwnPropertyDescriptor(target, keys[index]),
        enumerable: true, configurable: true, writable: true
      });
    }
    return { target, prototype: objectGetPrototypeOf(target), keys, descriptors };
  }

  const prototypeSnapshots = new ArrayConstructor(prototypeTargets.length);
  for (let index = 0; index < prototypeTargets.length; index += 1) {
    objectDefineProperty(prototypeSnapshots, '' + index, {
      value: captureDescriptorSet(prototypeTargets[index]),
      enumerable: true, configurable: true, writable: true
    });
  }
  const constructorSnapshots = new ArrayConstructor(constructorTargets.length);
  for (let index = 0; index < constructorTargets.length; index += 1) {
    objectDefineProperty(constructorSnapshots, '' + index, {
      value: captureDescriptorSet(constructorTargets[index]),
      enumerable: true, configurable: true, writable: true
    });
  }
  const globalDescriptors = new ArrayConstructor(globalNames.length);
  for (let index = 0; index < globalNames.length; index += 1) {
    objectDefineProperty(globalDescriptors, '' + index, {
      value: objectGetOwnPropertyDescriptor(globalThis, globalNames[index]),
      enumerable: true, configurable: true, writable: true
    });
  }

  return {
    objectGetPrototypeOf, objectGetOwnPropertyDescriptor, objectDefineProperty,
    objectCreate, objectIs, reflectOwnKeys, reflectApply, hasOwnProperty,
    arrayIsArray, ArrayConstructor, NumberConstructor, numberIsSafeInteger,
    ErrorConstructor, TypeErrorConstructor, objectPrototype, arrayPrototype,
    structuredClone,
    prototypeSnapshots, constructorSnapshots, globalNames, globalDescriptors
  };
})();

const R391_SNAPSHOT_FAILURE = Object.freeze({ r391SnapshotFailure: true });

function r391HasOwn(value, key) {
  return R391_INPUT_INTRINSICS.reflectApply(
    R391_INPUT_INTRINSICS.hasOwnProperty, value, [key]
  );
}

function r391Append(array, value) {
  R391_INPUT_INTRINSICS.objectDefineProperty(array, '' + array.length, {
    value, enumerable: true, configurable: true, writable: true
  });
  return array;
}

function r391SameDescriptor(current, expected) {
  if (!current || !expected
      || current.enumerable !== expected.enumerable
      || current.configurable !== expected.configurable) return false;
  const currentIsData = r391HasOwn(current, 'value');
  const expectedIsData = r391HasOwn(expected, 'value');
  if (currentIsData !== expectedIsData) return false;
  if (currentIsData) {
    return R391_INPUT_INTRINSICS.objectIs(current.value, expected.value)
      && current.writable === expected.writable;
  }
  return current.get === expected.get && current.set === expected.set;
}

function r391DescriptorSetIntact(snapshot) {
  if (R391_INPUT_INTRINSICS.objectGetPrototypeOf(snapshot.target) !== snapshot.prototype) {
    return false;
  }
  const currentKeys = R391_INPUT_INTRINSICS.reflectOwnKeys(snapshot.target);
  if (currentKeys.length !== snapshot.keys.length) return false;
  for (let index = 0; index < snapshot.keys.length; index += 1) {
    let found = false;
    for (let currentIndex = 0; currentIndex < currentKeys.length; currentIndex += 1) {
      if (R391_INPUT_INTRINSICS.objectIs(currentKeys[currentIndex], snapshot.keys[index])) {
        found = true;
        break;
      }
    }
    if (!found) return false;
    const current = R391_INPUT_INTRINSICS.objectGetOwnPropertyDescriptor(
      snapshot.target, snapshot.keys[index]
    );
    if (!r391SameDescriptor(current, snapshot.descriptors[index])) return false;
  }
  return true;
}

function r391InputIntrinsicsIntact() {
  const groups = [
    R391_INPUT_INTRINSICS.prototypeSnapshots,
    R391_INPUT_INTRINSICS.constructorSnapshots
  ];
  for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
    const snapshots = groups[groupIndex];
    for (let index = 0; index < snapshots.length; index += 1) {
      if (!r391DescriptorSetIntact(snapshots[index])) return false;
    }
  }
  for (let index = 0; index < R391_INPUT_INTRINSICS.globalNames.length; index += 1) {
    const current = R391_INPUT_INTRINSICS.objectGetOwnPropertyDescriptor(
      globalThis, R391_INPUT_INTRINSICS.globalNames[index]
    );
    if (!r391SameDescriptor(current, R391_INPUT_INTRINSICS.globalDescriptors[index])) {
      return false;
    }
  }
  return true;
}

function r391SnapshotOwnDataTree(value, readSet, ancestors, budget, depth) {
  if (value === null || value === undefined
      || typeof value === 'string' || typeof value === 'boolean'
      || typeof value === 'number' || typeof value === 'bigint') return value;
  if (typeof value !== 'object' || depth > 24 || budget.nodes >= 12000) {
    return R391_SNAPSHOT_FAILURE;
  }
  for (let index = 0; index < ancestors.length; index += 1) {
    if (ancestors[index] === value) return R391_SNAPSHOT_FAILURE;
  }
  budget.nodes += 1;

  let isArray;
  let prototype;
  let keys;
  try {
    isArray = R391_INPUT_INTRINSICS.arrayIsArray(value);
    prototype = R391_INPUT_INTRINSICS.objectGetPrototypeOf(value);
    keys = R391_INPUT_INTRINSICS.reflectOwnKeys(value);
  } catch (_error) {
    return R391_SNAPSHOT_FAILURE;
  }

  r391Append(ancestors, value);
  let output;
  const descriptors = new R391_INPUT_INTRINSICS.ArrayConstructor(keys.length);

  if (isArray) {
    if (prototype !== R391_INPUT_INTRINSICS.arrayPrototype) {
      ancestors.length -= 1;
      return R391_SNAPSHOT_FAILURE;
    }
    let lengthDescriptor;
    try {
      lengthDescriptor = R391_INPUT_INTRINSICS.objectGetOwnPropertyDescriptor(value, 'length');
    } catch (_error) {
      ancestors.length -= 1;
      return R391_SNAPSHOT_FAILURE;
    }
    if (!lengthDescriptor || !r391HasOwn(lengthDescriptor, 'value')
        || !R391_INPUT_INTRINSICS.numberIsSafeInteger(lengthDescriptor.value)
        || lengthDescriptor.value < 0 || lengthDescriptor.value > 10000
        || keys.length !== lengthDescriptor.value + 1) {
      ancestors.length -= 1;
      return R391_SNAPSHOT_FAILURE;
    }
    const length = lengthDescriptor.value;
    let hasLength = false;
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      const key = keys[keyIndex];
      if (key === 'length') {
        hasLength = true;
        R391_INPUT_INTRINSICS.objectDefineProperty(descriptors, '' + keyIndex, {
          value: { key: 'length', descriptor: lengthDescriptor },
          enumerable: true, configurable: true, writable: true
        });
        continue;
      }
      if (typeof key !== 'string' || !/^(?:0|[1-9]\d*)$/.test(key)
          || R391_INPUT_INTRINSICS.NumberConstructor(key) >= length) {
        ancestors.length -= 1;
        return R391_SNAPSHOT_FAILURE;
      }
    }
    if (!hasLength) {
      ancestors.length -= 1;
      return R391_SNAPSHOT_FAILURE;
    }
    output = new R391_INPUT_INTRINSICS.ArrayConstructor(length);
    for (let index = 0; index < length; index += 1) {
      const key = '' + index;
      let descriptor;
      try {
        descriptor = R391_INPUT_INTRINSICS.objectGetOwnPropertyDescriptor(value, key);
      } catch (_error) {
        ancestors.length -= 1;
        return R391_SNAPSHOT_FAILURE;
      }
      if (!descriptor || descriptor.enumerable !== true || !r391HasOwn(descriptor, 'value')) {
        ancestors.length -= 1;
        return R391_SNAPSHOT_FAILURE;
      }
      R391_INPUT_INTRINSICS.objectDefineProperty(descriptors, '' + index, {
        value: { key, descriptor },
        enumerable: true, configurable: true, writable: true
      });
      const child = r391SnapshotOwnDataTree(
        descriptor.value, readSet, ancestors, budget, depth + 1
      );
      if (child === R391_SNAPSHOT_FAILURE) {
        ancestors.length -= 1;
        return R391_SNAPSHOT_FAILURE;
      }
      R391_INPUT_INTRINSICS.objectDefineProperty(output, key, {
        value: child, enumerable: true, configurable: true, writable: true
      });
    }
    r391Append(readSet, {
      target: value, prototype, keys, descriptors, isArray: true
    });
  } else {
    if (prototype !== R391_INPUT_INTRINSICS.objectPrototype && prototype !== null
        || keys.length > 512) {
      ancestors.length -= 1;
      return R391_SNAPSHOT_FAILURE;
    }
    output = R391_INPUT_INTRINSICS.objectCreate(null);
    for (let index = 0; index < keys.length; index += 1) {
      const key = keys[index];
      if (typeof key !== 'string') {
        ancestors.length -= 1;
        return R391_SNAPSHOT_FAILURE;
      }
      let descriptor;
      try {
        descriptor = R391_INPUT_INTRINSICS.objectGetOwnPropertyDescriptor(value, key);
      } catch (_error) {
        ancestors.length -= 1;
        return R391_SNAPSHOT_FAILURE;
      }
      if (!descriptor || descriptor.enumerable !== true || !r391HasOwn(descriptor, 'value')) {
        ancestors.length -= 1;
        return R391_SNAPSHOT_FAILURE;
      }
      R391_INPUT_INTRINSICS.objectDefineProperty(descriptors, '' + index, {
        value: { key, descriptor },
        enumerable: true, configurable: true, writable: true
      });
      const child = r391SnapshotOwnDataTree(
        descriptor.value, readSet, ancestors, budget, depth + 1
      );
      if (child === R391_SNAPSHOT_FAILURE) {
        ancestors.length -= 1;
        return R391_SNAPSHOT_FAILURE;
      }
      R391_INPUT_INTRINSICS.objectDefineProperty(output, key, {
        value: child, enumerable: true, configurable: true, writable: true
      });
    }
    r391Append(readSet, {
      target: value, prototype, keys, descriptors, isArray: false
    });
  }

  ancestors.length -= 1;
  return output;
}

function r391ReadSetStillCurrent(readSet) {
  for (let index = 0; index < readSet.length; index += 1) {
    const entry = readSet[index];
    try {
      if (R391_INPUT_INTRINSICS.objectGetPrototypeOf(entry.target) !== entry.prototype) {
        return false;
      }
      const keys = R391_INPUT_INTRINSICS.reflectOwnKeys(entry.target);
      if (keys.length !== entry.keys.length) return false;
      for (let keyIndex = 0; keyIndex < entry.keys.length; keyIndex += 1) {
        if (!R391_INPUT_INTRINSICS.objectIs(keys[keyIndex], entry.keys[keyIndex])) return false;
        const expected = entry.descriptors[keyIndex];
        const current = R391_INPUT_INTRINSICS.objectGetOwnPropertyDescriptor(
          entry.target, expected.key
        );
        if (!r391SameDescriptor(current, expected.descriptor)) return false;
      }
    } catch (_error) {
      return false;
    }
  }
  return true;
}

function r391SelectorInputInvalid() {
  const error = new R391_INPUT_INTRINSICS.TypeErrorConstructor(
    'R391 selector input must be a stable bounded plain own-data snapshot without Proxy objects'
  );
  R391_INPUT_INTRINSICS.objectDefineProperty(error, 'code', {
    value: 'R391_SELECTOR_INPUT_INVALID',
    enumerable: true, configurable: true, writable: true
  });
  return error;
}

function r391SnapshotSelectorInput(input) {
  const readSet = new R391_INPUT_INTRINSICS.ArrayConstructor();
  const snapshot = r391SnapshotOwnDataTree(input, readSet, [], { nodes: 0 }, 0);
  if (snapshot === R391_SNAPSHOT_FAILURE
      || !r391ReadSetStillCurrent(readSet)
      || !r391InputIntrinsicsIntact()
      || snapshot === null || typeof snapshot !== 'object'
      || R391_INPUT_INTRINSICS.arrayIsArray(snapshot)) {
    throw r391SelectorInputInvalid();
  }

  // A Proxy can mutate an already-visited descendant from a later parent
  // descriptor callback during read-set verification. No finite ordering of
  // descriptor rechecks can prove stability while arbitrary Proxy callbacks
  // remain in the graph. The bounded own-data walk above rejects accessors,
  // symbols, exotic prototypes, cycles and oversized input before this probe,
  // so structuredClone cannot invoke caller getters here. The structured-clone
  // algorithm rejects Proxy objects (including nested Proxies); run the
  // captured intrinsic only after the descriptor walk has completed and fail
  // closed when any Proxy is present. A successful probe makes the validated
  // synchronous source graph callback-free for all subsequent reads.
  try {
    if (typeof R391_INPUT_INTRINSICS.structuredClone !== 'function') {
      throw new R391_INPUT_INTRINSICS.TypeErrorConstructor('structuredClone unavailable');
    }
    R391_INPUT_INTRINSICS.structuredClone(input);
  } catch (_proxyOrCloneError) {
    throw r391SelectorInputInvalid();
  }
  if (!r391InputIntrinsicsIntact()) throw r391SelectorInputInvalid();
  return snapshot;
}

const TARGET_PRIOR = Object.freeze({
  dyn_low: 0.212,
  st_low: 0.485,
  st_rand: 0.285,
  st_front: 0.01,
  st_mage: 0.01,
  st_cleric: 0.01,
  st_high: 0.01
});
const TARGET_NOISE = Object.freeze({
  dyn_low: 0.075,
  st_low: 0.046,
  st_rand: 0.01,
  st_front: 0.01,
  st_mage: 0.10,
  st_cleric: 0.01,
  st_high: 0.01
});
const TARGET_NOISE_UNKNOWN_PREVIOUS = Object.freeze({
  dyn_low: 0.075,
  st_low: 0.05,
  st_rand: 0.01,
  st_front: 0.01,
  st_mage: 0.05,
  st_cleric: 0.01,
  st_high: 0.01
});
const TARGET_LEAVE_RATE = 0.068;
const LEGACY_UNSEEN_ULTIMATE_PRIORS = Object.freeze({
  solo: Object.freeze({
    foe: Object.freeze({ Archer: 0.630, Assassin: 0.297, Berserker: 0.189, 'Grand Mage': 0.026,
      Inquisitor: 0.168, 'Magic Knight': 0.360, Paladin: 0.012, Saint: 0.058 }),
    mine: Object.freeze({ Archer: 0.633, Assassin: 0.400, Berserker: 0.336, 'Grand Mage': 0.089,
      Inquisitor: 0.225, 'Magic Knight': 0.471, Paladin: 0.033, Saint: 0.092 })
  }),
  team: Object.freeze({
    foe: Object.freeze({ Archer: 0.580, Assassin: 0.252, Berserker: 0.039, 'Grand Mage': 0.117,
      Inquisitor: 0.134, 'Magic Knight': 0.253, Paladin: 0.032, Saint: 0.030 }),
    mine: Object.freeze({ Archer: 0.525, Assassin: 0.247, Berserker: 0.080, 'Grand Mage': 0.207,
      Inquisitor: 0.043, 'Magic Knight': 0.207, Paladin: 0.095, Saint: 0.008 })
  })
});
const ROLE_BY_CLASS = Object.freeze({
  'Grand Mage': 'Mage', 'Magic Knight': 'Mage', Paladin: 'Warrior',
  Berserker: 'Warrior', Saint: 'Cleric', Inquisitor: 'Cleric',
  Assassin: 'Hunter', Archer: 'Hunter'
});

function isRecord(value) { return value != null && typeof value === 'object' && !Array.isArray(value); }
function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (!isRecord(value)) return value;
  const out = {};
  for (const key of Object.keys(value).sort()) out[key] = stableValue(value[key]);
  return out;
}
function stableJson(value) { return JSON.stringify(stableValue(value)); }
function sha256(value) { return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex'); }
function hashConfig(value) { return sha256(stableJson(value)); }
function makeRng(seed) {
  let state = (Number(seed) >>> 0) || 0x9e3779b9;
  return function rng() {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function chooseWeighted(rows, rng) {
  const valid = rows.filter(row => Number.isFinite(row.weight) && row.weight > 0);
  const total = valid.reduce((sum, row) => sum + row.weight, 0);
  if (!(total > 0)) return null;
  let draw = rng() * total;
  for (const row of valid) {
    draw -= row.weight;
    if (draw <= 0) return row.value;
  }
  return valid[valid.length - 1].value;
}
function skillInfo(name) {
  const skill = getSkill(name);
  if (!skill || typeof skill.name !== 'string' || !Number.isFinite(Number(skill.cost))) {
    throw new TypeError(`unknown or invalid catalog skill: ${name}`);
  }
  return { name: skill.name, cost: Number(skill.cost), ultimate: skill.ultimate === true, kind: skill.kind || 'atk' };
}
function normalizeObservation(row, index) {
  if (!isRecord(row)) throw new TypeError(`observations[${index}] must be an object`);
  const skillName = String(row.skillName ?? row.skill ?? '').trim();
  if (!skillName) throw new TypeError(`observations[${index}] requires skillName`);
  const info = skillInfo(skillName);
  const tokensBefore = Number(row.tokensBefore ?? row.tokens);
  const resourceBefore = Number(row.resourceBefore ?? row.resource ?? 0);
  const resourceMax = Number(row.resourceMax ?? 100);
  if (!Number.isFinite(tokensBefore) || tokensBefore < 0
      || !Number.isFinite(resourceBefore) || resourceBefore < 0
      || !Number.isFinite(resourceMax) || resourceMax <= 0) {
    throw new TypeError(`observations[${index}] has invalid token/resource values`);
  }
  return { skillName, tokensBefore: Math.floor(tokensBefore), resourceBefore, resourceMax,
    kind: String(row.kind ?? info.kind), info };
}
function normalizeRotationSlots(slots) {
  if (!Array.isArray(slots) || slots.length > MAX_ROTATION_SLOTS) {
    throw new TypeError(`rotationSlots must be an array of at most ${MAX_ROTATION_SLOTS} entries`);
  }
  return slots.map((name, index) => {
    if (name == null || String(name).trim() === '') return null;
    const normalized = String(name).trim();
    skillInfo(normalized);
    return normalized;
  });
}
function normalizeSkipFlags(skipIfEffectActive, slots) {
  const input = skipIfEffectActive == null ? {} : skipIfEffectActive;
  if (!isRecord(input)) throw new TypeError('skipIfEffectActive must be an object keyed by skill name');
  const allowed = new Set(slots.filter(Boolean).filter(name => Object.hasOwn(SKIP_DURATION_OWN_ACTIONS, name)));
  const out = {};
  for (const [name, enabled] of Object.entries(input)) {
    if (!allowed.has(name)) throw new TypeError(`skip-if-active is not supported for ${name}`);
    if (typeof enabled !== 'boolean') throw new TypeError(`skipIfEffectActive.${name} must be boolean`);
    out[name] = enabled;
  }
  return out;
}
function isRotationSkillUsable(name, tokens, resource, resourceMax) {
  const skill = skillInfo(name);
  return tokens >= skill.cost && (!skill.ultimate || resource >= resourceMax);
}
function replayRotation(observations, rotationSlots, skipIfEffectActive = {}) {
  const obs = observations.map(normalizeObservation);
  const slots = normalizeRotationSlots(rotationSlots);
  const nonempty = slots.filter(Boolean);
  if (!nonempty.length) throw new TypeError('rotationSlots must contain at least one nonempty skill');
  const skip = normalizeSkipFlags(skipIfEffectActive, slots);
  let pointer = 0;
  const lastUsed = {};
  const predictions = [];
  for (let ownActionIndex = 0; ownActionIndex < obs.length; ownActionIndex++) {
    const row = obs[ownActionIndex];
    let selectedSkill = null;
    let selectedSlot = -1;
    for (let offset = 0; offset < slots.length; offset++) {
      const slotIndex = (pointer + offset) % slots.length;
      const name = slots[slotIndex];
      if (!name || !isRotationSkillUsable(name, row.tokensBefore, row.resourceBefore, row.resourceMax)) continue;
      const duration = SKIP_DURATION_OWN_ACTIONS[name];
      if (skip[name] === true && duration != null && lastUsed[name] != null
          && ownActionIndex - lastUsed[name] <= duration) continue;
      selectedSkill = name;
      selectedSlot = slotIndex;
      break;
    }
    if (selectedSkill == null) selectedSkill = 'Slash';
    if (selectedSkill !== row.skillName) return null;
    if (selectedSlot >= 0) pointer = (selectedSlot + 1) % slots.length;
    if (Object.hasOwn(SKIP_DURATION_OWN_ACTIONS, row.skillName)) lastUsed[row.skillName] = ownActionIndex;
    predictions.push({ ownActionIndex, skillName: selectedSkill, selectedSlot, pointerAfter: pointer });
  }
  return { rotationSlots: slots, skipIfEffectActive: skip, pointer, lastUsed, ownActionIndex: obs.length, predictions };
}
function enumerateSkipVariants(slots) {
  const eligible = [...new Set(slots.filter(name => name && Object.hasOwn(SKIP_DURATION_OWN_ACTIONS, name)))];
  const count = 1 << eligible.length;
  const out = [];
  for (let mask = 0; mask < count; mask++) {
    const flags = {};
    let weight = 1;
    for (let index = 0; index < eligible.length; index++) {
      const enabled = (mask & (1 << index)) !== 0;
      if (enabled) flags[eligible[index]] = true;
      weight *= enabled ? SKIP_FLAG_PRIOR : (1 - SKIP_FLAG_PRIOR);
    }
    out.push({ flags, weight });
  }
  return out;
}
function enumerateOrderedRotationSubsets(items, visit, maxLength = MAX_ROTATION_SLOTS) {
  function walk(prefix, remaining) {
    if (prefix.length) visit(prefix);
    if (prefix.length >= maxLength) return;
    for (let index = 0; index < remaining.length; index++) {
      walk([...prefix, remaining[index]], remaining.filter((_, i) => i !== index));
    }
  }
  walk([], items.slice());
}
function inferRotationHypotheses(observations, {
  className = null,
  mode = 'solo',
  side = 'foe',
  includeUnseenUltimate = false,
  unseenUltimatePrior = null,
  maxHypotheses = 600
} = {}) {
  if (!Array.isArray(observations) || observations.length === 0) {
    return { status: 'insufficient_observations', hypotheses: [], observationCount: 0 };
  }
  if (!['solo', 'team'].includes(mode)) throw new TypeError("mode must be 'solo' or 'team'");
  if (!['foe', 'mine'].includes(side)) throw new TypeError("side must be 'foe' or 'mine'");
  const obs = observations.map(normalizeObservation);
  const seen = [...new Set(obs.map(row => row.skillName))];
  if (seen.length > MAX_ROTATION_SLOTS) {
    return { status: 'too_many_distinct_skills', hypotheses: [], observationCount: obs.length, distinctSkillCount: seen.length };
  }
  const ultimate = className ? (skillBook().kits?.[className] || []).map(skillInfo).find(skill => skill.ultimate)?.name || null : null;
  const q = unseenUltimatePrior == null
    ? (includeUnseenUltimate && ultimate ? (LEGACY_UNSEEN_ULTIMATE_PRIORS[mode][side][className] ?? 0) : 0)
    : Number(unseenUltimatePrior);
  if (!Number.isFinite(q) || q < 0 || q > 1) throw new TypeError('unseenUltimatePrior must be in [0,1]');
  const addUltimate = includeUnseenUltimate && ultimate && !seen.includes(ultimate) && q > 0;
  const factorial = number => { let result = 1; for (let value = 2; value <= number; value++) result *= value; return result; };
  function collect(names, requireUltimate = false) {
    const all = [];
    enumerateOrderedRotationSubsets(names, slots => {
      if (all.length >= maxHypotheses || (requireUltimate && !slots.includes(ultimate))) return;
      for (const variant of enumerateSkipVariants(slots)) {
        const replay = replayRotation(obs, slots, variant.flags);
        if (replay && (!requireUltimate || slots.includes(ultimate))) {
          all.push({ ...replay, weight: variant.weight, includesUnseenUltimate: requireUltimate });
          if (all.length >= maxHypotheses) break;
        }
      }
    });
    return all;
  }
  const base = collect(seen, false);
  const minimumBaseLength = base.length ? Math.min(...base.map(row => row.rotationSlots.length)) : Infinity;
  const shortBase = base.filter(row => row.rotationSlots.length === minimumBaseLength);
  const baseGroupWeight = addUltimate ? (1 - q) / factorial(seen.length) : 1;
  let combined = shortBase.map(row => ({ ...row, weight: row.weight * baseGroupWeight }));
  if (addUltimate) {
    const withUltimate = collect([...seen, ultimate], true);
    const minLength = withUltimate.length ? Math.min(...withUltimate.map(row => row.rotationSlots.length)) : Infinity;
    const shortUltimate = withUltimate.filter(row => row.rotationSlots.length === minLength);
    const ultimateGroupWeight = q / factorial(seen.length + 1);
    combined.push(...shortUltimate.map(row => ({ ...row, weight: row.weight * ultimateGroupWeight })));
  }
  return {
    status: combined.length ? 'inferred_consistent_hypotheses' : 'no_consistent_rotation',
    observationCount: obs.length,
    distinctSkillCount: seen.length,
    unseenUltimate: addUltimate ? { skillName: ultimate, prior: q, mode, side, source: 'legacy_v2_9_15_observational_prior' } : null,
    slashFallbackCanBeOutsideRotation: combined.some(row => !row.rotationSlots.includes('Slash')),
    hypotheses: combined
  };
}

function sampleRotationHypothesis(inference, rng = Math.random) {
  if (!isRecord(inference) || !Array.isArray(inference.hypotheses)) throw new TypeError('inference with hypotheses is required');
  const chosen = chooseWeighted(inference.hypotheses.map(row => ({ value: row, weight: row.weight })), rng);
  return chosen ? structuredClone(chosen) : null;
}
function targetPriorLogWeights(prior = TARGET_PRIOR) {
  const out = {};
  for (const type of TARGET_TYPES) {
    const value = Number(prior[type] ?? 0);
    if (!(value > 0) || !Number.isFinite(value)) throw new TypeError(`target prior for ${type} must be positive`);
    out[type] = Math.log(value);
  }
  const max = Math.max(...Object.values(out));
  const total = Object.values(out).reduce((sum, value) => sum + Math.exp(value - max), 0);
  for (const type of TARGET_TYPES) out[type] = out[type] - max - Math.log(total);
  return out;
}
function targetRuleChoices(type, candidates) {
  if (!candidates.length) return [];
  const hp = row => Number(row.hp);
  const slot = row => Number(row.slot);
  let pool = candidates;
  if (type === 'dyn_low' || type === 'st_low') {
    const best = Math.min(...pool.map(hp));
    return pool.filter(row => hp(row) <= best * 1.0000001);
  }
  if (type === 'st_high') {
    const best = Math.max(...pool.map(hp));
    return pool.filter(row => hp(row) >= best * 0.9999999);
  }
  if (type === 'st_rand') return pool.slice();
  if (type === 'st_mage' || type === 'st_cleric') {
    const wantedRole = type === 'st_mage' ? 'Mage' : 'Cleric';
    const specialists = pool.filter(row => row.role === wantedRole);
    if (specialists.length) pool = specialists;
  }
  const bestSlot = Math.min(...pool.map(slot));
  return pool.filter(row => slot(row) === bestSlot);
}
function chooseTargetFromCandidates(candidates, {
  type = 'st_low',
  previousTarget = null,
  rng = Math.random,
  leaveRate = TARGET_LEAVE_RATE
} = {}) {
  if (!Array.isArray(candidates) || candidates.length === 0) throw new TypeError('target candidates are required');
  if (!TARGET_TYPES.includes(type)) throw new TypeError(`unsupported target type: ${type}`);
  const prevIndex = previousTarget == null ? -1 : candidates.findIndex(row => row.key === previousTarget);
  if (type !== 'dyn_low' && prevIndex >= 0) {
    if (rng() >= leaveRate) return candidates[prevIndex];
    // Legacy TG model: when it leaves a still-legal target, the departure is
    // uniform over the currently reachable candidates (not a fresh rule pick).
    return candidates[Math.floor(rng() * candidates.length)];
  }
  const choices = targetRuleChoices(type, candidates);
  const noise = previousTarget == null ? TARGET_NOISE_UNKNOWN_PREVIOUS[type] : TARGET_NOISE[type];
  const selectedPool = rng() < noise ? candidates : choices;
  return selectedPool[Math.floor(rng() * selectedPool.length)];
}
function inferTargetBehavior(observations, { prior = TARGET_PRIOR } = {}) {
  if (!Array.isArray(observations)) throw new TypeError('target observations must be an array');
  const logWeights = targetPriorLogWeights(prior);
  let previousTarget = null;
  let used = 0;
  for (const [index, observation] of observations.entries()) {
    if (!isRecord(observation) || !Array.isArray(observation.candidates) || typeof observation.targetKey !== 'string') {
      throw new TypeError(`target observations[${index}] requires candidates and targetKey`);
    }
    const candidates = observation.candidates.map(row => {
      if (!isRecord(row) || typeof row.key !== 'string' || !Number.isFinite(Number(row.hp))
          || !Number.isInteger(Number(row.slot))) throw new TypeError('target candidate requires key, numeric hp and integer slot');
      return { key: row.key, hp: Number(row.hp), slot: Number(row.slot), role: String(row.role || '') };
    });
    const chosen = candidates.findIndex(row => row.key === observation.targetKey);
    // Legacy tgObserve only updates `last` once the per-unit target model exists.
    // A singleton/missing-target row before the first informative decision must
    // not invent prior sticky state.
    if (chosen < 0 || candidates.length < 2) { if (used > 0) previousTarget = observation.targetKey; continue; }
    const previous = previousTarget == null ? -1 : candidates.findIndex(row => row.key === previousTarget);
    for (const type of TARGET_TYPES) {
      const n = candidates.length;
      let probability;
      if (type !== 'dyn_low' && previous >= 0) {
        probability = (1 - TARGET_LEAVE_RATE) * (chosen === previous ? 1 : 0) + TARGET_LEAVE_RATE / n;
      } else {
        const picks = targetRuleChoices(type, candidates);
        const noise = previousTarget == null ? TARGET_NOISE_UNKNOWN_PREVIOUS[type] : TARGET_NOISE[type];
        probability = (1 - noise) * (picks.some(row => row.key === observation.targetKey) ? 1 / picks.length : 0) + noise / n;
      }
      logWeights[type] += Math.log(Math.max(1e-12, probability));
    }
    const max = Math.max(...Object.values(logWeights));
    for (const type of TARGET_TYPES) logWeights[type] -= max;
    previousTarget = observation.targetKey;
    used++;
  }
  const total = TARGET_TYPES.reduce((sum, type) => sum + Math.exp(logWeights[type]), 0);
  const posterior = {};
  for (const type of TARGET_TYPES) posterior[type] = Math.exp(logWeights[type]) / total;
  return { schema: 'veyra_game_ai_target_behavior_posterior_r376_v1', observationCount: observations.length, informativeObservationCount: used, posterior, qualification: 'historical_observational_prior_only' };
}
function getUnitSlot(ref) {
  const match = /:(\d+)$/.exec(String(ref));
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
}
function targetRoleFromPublicSnapshot(publicState) {
  const role = typeof publicState.role === 'string' ? publicState.role : '';
  const className = typeof publicState.class === 'string' ? publicState.class : '';
  return role || ROLE_BY_CLASS[className] || className || '';
}

function targetNumberFromPublicSnapshot(value) {
  // Do not run caller-controlled valueOf/toString hooks during target ranking.
  if (!['number', 'string', 'boolean'].includes(typeof value)) return NaN;
  const number = Number(value);
  return Number.isFinite(number) ? number : NaN;
}

// Read the target's public wrapper once, then detach only the scalar fields
// consumed by the policy. Accessor-backed, inherited, hidden and uninspectable
// values remain unavailable; no later consumer touches unit.public again.
const R376_TAUNT_SOURCE_VALUES = Object.freeze({
  Taunt: true,
  'Rampage Howl': true,
  Observed: true
});

// Taunt is a three-field Engine tuple, not a freestanding positive timer.
// An incomplete, malformed or internally inconsistent tuple must not narrow
// the game-managed policy's already-legal target candidates.
function snapshotTargetTauntState(publicSource, mechanicCountersEligible) {
  if (!mechanicCountersEligible) return { known: false, active: false };

  let turnsDescriptor;
  let skipDescriptor;
  let sourceDescriptor;
  try {
    turnsDescriptor = Object.getOwnPropertyDescriptor(publicSource, 'tauntTurnsRemaining');
    skipDescriptor = Object.getOwnPropertyDescriptor(publicSource, 'tauntSkipNextOwnerEnd');
    sourceDescriptor = Object.getOwnPropertyDescriptor(publicSource, 'tauntSource');
  } catch (_reflectionError) {
    return { known: false, active: false };
  }

  const isEnumerableOwnData = descriptor => descriptor
    && descriptor.enumerable === true
    && Object.prototype.hasOwnProperty.call(descriptor, 'value');
  if (!isEnumerableOwnData(turnsDescriptor)
      || !isEnumerableOwnData(skipDescriptor)
      || !isEnumerableOwnData(sourceDescriptor)) {
    return { known: false, active: false };
  }

  const turns = turnsDescriptor.value;
  const skip = skipDescriptor.value;
  const source = sourceDescriptor.value;
  if (!Number.isSafeInteger(turns) || turns < 0 || turns > 2
      || typeof skip !== 'boolean'
      || !(source === null || (typeof source === 'string'
        && Object.prototype.hasOwnProperty.call(R376_TAUNT_SOURCE_VALUES, source)))) {
    return { known: false, active: false };
  }

  const active = turns > 0;
  // Engine's nullable_taunt_source contract allows an active owner clock
  // without a known source label. Once expired, however, the clock must be
  // exactly (0, false, null) or it is stale/inconsistent.
  if (!active && (skip !== false || source !== null)) {
    return { known: false, active: false };
  }

  return { known: true, active };
}

function snapshotTargetPublicState(unit) {
  let wrapperDescriptor;
  try {
    wrapperDescriptor = Object.getOwnPropertyDescriptor(unit, 'public');
  } catch (_reflectionError) {
    return null;
  }
  if (!wrapperDescriptor
      || !Object.prototype.hasOwnProperty.call(wrapperDescriptor, 'value')) {
    return null;
  }
  // A non-enumerable public wrapper may still carry ordinary target fields
  // used by the legacy selector, but it cannot establish source-observed
  // Stun/Taunt status. Only enumerable wrappers authorize those counters.
  const mechanicCountersEligible = wrapperDescriptor.enumerable === true;

  const publicSource = wrapperDescriptor.value;
  let publicIsArray;
  try {
    publicIsArray = Array.isArray(publicSource);
  } catch (_reflectionError) {
    return null;
  }
  if (publicSource === null || typeof publicSource !== 'object' || publicIsArray) return null;

  const snapshot = Object.create(null);
  const fields = [
    'alive', 'hp', 'maxHP', 'shield', 'role', 'class', 'stunTurns'
  ];
  for (const field of fields) {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(publicSource, field);
    } catch (_reflectionError) {
      continue;
    }
    if (!descriptor || descriptor.enumerable !== true
        || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      continue;
    }

    const value = descriptor.value;
    if (field === 'stunTurns') {
      if (!mechanicCountersEligible) continue;
      const known = typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
      snapshot.stunTurnsKnown = known;
      if (known) snapshot.stunTurns = value;
    } else if (field === 'hp' || field === 'maxHP') {
      const number = targetNumberFromPublicSnapshot(value);
      if (Number.isFinite(number)) snapshot[field] = number;
      if (field === 'hp' && typeof value === 'number' && Number.isFinite(value)) {
        snapshot.hpNumericKnown = true;
        snapshot.hpNumeric = value;
      }
      if (field === 'maxHP' && mechanicCountersEligible
          && typeof value === 'number' && Number.isFinite(value) && value > 0) {
        snapshot.maxHpNumericKnown = true;
        snapshot.maxHpNumeric = value;
      }
    } else if (field === 'shield') {
      const known = mechanicCountersEligible
        && typeof value === 'number' && Number.isFinite(value) && value >= 0;
      snapshot.shieldKnown = known;
      if (known) snapshot.shield = value;
    } else if (field === 'role' || field === 'class') {
      if (typeof value === 'string') snapshot[field] = value;
    } else if (field === 'alive') {
      if (typeof value === 'boolean') snapshot[field] = value;
    }
  }

  snapshot.stunTurnsKnown = snapshot.stunTurnsKnown === true;
  const tauntState = snapshotTargetTauntState(publicSource, mechanicCountersEligible);
  snapshot.tauntTupleKnown = tauntState.known;
  snapshot.tauntActive = tauntState.active;
  snapshot.shieldKnown = snapshot.shieldKnown === true;
  snapshot.maxHpNumericKnown = snapshot.maxHpNumericKnown === true;
  const poisonStatus = snapshotTargetPoisonStatus(publicSource, mechanicCountersEligible);
  snapshot.poisonedKnown = poisonStatus.known;
  if (poisonStatus.known) snapshot.poisoned = poisonStatus.poisoned;
  return snapshot;
}
function snapshotTargetPoisonStatus(publicSource, mechanicCountersEligible) {
  let turnsDescriptor;
  let poisonedDescriptor;
  try {
    turnsDescriptor = Object.getOwnPropertyDescriptor(publicSource, 'poisonTurns');
    poisonedDescriptor = Object.getOwnPropertyDescriptor(publicSource, 'poisoned');
  } catch (_reflectionError) {
    return { known: false };
  }
  const turnsPresent = turnsDescriptor !== undefined;
  const poisonedPresent = poisonedDescriptor !== undefined;
  if (!turnsPresent && !poisonedPresent) return { known: false };
  const isEnumerableOwnData = descriptor => descriptor
    && descriptor.enumerable === true
    && Object.prototype.hasOwnProperty.call(descriptor, 'value');
  if (!mechanicCountersEligible
      || (turnsPresent && !isEnumerableOwnData(turnsDescriptor))
      || (poisonedPresent && !isEnumerableOwnData(poisonedDescriptor))) {
    return { known: false };
  }

  // The actor-observation projection deliberately omits malformed runtime
  // values. Without the source-state labels, a malformed poisonTurns counter
  // followed by a valid compatibility boolean would look like a legitimate
  // boolean-only legacy record. When labels are available, require them to
  // agree with both projected values and true absence before using Poison.
  let knownnessDescriptor;
  try {
    knownnessDescriptor = Object.getOwnPropertyDescriptor(publicSource, 'poisonStatusKnownness');
  } catch (_reflectionError) {
    return { known: false };
  }
  if (knownnessDescriptor !== undefined) {
    if (!isEnumerableOwnData(knownnessDescriptor)
        || !knownnessDescriptor.value || typeof knownnessDescriptor.value !== 'object'
        || Array.isArray(knownnessDescriptor.value)) {
      return { known: false };
    }
    const knownness = knownnessDescriptor.value;
    let turnsStateDescriptor;
    let poisonedStateDescriptor;
    try {
      turnsStateDescriptor = Object.getOwnPropertyDescriptor(knownness, 'poisonTurns');
      poisonedStateDescriptor = Object.getOwnPropertyDescriptor(knownness, 'poisoned');
    } catch (_reflectionError) {
      return { known: false };
    }
    if (!isEnumerableOwnData(turnsStateDescriptor)
        || !isEnumerableOwnData(poisonedStateDescriptor)
        || typeof turnsStateDescriptor.value !== 'string'
        || typeof poisonedStateDescriptor.value !== 'string') {
      return { known: false };
    }
    const validTurnsState = turnsPresent
      ? turnsStateDescriptor.value === 'number_zero'
        || turnsStateDescriptor.value === 'number_positive'
      : turnsStateDescriptor.value === 'absent';
    const validPoisonedState = poisonedPresent
      ? poisonedStateDescriptor.value === 'boolean_true'
        || poisonedStateDescriptor.value === 'boolean_false'
      : poisonedStateDescriptor.value === 'absent';
    if (!validTurnsState || !validPoisonedState) return { known: false };
  }

  const turns = turnsPresent ? turnsDescriptor.value : undefined;
  const poisoned = poisonedPresent ? poisonedDescriptor.value : undefined;
  if (turnsPresent && (!Number.isSafeInteger(turns) || turns < 0)) {
    return { known: false };
  }
  if (poisonedPresent && typeof poisoned !== 'boolean') return { known: false };
  if (turnsPresent && poisonedPresent && (turns > 0) !== poisoned) {
    return { known: false };
  }
  return {
    known: true,
    poisoned: turnsPresent ? turns > 0 : poisoned
  };
}

function readKnownActorCritChance(input) {
  const observation = input?.observation;
  const actorRef = observation?.perspective?.actorRef;
  const units = observation?.units;
  if (typeof actorRef !== 'string' || !Array.isArray(units)) return null;
  for (let index = 0; index < units.length; index += 1) {
    const unit = units[index];
    if (!unit || unit.ref !== actorRef) continue;
    const actorPrivateDescriptor = Object.getOwnPropertyDescriptor(unit, 'actorPrivate');
    if (!actorPrivateDescriptor || actorPrivateDescriptor.enumerable !== true
        || !Object.prototype.hasOwnProperty.call(actorPrivateDescriptor, 'value')
        || !isRecord(actorPrivateDescriptor.value)) return null;
    const critChanceDescriptor = Object.getOwnPropertyDescriptor(
      actorPrivateDescriptor.value, 'critChance'
    );
    if (!critChanceDescriptor || critChanceDescriptor.enumerable !== true
        || !Object.prototype.hasOwnProperty.call(critChanceDescriptor, 'value')) return null;
    const value = critChanceDescriptor.value;
    return typeof value === 'number' && Number.isFinite(value)
      && value >= 0 && value <= 1 ? value : null;
  }
  return null;
}

function actorHasNoActiveTimedEffects(input) {
  const observation = input?.observation;
  const actorRef = observation?.perspective?.actorRef;
  const units = observation?.units;
  if (typeof actorRef !== 'string' || !Array.isArray(units)) return false;
  for (let index = 0; index < units.length; index += 1) {
    const unit = units[index];
    if (!unit || unit.ref !== actorRef) continue;
    const publicDescriptor = Object.getOwnPropertyDescriptor(unit, 'public');
    if (!publicDescriptor || publicDescriptor.enumerable !== true
        || !Object.prototype.hasOwnProperty.call(publicDescriptor, 'value')
        || !isRecord(publicDescriptor.value)) return false;
    const effectsDescriptor = Object.getOwnPropertyDescriptor(publicDescriptor.value, 'effects');
    // Engine activeModifier/activeAdditiveModifier both read timed rows from
    // actor.effects. An absent projected list is not positive evidence that
    // the list was empty; R384 requires an explicit own-data array.
    if (!effectsDescriptor || effectsDescriptor.enumerable !== true
        || !Object.prototype.hasOwnProperty.call(effectsDescriptor, 'value')) return false;
    let effectsAreArray;
    try {
      effectsAreArray = Array.isArray(effectsDescriptor.value);
    } catch (_reflectionError) {
      return false;
    }
    if (!effectsAreArray) return false;
    const effects = effectsDescriptor.value;
    for (let effectIndex = 0; effectIndex < effects.length; effectIndex += 1) {
      let effectDescriptor;
      try {
        effectDescriptor = Object.getOwnPropertyDescriptor(effects, String(effectIndex));
      } catch (_reflectionError) {
        return false;
      }
      if (!effectDescriptor) continue;
      if (effectDescriptor.enumerable !== true
          || !Object.prototype.hasOwnProperty.call(effectDescriptor, 'value')) return false;
      const effect = effectDescriptor.value;
      if (effect == null || typeof effect === 'string') continue;
      if (!isRecord(effect)) return false;
      let turnsDescriptor;
      try {
        turnsDescriptor = Object.getOwnPropertyDescriptor(effect, 'turns');
      } catch (_reflectionError) {
        return false;
      }
      if (!turnsDescriptor) continue;
      if (turnsDescriptor.enumerable !== true
          || !Object.prototype.hasOwnProperty.call(turnsDescriptor, 'value')
          || typeof turnsDescriptor.value !== 'number'
          || !Number.isFinite(turnsDescriptor.value)) return false;
      if (turnsDescriptor.value > 0) return false;
    }
    return true;
  }
  return false;
}

function skillHasPoisonedTargetValue(skillName, input) {
  const riders = getSkill(skillName)?.riders;
  if (!isRecord(riders)) return false;
  for (let index = 0; index < POISONED_TARGET_DIRECT_DAMAGE_RIDER_FIELDS.length; index += 1) {
    const value = riders[POISONED_TARGET_DIRECT_DAMAGE_RIDER_FIELDS[index]];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) return true;
  }
  const critBonus = riders[POISONED_TARGET_CRIT_DAMAGE_RIDER_FIELD];
  if (typeof critBonus !== 'number' || !Number.isFinite(critBonus) || critBonus <= 0) {
    return false;
  }
  // The Engine adds the skill's own critChanceBonus to a known actor base
  // chance before the critical trigger. Account for both here: Final Wish and
  // Piercing Starshot can therefore have a conditional Poison damage benefit
  // even when the actor's known base crit chance is exactly zero. The public
  // actor projection omits timed-modifier magnitudes, so any active actor
  // timed effect makes this path unresolved; explicit forceCrit is the only
  // rider that overrides those modifiers and can bypass that uncertainty.
  if (riders.forceCrit === true) return true;
  const actorCritChance = readKnownActorCritChance(input);
  if (actorCritChance === null || !actorHasNoActiveTimedEffects(input)) return false;
  const skillCritChanceBonus = typeof riders.critChanceBonus === 'number'
    && Number.isFinite(riders.critChanceBonus) && riders.critChanceBonus > 0
    ? riders.critChanceBonus : 0;
  return actorCritChance > 0 || skillCritChanceBonus > 0;
}

function skillHasShieldTargetValue(skillName) {
  const multiplier = getSkill(skillName)?.riders?.damageVsShieldMultiplier;
  return typeof multiplier === 'number' && Number.isFinite(multiplier) && multiplier > 1;
}

function skillHasMaxHpTargetValue(skillName) {
  const rate = getSkill(skillName)?.riders?.targetMaxHpDamage;
  return typeof rate === 'number' && Number.isFinite(rate) && rate > 0;
}

function readOwnEnumerablePublicFields(unit, fields) {
  let wrapperDescriptor;
  try {
    wrapperDescriptor = Object.getOwnPropertyDescriptor(unit, 'public');
  } catch (_reflectionError) {
    return null;
  }
  if (!wrapperDescriptor || wrapperDescriptor.enumerable !== true
      || !Object.prototype.hasOwnProperty.call(wrapperDescriptor, 'value')
      || !isRecord(wrapperDescriptor.value)) return null;
  const output = Object.create(null);
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    let fieldDescriptor;
    try {
      fieldDescriptor = Object.getOwnPropertyDescriptor(wrapperDescriptor.value, field);
    } catch (_reflectionError) {
      return null;
    }
    if (!fieldDescriptor || fieldDescriptor.enumerable !== true
        || !Object.prototype.hasOwnProperty.call(fieldDescriptor, 'value')) return null;
    output[field] = fieldDescriptor.value;
  }
  return output;
}

function actorCanAcceptFinalSentenceLifesteal(input, maximumTargetHp) {
  const actorRef = input?.observation?.perspective?.actorRef;
  const units = input?.observation?.units;
  if (typeof actorRef !== 'string' || !Array.isArray(units)
      || typeof maximumTargetHp !== 'number' || !Number.isFinite(maximumTargetHp)
      || maximumTargetHp <= 0) return false;
  let actor = null;
  for (let index = 0; index < units.length; index += 1) {
    if (units[index]?.ref === actorRef) {
      actor = units[index];
      break;
    }
  }
  if (!actor || actor.side !== 'self') return false;
  const actorPublic = readOwnEnumerablePublicFields(actor, ['alive', 'hp', 'maxHP']);
  if (!actorPublic || actorPublic.alive !== true) return false;
  const hp = actorPublic.hp;
  const maxHP = actorPublic.maxHP;
  if (typeof hp !== 'number' || !Number.isFinite(hp)
      || typeof maxHP !== 'number' || !Number.isFinite(maxHP)
      || maxHP <= 0 || hp < 0 || hp > maxHP
      || actorPublic.alive !== (hp > 0)) return false;
  // Engine.resolveAttack caps primary HP damage at the target's current HP.
  // Therefore 20% of the largest legal target HP upper-bounds poisoned
  // Final Sentence lifesteal without pretending to predict exact damage.
  return maxHP - hp >= 0.20 * maximumTargetHp;
}

function makeTargetCandidates(input, chosenSkill, configuration = {}) {
  const observation = input.observation;
  const byRef = new Map(observation.units.map(unit => [unit.ref, unit]));
  // Every opponent wrapper is inspected once, and the exact detached value is
  // reused by legal-target construction and the optional backline hypothesis.
  const publicByRef = new Map();
  for (const unit of observation.units) {
    if (unit.side === 'opponent') {
      publicByRef.set(unit.ref, snapshotTargetPublicState(unit));
    }
  }
  const selectedLegal = input.candidates.filter(row => row.skill === chosenSkill && row.target
    && ['attack', 'atk'].includes(String(row.kind).toLowerCase()));
  let allLegalPoisonStatesKnown = selectedLegal.length > 0;
  let allLegalShieldStatesKnown = selectedLegal.length > 0;
  let allLegalMaxHpKnown = selectedLegal.length > 0;
  let allLegalTargetHpKnown = selectedLegal.length > 0;
  let maximumLegalTargetHp = 0;
  for (let index = 0; index < selectedLegal.length; index += 1) {
    const targetRef = selectedLegal[index].target;
    const targetUnit = byRef.get(targetRef);
    const publicState = targetUnit ? publicByRef.get(targetRef) : null;
    if (!publicState || publicState.poisonedKnown !== true) allLegalPoisonStatesKnown = false;
    if (!publicState || publicState.shieldKnown !== true) allLegalShieldStatesKnown = false;
    if (!publicState || publicState.maxHpNumericKnown !== true) allLegalMaxHpKnown = false;
    const targetHp = publicState?.hpNumericKnown === true
      ? publicState.hpNumeric : null;
    if (targetHp === null || targetHp <= 0) allLegalTargetHpKnown = false;
    else if (targetHp > maximumLegalTargetHp) maximumLegalTargetHp = targetHp;
  }
  // Candidate references missing from the observation are unresolved legal
  // targets, not proof that their state is irrelevant. Keep them in the
  // completeness gate above, but only materialize targets that can be safely
  // ranked from the actor-observable projection.
  const legal = selectedLegal.filter(row => byRef.has(row.target));
  const unique = new Map();
  for (const row of legal) {
    const unit = byRef.get(row.target);
    const publicState = publicByRef.get(row.target);
    if (unit.side !== 'opponent' || !publicState
        || publicState.alive === false || !(publicState.hp > 0)) continue;
    unique.set(row.target, {
      key: row.target,
      hp: publicState.hp,
      hpMax: publicState.maxHP,
      maxHpNumericKnown: publicState.maxHpNumericKnown === true,
      ...(publicState.maxHpNumericKnown === true ? { maxHpNumeric: publicState.maxHpNumeric } : {}),
      slot: getUnitSlot(row.target),
      role: targetRoleFromPublicSnapshot(publicState),
      shieldKnown: publicState.shieldKnown === true,
      ...(publicState.shieldKnown === true ? { shield: publicState.shield } : {}),
      stunTurnsKnown: publicState.stunTurnsKnown,
      ...(publicState.stunTurnsKnown ? { stunTurns: publicState.stunTurns } : {}),
      tauntTupleKnown: publicState.tauntTupleKnown === true,
      tauntActive: publicState.tauntActive === true,
      poisonedKnown: publicState.poisonedKnown === true,
      ...(publicState.poisonedKnown === true ? { poisoned: publicState.poisoned } : {})
    });
  }
  let candidates = [...unique.values()];
  // Captured Taunt behavior is represented as a caster-owned aura. When an
  // opposing taunter is already inside this exact skill's native legal target
  // set, prefer that subset. This is a game-managed policy preference only:
  // it never adds a target, overrides skill-specific legality, or asserts a
  // server-enforced redirect/taunt rule.
  if (configuration.tauntAwareTargetPreference !== false) {
    const tauntCandidates = candidates.filter(row =>
      row.tauntTupleKnown === true && row.tauntActive === true);
    if (tauntCandidates.length) candidates = tauntCandidates;
  }
  // R382 is an explicit simulator-assumption preference over the same current
  // legal target set. Unknown/malformed stun counters never count as active.
  if (configuration.stunAwareTargetPreference === true) {
    const stunnedCandidates = candidates.filter(row =>
      row.stunTurnsKnown === true && row.stunTurns > 0);
    if (stunnedCandidates.length) candidates = stunnedCandidates;
  }
  // R383 is the complementary simulator-assumption hypothesis: exclude only
  // targets known to be stunned, and only when another current legal target
  // remains. Unknown status is retained as unresolved, never coerced to zero.
  if (configuration.stunAvoidanceTargetPreference === true) {
    const alternatives = candidates.filter(row =>
      !(row.stunTurnsKnown === true && row.stunTurns > 0));
    if (alternatives.length) candidates = alternatives;
  }
  // Historical v2.9.0 client-side 5v5 hypothesis only. This is a policy
  // preference filter over the supplied legal candidates, never a legality
  // provider or a claim about the authenticated server rules.
  if (configuration.retiredClientBacklineGuardHypothesis === true && chosenSkill !== 'Back Stab') {
    const livingFront = observation.units.some(unit => {
      if (unit.side !== 'opponent' || getUnitSlot(unit.ref) < 1 || getUnitSlot(unit.ref) > 4) {
        return false;
      }
      const publicState = publicByRef.get(unit.ref);
      return publicState !== null && publicState !== undefined
        && publicState.alive !== false && publicState.hp > 0;
    });
    if (livingFront) candidates = candidates.filter(row => row.slot !== 5);
  }
  // R384 is a simulator-only preference derived from canonical skill riders
  // and explicitly named Engine target-value special cases.
  // It is applied only when every current legal target has a consistent,
  // observable Poison state and at least one target is poisoned. Any unknown,
  // malformed or contradictory target state leaves the existing policy pool
  // untouched; unknown is never coerced to unpoisoned.
  if (configuration.poisonedTargetSynergyPreference === true
      && allLegalPoisonStatesKnown
      && skillHasPoisonedTargetValue(chosenSkill, input)) {
    const poisonedCandidates = [];
    for (let index = 0; index < candidates.length; index += 1) {
      const candidate = candidates[index];
      if (candidate.poisoned === true) poisonedCandidates.push(candidate);
    }
    if (poisonedCandidates.length > 0) candidates = poisonedCandidates;
  }
  // R387 is a separate Final Sentence lifesteal alternative. It uses Poison
  // only when every current legal target has known status and numeric HP, and
  // the actor can accept the 20% worst-case heal bound (target HP × 0.20) for
  // the largest legal target. This is a cap-safety bound, not a damage preview.
  if (configuration.finalSentencePoisonedLifestealPreference === true
      && chosenSkill === 'Final Sentence'
      && allLegalPoisonStatesKnown
      && allLegalTargetHpKnown
      && actorCanAcceptFinalSentenceLifesteal(input, maximumLegalTargetHp)) {
    const poisonedCandidates = [];
    for (let index = 0; index < candidates.length; index += 1) {
      const candidate = candidates[index];
      if (candidate.poisoned === true) poisonedCandidates.push(candidate);
    }
    if (poisonedCandidates.length > 0) candidates = poisonedCandidates;
  }
  // R386 follows the maintained Engine's selected-defender shield rider.
  // Require finite own-data shield state for every current legal target;
  // aggregate public shield is sufficient for this Engine predicate, but is not
  // source-owned layer provenance or evidence of an authenticated server rule.
  if (configuration.shieldAwareTargetPreference === true
      && allLegalShieldStatesKnown && skillHasShieldTargetValue(chosenSkill)) {
    const shieldedCandidates = [];
    for (let index = 0; index < candidates.length; index += 1) {
      const candidate = candidates[index];
      if (candidate.shieldKnown === true && candidate.shield > 0) shieldedCandidates.push(candidate);
    }
    if (shieldedCandidates.length > 0) candidates = shieldedCandidates;
  }
  // R388 ranks the Engine's explicit targetMaxHpDamage component only. The
  // Engine chooses its Poison-conditioned rate from the same own-data Poison
  // representations snapshotted below. Require every current legal target to
  // have a positive numeric maxHP and consistent public Poison state; unknown
  // or malformed inputs preserve the underlying target policy. This ranks one
  // canonical rider component, not total expected damage after other modifiers.
  if (configuration.maxHpRiderTargetPreference === true
      && allLegalMaxHpKnown && allLegalPoisonStatesKnown
      && skillHasMaxHpTargetValue(chosenSkill)) {
    const riders = getSkill(chosenSkill)?.riders;
    const baseRate = riders.targetMaxHpDamage;
    const poisonedRate = riders.poisonedTargetMaxHpDamage || baseRate;
    let maximumRiderDamage = -Infinity;
    const maxHpRiderCandidates = [];
    for (let index = 0; index < candidates.length; index += 1) {
      const candidate = candidates[index];
      if (candidate.maxHpNumericKnown !== true || candidate.poisonedKnown !== true) continue;
      const rate = candidate.poisoned === true ? poisonedRate : baseRate;
      const riderDamage = candidate.maxHpNumeric * rate;
      if (riderDamage > maximumRiderDamage) {
        maximumRiderDamage = riderDamage;
        maxHpRiderCandidates.length = 0;
        maxHpRiderCandidates.push(candidate);
      } else if (riderDamage === maximumRiderDamage) {
        maxHpRiderCandidates.push(candidate);
      }
    }
    if (maxHpRiderCandidates.length > 0) candidates = maxHpRiderCandidates;
  }
  // Paired branches reuse the same seed/actor/ply/type variate. Canonicalize
  // its target-index mapping so provider enumeration order cannot change the
  // selected target for an otherwise identical legal set.
  candidates.sort((left, right) => left.slot - right.slot
    || (left.key < right.key ? -1 : left.key > right.key ? 1 : 0));
  return candidates;
}
function targetPosteriorError(message) {
  const error = new TypeError(message);
  error.code = 'R376_TARGET_POSTERIOR_INVALID';
  return error;
}
function normalizeTargetPosterior(value) {
  if (value == null) return null;
  // Array.isArray() throws for a revoked Proxy. Keep classification inside the
  // same typed boundary as prototype/key/descriptor reflection so no raw
  // host exception escapes before targetPosteriorError() can normalize it.
  let isArray;
  try {
    isArray = Array.isArray(value);
  } catch (_error) {
    throw targetPosteriorError('targetPosterior could not be safely classified');
  }
  if (typeof value !== 'object' || isArray) {
    throw targetPosteriorError('targetPosterior must be an object keyed by supported target types');
  }
  let prototype;
  let keys;
  try {
    prototype = Object.getPrototypeOf(value);
    keys = Reflect.ownKeys(value);
  } catch (_error) {
    throw targetPosteriorError('targetPosterior could not be safely inspected');
  }
  if (prototype !== Object.prototype && prototype !== null) {
    throw targetPosteriorError('targetPosterior must be a plain own-data record');
  }
  if (keys.some(key => typeof key !== 'string' || !TARGET_TYPES.includes(key))) {
    throw targetPosteriorError('targetPosterior contains an unsupported target type key');
  }
  const normalized = {};
  for (const type of keys) {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(value, type);
    } catch (_error) {
      throw targetPosteriorError('targetPosterior.' + type + ' descriptor could not be safely inspected');
    }
    if (!descriptor || !Object.hasOwn(descriptor, 'value') || descriptor.enumerable !== true
        || typeof descriptor.value !== 'number' || !Number.isFinite(descriptor.value)
        || descriptor.value < 0) {
      throw targetPosteriorError('targetPosterior.' + type + ' must be a finite nonnegative numeric weight');
    }
    normalized[type] = descriptor.value;
  }
  const total = TARGET_TYPES.reduce((sum, type) =>
    sum + (Object.hasOwn(normalized, type) ? normalized[type] : TARGET_PRIOR[type]), 0);
  if (!Number.isFinite(total) || !(total > 0)) {
    throw targetPosteriorError('targetPosterior must retain positive finite effective weight');
  }
  return normalized;
}
function sampleTargetType(posterior, rng) {
  const rows = TARGET_TYPES.map(type => ({ value: type, weight: Number(posterior?.[type] ?? TARGET_PRIOR[type]) }));
  const selected = chooseWeighted(rows, rng);
  if (selected == null) {
    throw targetPosteriorError('targetPosterior has no positive finite weight');
  }
  return selected;
}
function makeActorProfile(profile = {}) {
  if (!isRecord(profile)) throw new TypeError('actor profile must be an object');
  const slots = profile.rotationSlots == null ? null : normalizeRotationSlots(profile.rotationSlots);
  const skip = slots ? normalizeSkipFlags(profile.skipIfEffectActive, slots) : {};
  const pointer = Number(profile.pointer ?? 0);
  if (!Number.isInteger(pointer) || pointer < 0 || (slots && slots.length && pointer >= slots.length)) {
    throw new TypeError('profile.pointer must be a valid slot index');
  }
  const targetType = profile.targetType == null ? null : String(profile.targetType);
  if (targetType && !TARGET_TYPES.includes(targetType)) throw new TypeError(`invalid targetType: ${targetType}`);
  let targetPosteriorInput = null;
  let targetPosteriorDescriptor;
  try {
    targetPosteriorDescriptor = Object.getOwnPropertyDescriptor(profile, 'targetPosterior');
  } catch (_error) {
    throw targetPosteriorError('profile.targetPosterior could not be safely inspected');
  }
  if (targetPosteriorDescriptor) {
    if (!Object.hasOwn(targetPosteriorDescriptor, 'value')
        || targetPosteriorDescriptor.enumerable !== true) {
      throw targetPosteriorError('profile.targetPosterior must be an enumerable own-data property');
    }
    targetPosteriorInput = targetPosteriorDescriptor.value;
  }
  const targetPosterior = normalizeTargetPosterior(targetPosteriorInput);
  const supportTargetRule = profile.supportTargetRule == null
    ? 'first_legal' : String(profile.supportTargetRule);
  if (!['first_legal', 'lowest_hp_fraction', 'highest_nominal_base_heal', 'highest_applied_heal'].includes(supportTargetRule)) {
    const error = new TypeError(`unsupported supportTargetRule: ${supportTargetRule}`);
    error.code = 'R376_SUPPORT_TARGET_RULE_INVALID';
    throw error;
  }
  const reviveTargetRule = profile.reviveTargetRule == null
    ? 'first_legal' : String(profile.reviveTargetRule);
  if (!['first_legal', 'highest_max_hp', 'highest_resource_fraction'].includes(reviveTargetRule)) {
    const error = new TypeError(`unsupported reviveTargetRule: ${reviveTargetRule}`);
    error.code = 'R376_REVIVE_TARGET_RULE_INVALID';
    throw error;
  }
  return {
    rotationSlots: slots,
    skipIfEffectActive: skip,
    pointer,
    ownActionIndex: Number.isInteger(profile.ownActionIndex) && profile.ownActionIndex >= 0 ? profile.ownActionIndex : 0,
    lastUsed: isRecord(profile.lastUsed) ? { ...profile.lastUsed } : {},
    targetType,
    targetPosterior,
    targetLast: profile.targetLast == null ? null : String(profile.targetLast),
    supportTargetRule,
    reviveTargetRule,
    rotationInference: profile.rotationInference || null,
    status: profile.rotationInference ? 'inferred_rotation_profile' : (slots && slots.length ? 'explicit_user_rotation' : 'unresolved_rotation')
  };
}
function selectRotationSkill(profile, candidates, actorPublic) {
  const slots = profile.rotationSlots;
  if (!slots || !slots.length) {
    const fallback = candidates.find(row => row.skill === 'Slash') || null;
    return { candidate: fallback, slotIndex: -1, unresolved: true };
  }
  for (let offset = 0; offset < slots.length; offset++) {
    const slotIndex = (profile.pointer + offset) % slots.length;
    const skillName = slots[slotIndex];
    if (!skillName) continue;
    const action = candidates.find(row => row.skill === skillName);
    if (!action) continue; // Current engine legal-action set is the final readiness/target authority.
    const duration = SKIP_DURATION_OWN_ACTIONS[skillName];
    const last = profile.lastUsed[skillName];
    if (profile.skipIfEffectActive[skillName] === true && duration != null
        && last != null && profile.ownActionIndex - Number(last) <= duration) continue;
    return { candidate: action, slotIndex, unresolved: false };
  }
  // Old rotation contract: default Slash when no configured slot is usable; pointer stays in place.
  const fallback = candidates.find(row => row.skill === 'Slash') || null;
  return { candidate: fallback, slotIndex: -1, unresolved: false };
}
function applyTargetPreference(profile, input, selected, configuration = {}, policySeed = 37601) {
  if (!selected || !['attack', 'atk'].includes(String(selected.kind).toLowerCase()) || !selected.target) return selected;
  const candidates = makeTargetCandidates(input, selected.skill, configuration);
  if (candidates.length === 1) {
    // The legacy simulator persists tgtLast after every attack, even when only
    // one reachable target meant there was no target-choice distribution.
    // Return the exact current candidate for that sole target. This matters
    // when a policy preference (such as Taunt) narrows a multi-target legal
    // set to one; returning `selected` would silently ignore the preference.
    const soleTarget = candidates[0].key;
    profile.targetLast = soleTarget;
    return input.candidates.find(row => row.skill === selected.skill && row.target === soleTarget
      && ['attack', 'atk'].includes(String(row.kind).toLowerCase())) || selected;
  }
  if (candidates.length < 2) return selected;
  const actorRef = input.observation.perspective.actorRef;
  const actorRngSeed = Number.parseInt(sha256(`${policySeed}|${input.ply}|${actorRef}|${profile.targetType || 'prior'}`).slice(0, 8), 16);
  const actorRng = makeRng(actorRngSeed);
  if (!profile.targetType) profile.targetType = sampleTargetType(profile.targetPosterior, actorRng);
  const previousTarget = configuration.stunAwareTargetPreference === true
    && profile.targetLast != null
    && !candidates.some(row => row.key === profile.targetLast)
    ? null : profile.targetLast;
  const target = chooseTargetFromCandidates(candidates, {
    type: profile.targetType,
    previousTarget,
    rng: actorRng
  });
  profile.targetLast = target.key;
  return input.candidates.find(row => row.skill === selected.skill && row.target === target.key && ['attack', 'atk'].includes(String(row.kind).toLowerCase())) || selected;
}
function applySupportTargetPreference(profile, input, selected) {
  if (!selected || String(selected.kind).toLowerCase() !== 'heal'
      || profile.supportTargetRule === 'first_legal'
      || profile.supportTargetRule === 'highest_applied_heal') return selected;
  if (!['lowest_hp_fraction', 'highest_nominal_base_heal'].includes(profile.supportTargetRule)) {
    const error = new TypeError('unsupported support target rule in normalized actor profile');
    error.code = 'R376_SUPPORT_TARGET_RULE_INVALID';
    throw error;
  }

  const useHighestNominalBaseHeal = profile.supportTargetRule === 'highest_nominal_base_heal';
  const healRate = getSkill(selected.skill)?.healRate;
  if (useHighestNominalBaseHeal
      && (typeof healRate !== 'number' || !Number.isFinite(healRate) || healRate <= 0)) {
    const error = new TypeError('nominal base-heal triage requires a positive canonical Heal rate');
    error.code = 'R376_SUPPORT_TARGET_RULE_INVALID';
    throw error;
  }

  const units = input?.observation?.units;
  if (!Array.isArray(units)) {
    const error = new TypeError('support triage requires the actor-observable unit projection');
    error.code = 'R376_SUPPORT_TARGET_OBSERVATION_INVALID';
    throw error;
  }
  const byRef = new Map();
  const publicByRef = new Map();
  const publicReadSet = [];
  for (const unit of units) {
    if (!unit || typeof unit.ref !== 'string' || byRef.has(unit.ref)) {
      const error = new TypeError('support triage requires unique structural observation references');
      error.code = 'R376_SUPPORT_TARGET_OBSERVATION_INVALID';
      throw error;
    }
    byRef.set(unit.ref, unit);
    if (unit.side === 'self') {
      publicByRef.set(unit.ref, snapshotSupportRecipientPublicState(unit, publicReadSet));
    }
  }
  // A later recipient descriptor trap can mutate an earlier recipient after
  // its row was captured. Reconfirm the complete roster read set before any
  // health value is used for candidate ranking.
  if (!confirmSupportRecipientPublicStateReadSet(publicReadSet)) {
    const error = new TypeError('Heal recipient public state changed during roster snapshot');
    error.code = 'R376_SUPPORT_TARGET_OBSERVATION_INVALID';
    throw error;
  }

  const rows = input.candidates.filter(row => row?.skill === selected.skill
    && String(row.kind).toLowerCase() === 'heal');
  if (!rows.length) {
    const error = new Error('selected Heal action has no current legal support-target candidates');
    error.code = 'R376_SUPPORT_TARGET_CANDIDATES_MISSING';
    throw error;
  }

  const ranked = rows.map(row => {
    const handleMatch = /^candidate:(0|[1-9][0-9]*)$/.exec(String(row.handle || ''));
    const candidateIndex = handleMatch ? Number(handleMatch[1]) : NaN;
    const handleBoundToCurrentSet = Number.isSafeInteger(candidateIndex)
      && candidateIndex >= 0 && candidateIndex < input.candidates.length
      && input.candidates[candidateIndex] === row;
    const targetRef = String(row.target || '');
    const targetMatch = /^self:([1-9][0-9]*)$/.exec(targetRef);
    const targetSlot = targetMatch ? Number(targetMatch[1]) : NaN;
    const target = byRef.get(targetRef);
    const health = publicByRef.get(targetRef);
    const hp = health?.hp;
    const maxHP = health?.maxHP;
    if (!handleMatch || !handleBoundToCurrentSet
        || !targetMatch || !Number.isSafeInteger(targetSlot) || targetSlot < 1
        || !target || target.side !== 'self'
        || !isRecord(health) || health.alive !== true
        || typeof hp !== 'number' || !Number.isFinite(hp) || hp <= 0
        || typeof maxHP !== 'number' || !Number.isFinite(maxHP) || maxHP <= 0
        || hp > maxHP) {
      const error = new TypeError('Heal candidate must bind to a living same-side public HP/maxHP observation');
      error.code = 'R376_SUPPORT_TARGET_OBSERVATION_INVALID';
      error.candidateHandle = row?.handle ?? null;
      error.targetRef = row?.target ?? null;
      throw error;
    }
    if (useHighestNominalBaseHeal) {
      const unmodeledRecipientModifiers = [];
      if ((typeof health.poisonTurns === 'number' && Number.isSafeInteger(health.poisonTurns)
          && health.poisonTurns > 0) || health.poisoned === true) {
        unmodeledRecipientModifiers.push('poison_reduction');
      }
      if (typeof health.miracleThreadHealCut === 'number'
          && Number.isSafeInteger(health.miracleThreadHealCut)
          && health.miracleThreadHealCut > 0) {
        unmodeledRecipientModifiers.push('miracle_thread_heal_cut');
      }
      if (unmodeledRecipientModifiers.length > 0) {
        const error = new TypeError(
          'R390 nominal base-heal ranking cannot estimate Engine-applied healing for a recipient with known unmodeled reductions'
        );
        error.code = 'R390_HEAL_MODIFIERS_UNMODELED';
        error.targetRef = targetRef;
        error.unmodeledRecipientModifiers = unmodeledRecipientModifiers;
        throw error;
      }
    }
    const nominalBaseHealAmount = useHighestNominalBaseHeal
      ? Math.min(maxHP - hp, Math.round(maxHP * healRate))
      : null;
    return {
      candidate: row,
      healthFraction: hp / maxHP,
      nominalBaseHealAmount,
      slot: targetSlot,
      index: candidateIndex
    };
  });
  if (useHighestNominalBaseHeal) {
    ranked.sort((left, right) => right.nominalBaseHealAmount - left.nominalBaseHealAmount
      || left.healthFraction - right.healthFraction
      || left.slot - right.slot
      || left.index - right.index);
  } else {
    ranked.sort((left, right) => left.healthFraction - right.healthFraction
      || left.slot - right.slot
      || left.index - right.index);
  }
  return ranked[0].candidate;
}
// Native support targeting consumes allied public state. Detach the exact
// scalar fields through own data descriptors so accessors, inherited values
// and throwing proxies cannot execute caller code or masquerade as known HP.
function appliedHealPolicyError(code, message, details = undefined) {
  const error = new TypeError(message);
  error.code = code;
  if (details && typeof details === 'object') Object.assign(error, details);
  return error;
}
function applyAppliedHealTargetPreference(profile, input, selected) {
  if (!selected || String(selected.kind).toLowerCase() !== 'heal'
      || profile.supportTargetRule !== 'highest_applied_heal') return selected;
  const healRate = getSkill(selected.skill)?.healRate;
  if (typeof healRate !== 'number' || !Number.isFinite(healRate) || healRate <= 0) {
    throw appliedHealPolicyError('R391_HEAL_RATE_INVALID', 'R391 requires a positive canonical Heal rate');
  }
  const units = input?.observation?.units;
  if (!Array.isArray(units)) throw appliedHealPolicyError(
    'R391_HEAL_OBSERVATION_INVALID', 'R391 requires the actor-observable recipient roster');
  const byRef = new Map();
  const publicByRef = new Map();
  const readSet = [];
  for (const unit of units) {
    if (!unit || typeof unit.ref !== 'string' || byRef.has(unit.ref)) {
      throw appliedHealPolicyError('R391_HEAL_OBSERVATION_INVALID',
        'R391 requires unique structural recipient references');
    }
    byRef.set(unit.ref, unit);
    if (unit.side === 'self') publicByRef.set(unit.ref, snapshotSupportRecipientPublicState(unit, readSet));
  }
  const confirm = () => confirmSupportRecipientPublicStateReadSet(readSet);
  if (!confirm()) throw appliedHealPolicyError('R391_HEAL_OBSERVATION_INVALID',
    'R391 recipient state changed during the roster snapshot');
  const rows = input.candidates.filter(row => row?.skill === selected.skill
    && String(row.kind).toLowerCase() === 'heal');
  if (!rows.length) throw appliedHealPolicyError('R391_HEAL_CANDIDATES_MISSING',
    'selected Heal action has no current legal support-target candidates');

  let decisionMultiplier = null;
  let unknownMiracleThreadCount = 0;
  const unknownMiracleThreadIndexByTarget = new Map();
  const candidates = rows.map(row => {
    const getField = field => {
      let descriptor;
      try { descriptor = Object.getOwnPropertyDescriptor(row, field); }
      catch (_error) { return undefined; }
      return descriptor && descriptor.enumerable === true
        && Object.prototype.hasOwnProperty.call(descriptor, 'value')
        ? descriptor.value : undefined;
    };
    if (getField('outcomeStatus') === 'unresolved') {
      throw appliedHealPolicyError('R391_HEAL_MULTIPLIER_INCOMPLETE',
        'R391 cannot rank a Heal candidate with unresolved applied-heal mechanics');
    }
    const multiplier = getField('healMultiplier');
    if (typeof multiplier !== 'number' || !Number.isFinite(multiplier) || multiplier <= 0
        || getField('healMultiplierComplete') !== true
        || getField('healMultiplierStage') !== 'pre_poison') {
      throw appliedHealPolicyError('R391_HEAL_MULTIPLIER_INCOMPLETE',
        'R391 requires a complete own-data positive pre_poison multiplier on every current Heal candidate',
        { targetRef: row?.target ?? null });
    }
    if (decisionMultiplier === null) decisionMultiplier = multiplier;
    else if (decisionMultiplier !== multiplier) {
      throw appliedHealPolicyError('R391_HEAL_MULTIPLIER_SCOPE_INCONSISTENT',
        'all Heal targets in one actor decision must share the same source-bound pre_poison multiplier',
        { targetRef: row?.target ?? null });
    }

    const handleMatch = /^candidate:(0|[1-9][0-9]*)$/.exec(String(row.handle || ''));
    const candidateIndex = handleMatch ? Number(handleMatch[1]) : NaN;
    const targetRef = String(row.target || '');
    const targetMatch = /^self:([1-9][0-9]*)$/.exec(targetRef);
    const targetSlot = targetMatch ? Number(targetMatch[1]) : NaN;
    const target = byRef.get(targetRef);
    const health = publicByRef.get(targetRef);
    const hp = health?.hp;
    const maxHP = health?.maxHP;
    if (!handleMatch || !Number.isSafeInteger(candidateIndex)
        || candidateIndex < 0 || candidateIndex >= input.candidates.length
        || input.candidates[candidateIndex] !== row
        || !targetMatch || !Number.isSafeInteger(targetSlot) || targetSlot < 1
        || !target || target.side !== 'self' || !isRecord(health)
        || health.alive !== true || typeof hp !== 'number' || !Number.isFinite(hp)
        || hp <= 0 || typeof maxHP !== 'number' || !Number.isFinite(maxHP)
        || maxHP <= 0 || hp > maxHP) {
      throw appliedHealPolicyError('R391_HEAL_OBSERVATION_INVALID',
        'R391 candidate must bind to a living same-side own-data HP/maxHP observation',
        { candidateHandle: row?.handle ?? null, targetRef });
    }
    const targetRead = readSet.find(entry => entry.unit === target);
    if (!targetRead) throw appliedHealPolicyError('R391_HEAL_OBSERVATION_INVALID',
      'R391 could not bind the recipient snapshot to its own-data read set', { targetRef });
    const unreadable = (targetRead.fieldReadFailures || [])
      .filter(field => ['poisonTurns', 'poisoned', 'miracleThreadHealCut'].includes(field));
    if (unreadable.length) throw appliedHealPolicyError('R391_HEAL_OBSERVATION_INVALID',
      'R391 cannot score a recipient with unreadable Poison or Miracle Thread state',
      { targetRef, unreadableFields: unreadable });

    const miracleDescriptor = targetRead.fieldDescriptors.miracleThreadHealCut;
    let miracleThreadKnown = false;
    let miracleThreadHealCut = null;
    if (miracleDescriptor) {
      if (miracleDescriptor.enumerable !== true
          || !Object.prototype.hasOwnProperty.call(miracleDescriptor, 'value')
          || typeof miracleDescriptor.value !== 'number'
          || !Number.isSafeInteger(miracleDescriptor.value)
          || miracleDescriptor.value < 0) {
        throw appliedHealPolicyError('R391_HEAL_OBSERVATION_INVALID',
          'R391 requires any present Miracle Thread counter to be an own enumerable nonnegative safe integer',
          { targetRef, field: 'miracleThreadHealCut' });
      }
      miracleThreadKnown = true;
      miracleThreadHealCut = miracleDescriptor.value;
    }
    let unknownMiracleThreadIndex = null;
    if (!miracleThreadKnown) {
      if (!unknownMiracleThreadIndexByTarget.has(targetRef)) {
        unknownMiracleThreadIndexByTarget.set(
          targetRef, unknownMiracleThreadCount++
        );
      }
      unknownMiracleThreadIndex = unknownMiracleThreadIndexByTarget.get(targetRef);
    }
    return {
      candidate: row,
      multiplier,
      targetRef,
      alive: health.alive,
      hp,
      maxHP,
      poisonTurns: Object.prototype.hasOwnProperty.call(health, 'poisonTurns')
        ? health.poisonTurns : undefined,
      poisoned: Object.prototype.hasOwnProperty.call(health, 'poisoned')
        ? health.poisoned : undefined,
      miracleThreadKnown,
      miracleThreadHealCut,
      unknownMiracleThreadIndex,
      healthFraction: hp / maxHP,
      slot: targetSlot,
      index: candidateIndex
    };
  });

  // Miracle Thread is intentionally absent from the standard actor public
  // projection. Missing state therefore remains unknown: enumerate both
  // mechanics-equivalent cases (no cut / positive cut), without assigning a
  // probability. Only adopt an applied-heal winner that is stable across all
  // combinations; otherwise preserve the upstream policy selection.
  const scenarioCount = 2 ** unknownMiracleThreadCount;
  if (!Number.isSafeInteger(scenarioCount) || scenarioCount > 256) {
    throw appliedHealPolicyError('R391_HEAL_HYPOTHESIS_LIMIT',
      'R391 cannot enumerate more than 256 combinations of unknown Miracle Thread state',
      { unknownMiracleThreadCount });
  }
  const robustWinners = new Set();
  for (let scenario = 0; scenario < scenarioCount; scenario += 1) {
    const ranked = candidates.map(candidate => {
      const miracleThreadHealCut = candidate.miracleThreadKnown
        ? candidate.miracleThreadHealCut
        : ((scenario >> candidate.unknownMiracleThreadIndex) & 1);
      const targetForHeal = {
        id: candidate.targetRef,
        side: 'self',
        slotVacant: false,
        alive: candidate.alive,
        hp: candidate.hp,
        maxHP: candidate.maxHP,
        miracleThreadHealCut
      };
      if (candidate.poisonTurns !== undefined) {
        targetForHeal.poisonTurns = candidate.poisonTurns;
      }
      if (candidate.poisoned !== undefined) {
        targetForHeal.poisoned = candidate.poisoned;
      }
      let applied;
      try {
        applied = applySkillHeal(targetForHeal, {
          rate: healRate,
          healMultiplier: candidate.multiplier,
          healMultiplierComplete: true,
          healMultiplierStage: 'pre_poison',
          source: 'R391 applied-heal target ranking'
        });
      } catch (error) {
        throw appliedHealPolicyError('R391_HEAL_OBSERVATION_INVALID',
          'R391 requires the same explicit recipient mechanics state as the maintained Engine Heal helper',
          {
            targetRef: candidate.targetRef,
            engineErrorCode: error && typeof error.code === 'string' ? error.code : 'unknown'
          });
      }
      return {
        candidate,
        appliedHealAmount: applied.healed,
        healthFraction: candidate.healthFraction,
        slot: candidate.slot,
        index: candidate.index
      };
    });
    ranked.sort((left, right) => right.appliedHealAmount - left.appliedHealAmount
      || left.healthFraction - right.healthFraction
      || left.slot - right.slot || left.index - right.index);
    robustWinners.add(ranked[0].index);
    if (robustWinners.size > 1) break;
  }
  if (!confirm()) throw appliedHealPolicyError('R391_HEAL_OBSERVATION_INVALID',
    'R391 recipient state changed while Heal candidate modifiers were inspected');
  if (robustWinners.size !== 1) return selected;
  const winnerIndex = robustWinners.values().next().value;
  return candidates.find(candidate => candidate.index === winnerIndex).candidate;
}

// Heal and Revive target selection share a descriptor-verified read set.
// All reflection and descriptor comparisons here use module-captured R391
// intrinsics. A caller-owned Proxy trap must not be able to replace the global
// reflection functions used by a later capture or confirmation pass.
function snapshotSupportRecipientPrototypeReadSet(publicSource, fields) {
  if (!r391InputIntrinsicsIntact()) return null;
  const chain = [];
  let prototype;
  try {
    prototype = R391_INPUT_INTRINSICS.objectGetPrototypeOf(publicSource);
  } catch (_reflectionError) {
    return null;
  }
  if (!r391InputIntrinsicsIntact()) return null;
  while (prototype !== null) {
    if (chain.length >= 64) return null;
    for (let index = 0; index < chain.length; index += 1) {
      if (chain[index].prototype === prototype) return null;
    }
    const fieldDescriptors = R391_INPUT_INTRINSICS.objectCreate(null);
    for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
      const field = fields[fieldIndex];
      try {
        fieldDescriptors[field] =
          R391_INPUT_INTRINSICS.objectGetOwnPropertyDescriptor(prototype, field) ?? null;
      } catch (_reflectionError) {
        return null;
      }
      if (!r391InputIntrinsicsIntact()) return null;
    }
    chain[chain.length] = { prototype, fieldDescriptors };
    try {
      prototype = R391_INPUT_INTRINSICS.objectGetPrototypeOf(prototype);
    } catch (_reflectionError) {
      return null;
    }
    if (!r391InputIntrinsicsIntact()) return null;
  }
  return chain;
}
function sameSupportRecipientPrototypeReadSet(publicSource, captured, fields) {
  if (!r391InputIntrinsicsIntact()) return false;
  let prototype;
  try {
    prototype = R391_INPUT_INTRINSICS.objectGetPrototypeOf(publicSource);
  } catch (_reflectionError) {
    return false;
  }
  if (!r391InputIntrinsicsIntact()) return false;
  for (let index = 0; index < captured.length; index += 1) {
    const entry = captured[index];
    if (prototype !== entry.prototype) return false;
    for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
      const field = fields[fieldIndex];
      let current;
      try {
        current = R391_INPUT_INTRINSICS.objectGetOwnPropertyDescriptor(prototype, field);
      } catch (_reflectionError) {
        return false;
      }
      if (!r391InputIntrinsicsIntact()
          || !sameSupportRecipientOwnDescriptor(current, entry.fieldDescriptors[field])) return false;
    }
    try {
      prototype = R391_INPUT_INTRINSICS.objectGetPrototypeOf(prototype);
    } catch (_reflectionError) {
      return false;
    }
    if (!r391InputIntrinsicsIntact()) return false;
  }
  return prototype === null;
}
function snapshotSupportRecipientPublicState(unit, readSet, extraFields = []) {
  if (!r391InputIntrinsicsIntact()) return null;
  let wrapperDescriptor;
  try {
    wrapperDescriptor = R391_INPUT_INTRINSICS.objectGetOwnPropertyDescriptor(unit, 'public');
  } catch (_reflectionError) {
    return null;
  }
  if (!r391InputIntrinsicsIntact()
      || !wrapperDescriptor || !r391HasOwn(wrapperDescriptor, 'value')) return null;

  const publicSource = wrapperDescriptor.value;
  let isArray;
  try {
    isArray = R391_INPUT_INTRINSICS.arrayIsArray(publicSource);
  } catch (_reflectionError) {
    return null;
  }
  if (!r391InputIntrinsicsIntact()
      || publicSource === null || typeof publicSource !== 'object' || isArray) return null;

  const fields = [
    'alive', 'hp', 'maxHP', 'poisonTurns', 'poisoned', 'miracleThreadHealCut'
  ];
  if (R391_INPUT_INTRINSICS.arrayIsArray(extraFields)) {
    for (let index = 0; index < extraFields.length; index += 1) {
      const field = extraFields[index];
      if (typeof field !== 'string') continue;
      let alreadyIncluded = false;
      for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
        if (fields[fieldIndex] === field) {
          alreadyIncluded = true;
          break;
        }
      }
      if (!alreadyIncluded) fields[fields.length] = field;
    }
  }
  const prototypeReadSet = snapshotSupportRecipientPrototypeReadSet(publicSource, fields);
  if (prototypeReadSet === null || !r391InputIntrinsicsIntact()) return null;
  const snapshot = R391_INPUT_INTRINSICS.objectCreate(null);
  const fieldDescriptors = R391_INPUT_INTRINSICS.objectCreate(null);
  const fieldReadFailures = [];
  for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
    const field = fields[fieldIndex];
    let descriptor = null;
    let readFailed = false;
    try {
      descriptor = R391_INPUT_INTRINSICS.objectGetOwnPropertyDescriptor(publicSource, field) ?? null;
    } catch (_reflectionError) {
      readFailed = true;
    }
    if (!r391InputIntrinsicsIntact()) return null;
    if (readFailed) fieldReadFailures[fieldReadFailures.length] = field;
    fieldDescriptors[field] = descriptor;
    // An own field shadows its prototypes. When absent, an inherited status
    // value is not an absent source observation.
    if (!descriptor) {
      for (let prototypeIndex = 0; prototypeIndex < prototypeReadSet.length; prototypeIndex += 1) {
        if (prototypeReadSet[prototypeIndex].fieldDescriptors[field] !== null) {
          fieldReadFailures[fieldReadFailures.length] = field;
          break;
        }
      }
    }
    if (!descriptor || descriptor.enumerable !== true
        || !r391HasOwn(descriptor, 'value')) continue;
    snapshot[field] = descriptor.value;
  }
  if (!r391InputIntrinsicsIntact()) return null;
  readSet[readSet.length] = {
    unit,
    wrapperDescriptor,
    publicSource,
    fieldDescriptors,
    fieldReadFailures,
    prototypeReadSet,
    fields
  };
  return snapshot;
}
function sameSupportRecipientOwnDescriptor(current, captured) {
  if (captured === null) return current === undefined;
  if (!current || current.enumerable !== captured.enumerable
      || current.configurable !== captured.configurable) return false;
  const currentHasValue = r391HasOwn(current, 'value');
  const capturedHasValue = r391HasOwn(captured, 'value');
  if (currentHasValue !== capturedHasValue) return false;
  if (currentHasValue) {
    return current.writable === captured.writable
      && R391_INPUT_INTRINSICS.objectIs(current.value, captured.value);
  }
  return R391_INPUT_INTRINSICS.objectIs(current.get, captured.get)
    && R391_INPUT_INTRINSICS.objectIs(current.set, captured.set);
}
function confirmSupportRecipientPublicStateReadSet(readSet) {
  if (!r391InputIntrinsicsIntact()) return false;
  const confirmEntry = entry => {
    let currentWrapper;
    try {
      currentWrapper = R391_INPUT_INTRINSICS.objectGetOwnPropertyDescriptor(entry.unit, 'public');
    } catch (_reflectionError) {
      return false;
    }
    if (!r391InputIntrinsicsIntact()
        || !sameSupportRecipientOwnDescriptor(currentWrapper, entry.wrapperDescriptor)) return false;
    const fields = entry.fields || [
      'alive', 'hp', 'maxHP', 'poisonTurns', 'poisoned', 'miracleThreadHealCut'
    ];
    if (!sameSupportRecipientPrototypeReadSet(
      entry.publicSource, entry.prototypeReadSet, fields
    )) return false;
    for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
      const field = fields[fieldIndex];
      let current;
      try {
        current = R391_INPUT_INTRINSICS.objectGetOwnPropertyDescriptor(entry.publicSource, field);
      } catch (_reflectionError) {
        return false;
      }
      if (!r391InputIntrinsicsIntact()
          || !sameSupportRecipientOwnDescriptor(current, entry.fieldDescriptors[field])) return false;
    }
    return true;
  };
  try {
    // Both directions catch cross-recipient mutation while traps run.
    for (let index = readSet.length - 1; index >= 0; index -= 1) {
      if (!confirmEntry(readSet[index])) return false;
    }
    for (let index = 0; index < readSet.length; index += 1) {
      if (!confirmEntry(readSet[index])) return false;
    }
  } catch (_reflectionError) {
    return false;
  }
  return r391InputIntrinsicsIntact();
}
function applyReviveTargetPreference(profile, input, selected) {
  if (!selected || String(selected.kind).toLowerCase() !== 'revive'
      || profile.reviveTargetRule === 'first_legal') return selected;
  const useResourceFraction = profile.reviveTargetRule === 'highest_resource_fraction';
  if (profile.reviveTargetRule !== 'highest_max_hp' && !useResourceFraction) {
    const error = new TypeError('unsupported revive target rule in normalized actor profile');
    error.code = 'R376_REVIVE_TARGET_RULE_INVALID';
    throw error;
  }

  const units = input?.observation?.units;
  if (!Array.isArray(units)) {
    const error = new TypeError('Revive triage requires the actor-observable unit projection');
    error.code = 'R376_REVIVE_TARGET_OBSERVATION_INVALID';
    throw error;
  }
  const byRef = new Map();
  const publicByRef = new Map();
  const publicReadSet = [];
  for (const unit of units) {
    if (!unit || typeof unit.ref !== 'string' || byRef.has(unit.ref)) {
      const error = new TypeError('Revive triage requires unique structural observation references');
      error.code = 'R376_REVIVE_TARGET_OBSERVATION_INVALID';
      throw error;
    }
    byRef.set(unit.ref, unit);
    if (unit.side === 'self') {
      publicByRef.set(unit.ref, snapshotSupportRecipientPublicState(unit, publicReadSet,
        useResourceFraction ? ['resource', 'resourceMax'] : []));
    }
  }
  if (!confirmSupportRecipientPublicStateReadSet(publicReadSet)) {
    const error = new TypeError('Revive recipient public state changed during roster snapshot');
    error.code = 'R376_REVIVE_TARGET_OBSERVATION_INVALID';
    throw error;
  }

  const rows = input.candidates.filter(row => row?.skill === selected.skill
    && String(row.kind).toLowerCase() === 'revive');
  if (!rows.length) {
    const error = new Error('selected Revive action has no current legal recipient candidates');
    error.code = 'R376_REVIVE_TARGET_CANDIDATES_MISSING';
    throw error;
  }

  const ranked = rows.map(row => {
    const handleMatch = /^candidate:(0|[1-9][0-9]*)$/.exec(String(row.handle || ''));
    const candidateIndex = handleMatch ? Number(handleMatch[1]) : NaN;
    const handleBoundToCurrentSet = Number.isSafeInteger(candidateIndex)
      && candidateIndex >= 0 && candidateIndex < input.candidates.length
      && input.candidates[candidateIndex] === row;
    const targetRef = String(row.target || '');
    const targetMatch = /^self:([1-9][0-9]*)$/.exec(targetRef);
    const targetSlot = targetMatch ? Number(targetMatch[1]) : NaN;
    const target = byRef.get(targetRef);
    const publicState = publicByRef.get(targetRef);
    const hp = publicState?.hp;
    const maxHP = publicState?.maxHP;
    if (!handleMatch || !handleBoundToCurrentSet
        || !targetMatch || !Number.isSafeInteger(targetSlot) || targetSlot < 1
        || !target || target.side !== 'self'
        || !isRecord(publicState) || publicState.alive !== false
        || typeof hp !== 'number' || !Number.isFinite(hp) || hp !== 0
        || typeof maxHP !== 'number' || !Number.isFinite(maxHP) || maxHP <= 0) {
      const error = new TypeError(
        'Revive candidate must bind to a defeated same-side public HP/maxHP observation'
      );
      error.code = 'R376_REVIVE_TARGET_OBSERVATION_INVALID';
      error.candidateHandle = row?.handle ?? null;
      error.targetRef = row?.target ?? null;
      throw error;
    }
    let resourceFraction = null;
    if (useResourceFraction) {
      const targetRead = publicReadSet.find(entry => entry.unit === target);
      const fields = ['resource', 'resourceMax'];
      const unreadable = targetRead?.fieldReadFailures?.filter(field => fields.includes(field)) || [];
      if (!targetRead || unreadable.length > 0) {
        const error = new TypeError(
          'R394 Revive triage requires a stable own-data snapshot of public resource/resourceMax'
        );
        error.code = 'R394_REVIVE_RESOURCE_OBSERVATION_INVALID';
        error.candidateHandle = row.handle;
        error.targetRef = targetRef;
        error.unreadableFields = unreadable;
        throw error;
      }
      const values = fields.map(field => {
        const descriptor = targetRead.fieldDescriptors[field];
        if (!descriptor || descriptor.enumerable !== true
            || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
            || typeof descriptor.value !== 'number'
            || !Number.isFinite(descriptor.value)
            || descriptor.value < 0) {
          const error = new TypeError(
            'R394 Revive triage requires own enumerable finite nonnegative public resource values'
          );
          error.code = 'R394_REVIVE_RESOURCE_OBSERVATION_INVALID';
          error.candidateHandle = row.handle;
          error.targetRef = targetRef;
          error.field = field;
          throw error;
        }
        return descriptor.value;
      });
      const [resource, resourceMax] = values;
      if (resourceMax <= 0 || resource > resourceMax) {
        const error = new TypeError(
          'R394 Revive triage requires resource within its positive public maximum'
        );
        error.code = 'R394_REVIVE_RESOURCE_OBSERVATION_INVALID';
        error.candidateHandle = row.handle;
        error.targetRef = targetRef;
        error.field = resourceMax <= 0 ? 'resourceMax' : 'resource';
        throw error;
      }
      resourceFraction = resource / resourceMax;
    }
    return {
      candidate: row,
      maxHP,
      resourceFraction,
      slot: targetSlot,
      index: candidateIndex
    };
  });
  if (useResourceFraction) {
    // The normalized current resource fraction is a bounded readiness signal.
    // This does not model class-specific skill availability or predict the
    // value of a future action after Revive.
    ranked.sort((left, right) => right.resourceFraction - left.resourceFraction
      || right.maxHP - left.maxHP
      || left.slot - right.slot
      || left.index - right.index);
  } else {
    // Revive restores fixed fractions of maxHP as both health and shield.
    ranked.sort((left, right) => right.maxHP - left.maxHP
      || left.slot - right.slot
      || left.index - right.index);
  }
  return ranked[0].candidate;
}
function advanceProfile(profile, selected, slotIndex) {
  const currentIndex = profile.ownActionIndex;
  if (slotIndex >= 0 && profile.rotationSlots?.length) {
    const skillName = profile.rotationSlots[slotIndex];
    if (skillName && profile.skipIfEffectActive[skillName] === true
        && Object.hasOwn(SKIP_DURATION_OWN_ACTIONS, skillName)) profile.lastUsed[skillName] = currentIndex;
    profile.pointer = (slotIndex + 1) % profile.rotationSlots.length;
  }
  profile.ownActionIndex++;
}
function gameAiProfileInputError(label, message) {
  const error = new TypeError(label + ': ' + message);
  error.code = 'R376_POLICY_PROFILE_INVALID';
  throw error;
}

function snapshotGameAiProfileValue(value, label, state = { nodes: 0 }, depth = 0) {
  state.nodes += 1;
  if (state.nodes > 20000 || depth > 16) {
    gameAiProfileInputError(label, 'exceeds the bounded profile snapshot size');
  }
  if (value === null || value === undefined
      || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      gameAiProfileInputError(label, 'contains a non-finite numeric value');
    }
    return value;
  }
  if (typeof value !== 'object') {
    gameAiProfileInputError(label, 'contains an unsupported non-data value');
  }

  let isArray;
  let prototype;
  let keys;
  try {
    isArray = Array.isArray(value);
    prototype = Object.getPrototypeOf(value);
    keys = Reflect.ownKeys(value);
  } catch (_error) {
    gameAiProfileInputError(label, 'could not be safely inspected');
  }

  if (isArray) {
    let lengthDescriptor;
    try {
      lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
    } catch (_error) {
      gameAiProfileInputError(label, 'array length could not be safely inspected');
    }
    const length = lengthDescriptor?.value;
    if (prototype !== Array.prototype || !lengthDescriptor
        || !Object.hasOwn(lengthDescriptor, 'value')
        || !Number.isSafeInteger(length) || length < 0 || length > 10000
        || keys.length !== length + 1
        || keys.some(key => typeof key !== 'string'
          || (key !== 'length'
            && (!/^(?:0|[1-9]\d*)$/.test(key) || Number(key) >= length)))) {
      gameAiProfileInputError(label, 'must be a dense ordinary array without extra properties');
    }
    const snapshot = [];
    for (let index = 0; index < length; index += 1) {
      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(value, String(index));
      } catch (_error) {
        gameAiProfileInputError(label + '[' + index + ']', 'could not be safely inspected');
      }
      if (!descriptor || descriptor.enumerable !== true
          || !Object.hasOwn(descriptor, 'value')) {
        gameAiProfileInputError(label + '[' + index + ']', 'must be an enumerable own-data element');
      }
      snapshot.push(snapshotGameAiProfileValue(descriptor.value,
        label + '[' + index + ']', state, depth + 1));
    }
    return snapshot;
  }

  if (prototype !== Object.prototype && prototype !== null) {
    gameAiProfileInputError(label, 'must contain only plain own-data records');
  }
  const snapshot = {};
  for (const key of keys) {
    if (typeof key !== 'string' || ['__proto__', 'prototype', 'constructor'].includes(key)) {
      gameAiProfileInputError(label, 'contains an unsupported object key');
    }
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(value, key);
    } catch (_error) {
      gameAiProfileInputError(label + '.' + key, 'could not be safely inspected');
    }
    if (!descriptor || descriptor.enumerable !== true
        || !Object.hasOwn(descriptor, 'value')) {
      gameAiProfileInputError(label + '.' + key, 'must be an enumerable own-data property');
    }
    snapshot[key] = snapshotGameAiProfileValue(descriptor.value,
      label + '.' + key, state, depth + 1);
  }
  return snapshot;
}

function snapshotGameAiActorProfile(profile, label) {
  let isArray;
  let prototype;
  let keys;
  try {
    isArray = Array.isArray(profile);
    prototype = Object.getPrototypeOf(profile);
    keys = Reflect.ownKeys(profile);
  } catch (_error) {
    gameAiProfileInputError(label, 'could not be safely inspected');
  }
  if (!profile || typeof profile !== 'object' || isArray
      || (prototype !== Object.prototype && prototype !== null)) {
    gameAiProfileInputError(label, 'must be a plain actor profile object');
  }
  const snapshot = {};
  for (const key of keys) {
    if (typeof key !== 'string' || ['__proto__', 'prototype', 'constructor'].includes(key)) {
      gameAiProfileInputError(label, 'contains an unsupported object property');
    }
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(profile, key);
    } catch (_error) {
      if (key === 'targetPosterior') {
        throw targetPosteriorError(label + '.targetPosterior could not be safely inspected');
      }
      gameAiProfileInputError(label + '.' + key, 'could not be safely inspected');
    }
    if (!descriptor || descriptor.enumerable !== true
        || !Object.hasOwn(descriptor, 'value')) {
      if (key === 'targetPosterior') {
        throw targetPosteriorError(label + '.targetPosterior must be an enumerable own-data property');
      }
      gameAiProfileInputError(label + '.' + key, 'must be an enumerable own-data property');
    }
    snapshot[key] = key === 'targetPosterior'
      ? normalizeTargetPosterior(descriptor.value)
      : snapshotGameAiProfileValue(descriptor.value, label + '.' + key);
  }
  return snapshot;
}

function snapshotGameAiActorProfiles(profiles, label) {
  let isArray;
  let prototype;
  let keys;
  try {
    isArray = Array.isArray(profiles);
    prototype = Object.getPrototypeOf(profiles);
    keys = Reflect.ownKeys(profiles);
  } catch (_error) {
    gameAiProfileInputError(label, 'could not be safely inspected');
  }
  if (!profiles || typeof profiles !== 'object' || isArray
      || (prototype !== Object.prototype && prototype !== null)) {
    gameAiProfileInputError(label, 'must be a plain actor-reference map');
  }
  const snapshot = {};
  for (const actorRef of keys) {
    if (typeof actorRef !== 'string' || !/^self:\d+$/.test(actorRef)) {
      gameAiProfileInputError(label, 'contains an invalid actor reference key');
    }
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(profiles, actorRef);
    } catch (_error) {
      gameAiProfileInputError(label + '.' + actorRef, 'could not be safely inspected');
    }
    if (!descriptor || descriptor.enumerable !== true
        || !Object.hasOwn(descriptor, 'value')) {
      gameAiProfileInputError(label + '.' + actorRef, 'must be an enumerable own-data profile');
    }
    snapshot[actorRef] = snapshotGameAiActorProfile(
      descriptor.value, label + '.' + actorRef);
  }
  return snapshot;
}

function snapshotGameAiConfiguration(configuration) {
  const invalid = message => {
    const error = new TypeError(message);
    error.code = 'R376_POLICY_CONFIGURATION_INVALID';
    throw error;
  };
  let isArray;
  let prototype;
  let keys;
  try {
    isArray = Array.isArray(configuration);
    prototype = Object.getPrototypeOf(configuration);
    keys = Reflect.ownKeys(configuration);
  } catch (_error) {
    invalid('R376 policy configuration could not be safely inspected');
  }
  if (!configuration || typeof configuration !== 'object' || isArray
      || (prototype !== Object.prototype && prototype !== null)) {
    invalid('R376 policy configuration must be a plain own-data record');
  }
  const allowed = new Set([
    'tauntAwareTargetPreference',
    'stunAwareTargetPreference',
    'stunAvoidanceTargetPreference',
    'retiredClientBacklineGuardHypothesis',
    'poisonedTargetSynergyPreference',
    'shieldAwareTargetPreference',
    'finalSentencePoisonedLifestealPreference',
    'maxHpRiderTargetPreference',
    'appliedHealTargetPreference'
  ]);
  const snapshot = {};
  for (const key of keys) {
    if (typeof key !== 'string' || !allowed.has(key)) {
      invalid('R376 policy configuration contains an unsupported field');
    }
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(configuration, key);
    } catch (_error) {
      invalid('R376 policy configuration field could not be safely inspected');
    }
    if (!descriptor || descriptor.enumerable !== true || !Object.hasOwn(descriptor, 'value')) {
      invalid('R376 policy configuration fields must be enumerable own-data properties');
    }
    if (descriptor.value != null && typeof descriptor.value !== 'boolean') {
      invalid('R376 policy configuration fields must be boolean when supplied');
    }
    snapshot[key] = descriptor.value;
  }
  return Object.freeze(snapshot);
}

function snapshotGameAiPolicyOptions(options) {
  const invalid = message => {
    const error = new TypeError(message);
    error.code = 'R376_POLICY_OPTIONS_INVALID';
    throw error;
  };
  let isArray;
  let prototype;
  let keys;
  try {
    isArray = Array.isArray(options);
    prototype = Object.getPrototypeOf(options);
    keys = Reflect.ownKeys(options);
  } catch (_error) {
    invalid('R376 policy options could not be safely inspected');
  }
  if (!options || typeof options !== 'object' || isArray
      || (prototype !== Object.prototype && prototype !== null)) {
    invalid('R376 policy options must be a plain object');
  }
  const allowed = new Set([
    'id', 'version', 'seed', 'profiles', 'defaultProfile', 'configuration'
  ]);
  const snapshot = {};
  for (const key of keys) {
    // Unknown option names are ignored as they were by the former destructured
    // signature; their values are never accessed.
    if (typeof key !== 'string' || !allowed.has(key)) continue;
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(options, key);
    } catch (_error) {
      invalid('R376 policy option ' + key + ' could not be safely inspected');
    }
    if (!descriptor || descriptor.enumerable !== true
        || !Object.hasOwn(descriptor, 'value')) {
      invalid('R376 policy option ' + key + ' must be an enumerable own-data property');
    }
    if (key === 'seed' && descriptor.value !== null
        && !['number', 'string', 'boolean'].includes(typeof descriptor.value)) {
      invalid('R376 policy seed must be a primitive number, string or boolean');
    }
    snapshot[key] = descriptor.value;
  }
  return snapshot;
}

function createGameAiBehaviorPolicy(options = {}) {
  const safeOptions = snapshotGameAiPolicyOptions(options);
  const id = safeOptions.id === undefined ? 'veyra-game-ai-user-rotation-proxy-r376' : safeOptions.id;
  const version = safeOptions.version === undefined ? 'r376-user-rotation-sticky-target-v3' : safeOptions.version;
  const seed = safeOptions.seed === undefined ? 37601 : safeOptions.seed;
  const profiles = safeOptions.profiles === undefined ? {} : safeOptions.profiles;
  const defaultProfile = safeOptions.defaultProfile === undefined ? {} : safeOptions.defaultProfile;
  let configuration = safeOptions.configuration === undefined ? {} : safeOptions.configuration;
  if (typeof id !== 'string' || !id.trim() || typeof version !== 'string' || !version.trim()) {
    throw new TypeError('policy id and version must be nonempty strings');
  }
  const profileInputs = snapshotGameAiActorProfiles(profiles, 'profiles');
  const defaultProfileInput = snapshotGameAiActorProfile(defaultProfile, 'defaultProfile');
  configuration = snapshotGameAiConfiguration(configuration);
  if (configuration.poisonedTargetSynergyPreference != null
      && typeof configuration.poisonedTargetSynergyPreference !== 'boolean') {
    throw new TypeError('configuration.poisonedTargetSynergyPreference must be boolean when supplied');
  }
  const poisonedTargetSynergyEnabled = configuration.poisonedTargetSynergyPreference === true;
  const isR395CompoundTargetValueVersion = version === R395_COMPOUND_TARGET_VALUE_POLICY_VERSION;
  const isR384PoisonSynergyVersion = version === R384_POISON_SYNERGY_POLICY_VERSION
    || isR395CompoundTargetValueVersion;
  if (poisonedTargetSynergyEnabled !== isR384PoisonSynergyVersion) {
    r384ConfigurationError('R384_POLICY_VERSION_MISMATCH',
      'the poisoned-target synergy preference requires the exact R384 policy version and cannot be disabled under that version');
  }
  const shieldAwareTargetPreferenceEnabled = configuration.shieldAwareTargetPreference === true;
  const isR386ShieldSynergyVersion = version === R386_SHIELD_SYNERGY_POLICY_VERSION
    || isR395CompoundTargetValueVersion;
  if (shieldAwareTargetPreferenceEnabled !== isR386ShieldSynergyVersion) {
    r386ConfigurationError('R386_POLICY_VERSION_MISMATCH',
      'the shield-aware target preference requires the exact R386 policy version and cannot be disabled under that version');
  }
  if (configuration.finalSentencePoisonedLifestealPreference != null
      && typeof configuration.finalSentencePoisonedLifestealPreference !== 'boolean') {
    throw new TypeError('configuration.finalSentencePoisonedLifestealPreference must be boolean when supplied');
  }
  const finalSentencePoisonedLifestealEnabled = configuration.finalSentencePoisonedLifestealPreference === true;
  const isR387FinalSentenceLifestealVersion = version === R387_FINAL_SENTENCE_LIFESTEAL_POLICY_VERSION
    || isR395CompoundTargetValueVersion;
  if (finalSentencePoisonedLifestealEnabled !== isR387FinalSentenceLifestealVersion) {
    r387ConfigurationError('R387_POLICY_VERSION_MISMATCH',
      'the Final Sentence poisoned-lifesteal preference requires the exact R387 policy version and cannot be disabled under that version');
  }
  const maxHpRiderTargetPreferenceEnabled = configuration.maxHpRiderTargetPreference === true;
  const isR388MaxHpRiderValueVersion = version === R388_MAX_HP_RIDER_VALUE_POLICY_VERSION
    || isR395CompoundTargetValueVersion;
  if (maxHpRiderTargetPreferenceEnabled !== isR388MaxHpRiderValueVersion) {
    r388ConfigurationError('R388_POLICY_VERSION_MISMATCH',
      'the max-HP rider target preference requires the exact R388 policy version and cannot be disabled under that version');
  }
  const appliedHealTargetPreferenceEnabled = configuration.appliedHealTargetPreference === true;
  const isR391AppliedHealValueVersion = version === R391_APPLIED_HEAL_POLICY_VERSION;
  const isR394ReviveResourceFractionVersion = version === R394_REVIVE_RESOURCE_FRACTION_POLICY_VERSION;
  if (appliedHealTargetPreferenceEnabled !== isR391AppliedHealValueVersion) {
    r391ConfigurationError('R391_POLICY_VERSION_MISMATCH',
      'the applied-heal target preference requires the exact R391 policy version and cannot be disabled under that version');
  }
  if (configuration.stunAwareTargetPreference != null
      && typeof configuration.stunAwareTargetPreference !== 'boolean') {
    throw new TypeError('configuration.stunAwareTargetPreference must be boolean when supplied');
  }
  if (configuration.stunAvoidanceTargetPreference != null
      && typeof configuration.stunAvoidanceTargetPreference !== 'boolean') {
    throw new TypeError('configuration.stunAvoidanceTargetPreference must be boolean when supplied');
  }
  if (configuration.stunAwareTargetPreference === true
      && configuration.stunAvoidanceTargetPreference === true) {
    const error = new TypeError('stun focus and stun avoidance target preferences are mutually exclusive');
    error.code = 'R376_STUN_TARGET_PREFERENCE_CONFLICT';
    throw error;
  }
  const normalizedProfiles = {};
  for (const [key, value] of Object.entries(profileInputs)) normalizedProfiles[key] = makeActorProfile(value);
  const normalizedDefault = makeActorProfile(defaultProfileInput);
  if (!isR391AppliedHealValueVersion
      && [normalizedDefault, ...Object.values(normalizedProfiles)]
        .some(profile => profile.supportTargetRule === 'highest_applied_heal')) {
    r391ConfigurationError('R391_POLICY_VERSION_MISMATCH',
      'highest_applied_heal support targeting requires the exact R391 policy version');
  }
  if (isR391AppliedHealValueVersion
      && [normalizedDefault, ...Object.values(normalizedProfiles)]
        .some(profile => profile.supportTargetRule !== 'highest_applied_heal')) {
    r391ConfigurationError('R391_POLICY_PROFILE_MISMATCH',
      'R391 profiles must use the version-pinned highest_applied_heal support-target rule');
  }
  const reviveProfiles = [normalizedDefault, ...Object.values(normalizedProfiles)];
  if (!isR394ReviveResourceFractionVersion
      && reviveProfiles.some(profile => profile.reviveTargetRule === 'highest_resource_fraction')) {
    r394ConfigurationError('R394_POLICY_VERSION_MISMATCH',
      'highest_resource_fraction requires the exact R394 policy version');
  }
  if (isR394ReviveResourceFractionVersion
      && reviveProfiles.some(profile => profile.reviveTargetRule !== 'highest_resource_fraction')) {
    r394ConfigurationError('R394_POLICY_PROFILE_MISMATCH',
      'R394 profiles must retain the version-pinned highest_resource_fraction Revive rule');
  }
  const normalizedSeed = Number(seed) >>> 0;
  // Policy identity must be derived from the same normalized state the
  // simulator will actually use. Hashing caller-owned profiles here would
  // traverse an already validated targetPosterior Proxy again and invoke its
  // get trap (or execute getters on unrelated profile fields).
  const configForHash = {
    seed: normalizedSeed,
    profiles: normalizedProfiles,
    defaultProfile: normalizedDefault,
    configuration,
    modelVersion: version,
    targetRandomizationProtocol: TARGET_RANDOMIZATION_PROTOCOL
  };
  const configSha256 = hashConfig(configForHash);
  const states = new Map();
  function profileFor(actorRef) {
    if (!states.has(actorRef)) {
      const original = normalizedProfiles[actorRef] || normalizedDefault;
      states.set(actorRef, structuredClone(original));
    }
    return states.get(actorRef);
  }
  function selectAction(input) {
    const selectorInput = isR391AppliedHealValueVersion
      ? r391SnapshotSelectorInput(input) : input;
    input = selectorInput;
    if (!isRecord(input) || !isRecord(input.observation) || !Array.isArray(input.candidates)
        || !input.candidates.length || !isRecord(input.observation.perspective)) {
      throw new TypeError('actor-observable selector input with legal candidates is required');
    }
    const actorRef = String(input.observation.perspective.actorRef || '');
    if (!actorRef) throw new TypeError('selector input is missing structural actorRef');
    const active = input.observation.units.find(unit => unit.ref === actorRef);
    if (!active || active.side !== 'self' || !isRecord(active.public)) throw new TypeError('active actor public observation is missing');
    const hadProfile = states.has(actorRef);
    const profile = profileFor(actorRef);
    const profileBefore = hadProfile ? structuredClone(profile) : null;
    try {
      const chosen = selectRotationSkill(profile, input.candidates, active.public);
      if (!chosen.candidate || typeof chosen.candidate.handle !== 'string') throw new Error('no legal candidate was selected');
      const targeted = applyTargetPreference(profile, input, chosen.candidate, configuration, normalizedSeed);
      const supportTargeted = applySupportTargetPreference(profile, input, targeted);
      const appliedHealTargeted = applyAppliedHealTargetPreference(profile, input, supportTargeted);
      const reviveTargeted = applyReviveTargetPreference(profile, input, appliedHealTargeted);
      advanceProfile(profile, reviveTargeted, chosen.slotIndex);
      return reviveTargeted.handle;
    } catch (error) {
      // Invalid target observations/candidate identities must not consume an
      // actor's rotation slot, sticky target or even create a partial actor row.
      if (hadProfile) states.set(actorRef, profileBefore);
      else states.delete(actorRef);
      throw error;
    }
  }
  return Object.freeze({
    id, version, configSha256, selectAction,
    snapshotState() {
      const out = {};
      for (const [key, value] of states.entries()) out[key] = structuredClone(value);
      return { schema: 'veyra_game_ai_behavior_policy_state_r376_v1', policyId: id, version, configSha256, actors: out };
    },
    restoreState(snapshot) {
      if (!isRecord(snapshot) || snapshot.schema !== 'veyra_game_ai_behavior_policy_state_r376_v1'
          || snapshot.policyId !== id || snapshot.version !== version || snapshot.configSha256 !== configSha256
          || !isRecord(snapshot.actors)) {
        const error = new Error('game-AI behavior snapshot identity/schema does not match this configured policy');
        error.code = 'R376_POLICY_STATE_IDENTITY_MISMATCH';
        throw error;
      }
      const staged = new Map();
      for (const [actorRef, actorState] of Object.entries(snapshot.actors)) {
        if (!/^self:\d+$/.test(actorRef)) throw new TypeError(`invalid saved actor reference: ${actorRef}`);
        const restoredProfile = makeActorProfile(actorState);
        if (isR391AppliedHealValueVersion && restoredProfile.supportTargetRule !== 'highest_applied_heal') {
          r391ConfigurationError('R391_POLICY_PROFILE_MISMATCH',
            'restored R391 actor state must retain the version-pinned highest_applied_heal support-target rule');
        }
        if (!isR391AppliedHealValueVersion
            && restoredProfile.supportTargetRule === 'highest_applied_heal') {
          r391ConfigurationError('R391_POLICY_VERSION_MISMATCH',
            'restored highest_applied_heal state requires the exact R391 policy version');
        }
        if (isR394ReviveResourceFractionVersion
            && restoredProfile.reviveTargetRule !== 'highest_resource_fraction') {
          r394ConfigurationError('R394_POLICY_PROFILE_MISMATCH',
            'restored R394 actor state must retain the version-pinned resource Revive rule');
        }
        if (!isR394ReviveResourceFractionVersion
            && restoredProfile.reviveTargetRule === 'highest_resource_fraction') {
          r394ConfigurationError('R394_POLICY_VERSION_MISMATCH',
            'restored highest_resource_fraction state requires the exact R394 policy version');
        }
        staged.set(actorRef, restoredProfile);
      }
      states.clear();
      for (const [actorRef, actorState] of staged.entries()) states.set(actorRef, actorState);
      return { restoredActorCount: states.size, policyId: id, configSha256 };
    },
    describe() {
      return { schema: 'veyra_game_ai_behavior_policy_r376_v1', id, version, configSha256,
        policyScope: 'game_managed_or_timeout_opponent_proxy',
        sourceModel: 'legacy_v2_9_5_rotation_and_v2_9_8_skip_target_model',
        sourceEvidence: {
          rotation: { reportedSoloMatches: 5388, enemyExactRotationFraction: 0.990, allyAutoExactRotationFraction: 0.988,
            manualControlIsSeparate: true, independentlyReproducedInR376: false },
          targeting: { reportedTeamMatches: 1058, reportedAttackDecisions: 12518, heldOutOddMatches: true,
            independentlyReproducedInR376: false }
        },
        targetRulesQualification: 'observational_prior_not_server_authenticated',
        tauntTargetPreference: configuration.tauntAwareTargetPreference === false
          ? 'disabled'
          : 'active_taunter_preference_within_current_legal_candidates_only',
        stunAwareTargetPreference: configuration.stunAwareTargetPreference === true
          ? 'prefer_known_active_stun_within_current_legal_candidates_only'
          : 'disabled',
        stunAvoidanceTargetPreference: configuration.stunAvoidanceTargetPreference === true
          ? 'exclude_known_active_stun_within_current_preference_subset_when_an_alternative_remains; retain_unknown_status'
          : 'disabled',
        poisonedTargetSynergyPreference: configuration.poisonedTargetSynergyPreference === true
          ? 'prefer_known_poisoned_targets_only_when_all_current_legal_targets_have_consistent_public_poison_state_and_the_selected_skill_has_a_target_specific_poison_damage_rule_or_a_crit_only_poison_rider_with_a_known_positive_effective_crit_chance_from_actor_base_plus_skill_rider_or_force_crit_and_no_unresolved_active_actor_timed_effects'
          : 'disabled',
        poisonedTargetSynergyQualification: configuration.poisonedTargetSynergyPreference === true
          ? 'explicit_simulator_assumption_not_observed_opponent_behavior_or_server_target_legality'
          : 'not_applicable',
        shieldAwareTargetPreference: configuration.shieldAwareTargetPreference === true
          ? 'prefer_known_shielded_targets_only_when_all_current_legal_targets_have_finite_own_data_public_shield_and_the_selected_skill_has_a_canonical_damageVsShieldMultiplier_greater_than_one'
          : 'disabled',
        shieldAwareTargetQualification: configuration.shieldAwareTargetPreference === true
          ? 'explicit_simulator_assumption_not_observed_opponent_behavior_or_server_target_legality;aggregate_public_shield_value_only'
          : 'not_applicable',
        maxHpRiderTargetPreference: configuration.maxHpRiderTargetPreference === true
          ? 'prefer_candidates_with_the_largest_known_maxHP_times_the_canonical_poison_conditioned_targetMaxHpDamage_rate_only_when_every_current_legal_target_has_own_positive_numeric_maxHP_and_consistent_public_poison_state'
          : 'disabled',
        appliedHealTargetPreference: configuration.appliedHealTargetPreference === true
          ? 'rank_current_legal_Heal_candidates_by_the_maintained_applySkillHeal_result_using_complete_same-decision_pre_poison_multiplier_and_explicit_Poison_state'
          : 'disabled',
        appliedHealTargetQualification: configuration.appliedHealTargetPreference === true
          ? 'conditional_simulator_hypothesis_only_not_observed_opponent_behavior_or_server_target_legality;missing_miracleThreadHealCut_is_unknown_not_zero'
          : 'not_applicable',
        appliedHealUnknownHandling: configuration.appliedHealTargetPreference === true
          ? 'enumerate_no_cut_and_positive_cut_alternatives_for_each_missing_Miracle_Thread_counter_without_probabilities;adopt_the_applied_heal_winner_only_if_identical_across_every_combination_else_retain_upstream_policy_choice'
          : 'not_applicable',
        appliedHealAmountSource: configuration.appliedHealTargetPreference === true
          ? 'src/core/effects.js applySkillHeal shared_with_native_transition' : 'not_applicable',
        maxHpRiderTargetQualification: configuration.maxHpRiderTargetPreference === true
          ? 'explicit_simulator_assumption_not_observed_opponent_behavior_or_server_target_legality;ranks_only_the_canonical_maxHP_rider_component_not_total_expected_damage_after_other_target_modifiers'
          : 'not_applicable',
        finalSentencePoisonedLifestealPreference: configuration.finalSentencePoisonedLifestealPreference === true
          ? 'prefer_known_poisoned_targets_only_when_all_current_legal_targets_have_consistent_poison_and_numeric_hp_and_actor_missing_hp_covers_20_percent_of_the_largest_legal_target_hp'
          : 'disabled',
        finalSentencePoisonedLifestealQualification: configuration.finalSentencePoisonedLifestealPreference === true
          ? 'explicit_simulator_assumption_not_observed_opponent_targeting_or_server_target_legality;uses_target_hp_upper_bound_not_damage_prediction;actual_lifesteal_requires_non_evaded_hit_and_living_actor'
          : 'not_applicable',
        compoundTargetValuePolicy: isR395CompoundTargetValueVersion
          ? 'composes_existing_R384_poison_R387_Final_Sentence_lifesteal_R386_shield_and_R388_maxHP_target_preferences_without_a_joint_numeric_expected_damage_score'
          : 'not_applicable',
        compoundTargetValueQualification: isR395CompoundTargetValueVersion
          ? 'simulator_assumption_only;each_preference_activates_only_for_its_canonical_skill_rider_and_complete_actor_observable_state;current_Engine_legal_candidate_set_is_preserved;unknown_inputs_do_not_become_zero_or_trigger_a_preference'
          : 'not_applicable',
        policyFamily: isR394ReviveResourceFractionVersion
          ? 'r394_revive_resource_fraction'
          : isR395CompoundTargetValueVersion
            ? 'r395_compound_target_value'
            : configuration.appliedHealTargetPreference === true
          ? 'r391_applied_heal_value'
          : configuration.finalSentencePoisonedLifestealPreference === true
          ? 'r387_final_sentence_poisoned_lifesteal'
          : configuration.maxHpRiderTargetPreference === true
            ? 'r388_max_hp_rider_target_value'
            : configuration.shieldAwareTargetPreference === true
            ? 'r386_shield_aware_target_synergy'
            : configuration.poisonedTargetSynergyPreference === true
              ? 'r384_poisoned_target_synergy'
              : 'r376_game_managed_rotation',
        retiredClientBacklineGuardHypothesis: configuration.retiredClientBacklineGuardHypothesis === true
          ? 'enabled_policy_preference_only_not_server_legality'
          : 'disabled_default_not_server_legality',
        defaultReviveTargetRule: normalizedDefault.reviveTargetRule,
        actorReviveTargetRules: Object.fromEntries(Object.entries(normalizedProfiles)
          .map(([actorRef, actorProfile]) => [actorRef, actorProfile.reviveTargetRule])),
        reviveTargetRuleQualification: isR394ReviveResourceFractionVersion
          ? 'simulator_only_current_resource_fraction; own-data resource/resourceMax in PUBLIC_UNIT_FIELDS; readiness hypothesis only, not class-specific action value, observed opponent behavior, or server target legality'
          : 'simulator_policy_alternative_only; not_observed_opponent_targeting_or_server_legality',
        unresolvedActorRefs: [...states.entries()].filter(([, state]) => state.status === 'unresolved_rotation').map(([key]) => key)
      };
    }
  });
}
function r384ConfigurationError(code, message) {
  const error = new TypeError(message);
  error.code = code;
  throw error;
}

function createR384PoisonSynergyPolicyDescriptor(options = {}) {
  const safeOptions = snapshotGameAiPolicyOptions(options);
  if (safeOptions.version !== undefined
      && safeOptions.version !== R384_POISON_SYNERGY_POLICY_VERSION) {
    r384ConfigurationError('R384_POLICY_VERSION_MISMATCH',
      'R384 poison-synergy policy version is pinned and cannot be overridden');
  }
  const callerConfiguration = safeOptions.configuration === undefined
    ? {} : snapshotGameAiConfiguration(safeOptions.configuration);
  if (callerConfiguration.poisonedTargetSynergyPreference === false) {
    r384ConfigurationError('R384_POISON_SYNERGY_CONFIGURATION_INVALID',
      'R384 poison-synergy policy cannot disable its version-pinned target preference');
  }
  const configuration = Object.freeze({
    ...callerConfiguration,
    poisonedTargetSynergyPreference: true
  });
  const frozenOptions = Object.freeze({
    id: safeOptions.id === undefined
      ? 'veyra-r384-poisoned-target-synergy-policy'
      : safeOptions.id,
    version: R384_POISON_SYNERGY_POLICY_VERSION,
    seed: safeOptions.seed === undefined ? 38401 : safeOptions.seed,
    profiles: safeOptions.profiles === undefined
      ? {} : snapshotGameAiActorProfiles(safeOptions.profiles, 'profiles'),
    defaultProfile: safeOptions.defaultProfile === undefined
      ? {} : snapshotGameAiActorProfile(safeOptions.defaultProfile, 'defaultProfile'),
    configuration
  });
  const firstPolicy = createGameAiBehaviorPolicy(frozenOptions);
  return Object.freeze({
    id: firstPolicy.id,
    version: R384_POISON_SYNERGY_POLICY_VERSION,
    configSha256: firstPolicy.configSha256,
    createPolicy: () => createGameAiBehaviorPolicy(frozenOptions)
  });
}

function r386ConfigurationError(code, message) {
  const error = new TypeError(message);
  error.code = code;
  throw error;
}

function createR386ShieldSynergyPolicyDescriptor(options = {}) {
  const safeOptions = snapshotGameAiPolicyOptions(options);
  if (safeOptions.version !== undefined
      && safeOptions.version !== R386_SHIELD_SYNERGY_POLICY_VERSION) {
    r386ConfigurationError('R386_POLICY_VERSION_MISMATCH',
      'R386 shield-synergy policy version is pinned and cannot be overridden');
  }
  const callerConfiguration = safeOptions.configuration === undefined
    ? {} : snapshotGameAiConfiguration(safeOptions.configuration);
  if (callerConfiguration.shieldAwareTargetPreference === false) {
    r386ConfigurationError('R386_SHIELD_SYNERGY_CONFIGURATION_INVALID',
      'R386 shield-synergy policy cannot disable its version-pinned target preference');
  }
  const configuration = Object.freeze({
    ...callerConfiguration,
    shieldAwareTargetPreference: true
  });
  const frozenOptions = Object.freeze({
    id: safeOptions.id === undefined
      ? 'veyra-r386-shield-aware-target-synergy-policy'
      : safeOptions.id,
    version: R386_SHIELD_SYNERGY_POLICY_VERSION,
    seed: safeOptions.seed === undefined ? 38601 : safeOptions.seed,
    profiles: safeOptions.profiles === undefined
      ? {} : snapshotGameAiActorProfiles(safeOptions.profiles, 'profiles'),
    defaultProfile: safeOptions.defaultProfile === undefined
      ? {} : snapshotGameAiActorProfile(safeOptions.defaultProfile, 'defaultProfile'),
    configuration
  });
  const firstPolicy = createGameAiBehaviorPolicy(frozenOptions);
  return Object.freeze({
    id: firstPolicy.id,
    version: R386_SHIELD_SYNERGY_POLICY_VERSION,
    configSha256: firstPolicy.configSha256,
    createPolicy: () => createGameAiBehaviorPolicy(frozenOptions)
  });
}

function r387ConfigurationError(code, message) {
  const error = new TypeError(message);
  error.code = code;
  throw error;
}

function createR387FinalSentencePoisonedLifestealPolicyDescriptor(options = {}) {
  const safeOptions = snapshotGameAiPolicyOptions(options);
  if (safeOptions.version !== undefined
      && safeOptions.version !== R387_FINAL_SENTENCE_LIFESTEAL_POLICY_VERSION) {
    r387ConfigurationError('R387_POLICY_VERSION_MISMATCH',
      'R387 Final Sentence lifesteal policy version is pinned and cannot be overridden');
  }
  const callerConfiguration = safeOptions.configuration === undefined
    ? {} : snapshotGameAiConfiguration(safeOptions.configuration);
  if (callerConfiguration.finalSentencePoisonedLifestealPreference === false) {
    r387ConfigurationError('R387_POLICY_CONFIGURATION_INVALID',
      'R387 Final Sentence lifesteal preference cannot be disabled');
  }
  const configuration = Object.freeze({
    ...callerConfiguration,
    finalSentencePoisonedLifestealPreference: true
  });
  const frozenOptions = Object.freeze({
    id: safeOptions.id === undefined
      ? 'veyra-r387-final-sentence-poisoned-lifesteal-policy'
      : safeOptions.id,
    version: R387_FINAL_SENTENCE_LIFESTEAL_POLICY_VERSION,
    seed: safeOptions.seed === undefined ? 38701 : safeOptions.seed,
    profiles: safeOptions.profiles === undefined
      ? {} : snapshotGameAiActorProfiles(safeOptions.profiles, 'profiles'),
    defaultProfile: safeOptions.defaultProfile === undefined
      ? {} : snapshotGameAiActorProfile(safeOptions.defaultProfile, 'defaultProfile'),
    configuration
  });
  const firstPolicy = createGameAiBehaviorPolicy(frozenOptions);
  return Object.freeze({
    id: firstPolicy.id,
    version: R387_FINAL_SENTENCE_LIFESTEAL_POLICY_VERSION,
    configSha256: firstPolicy.configSha256,
    createPolicy: () => createGameAiBehaviorPolicy(frozenOptions)
  });
}

function r388ConfigurationError(code, message) {
  const error = new TypeError(message);
  error.code = code;
  throw error;
}

function createR388MaxHpRiderValuePolicyDescriptor(options = {}) {
  const safeOptions = snapshotGameAiPolicyOptions(options);
  if (safeOptions.version !== undefined
      && safeOptions.version !== R388_MAX_HP_RIDER_VALUE_POLICY_VERSION) {
    r388ConfigurationError('R388_POLICY_VERSION_MISMATCH',
      'R388 max-HP rider-value policy version is pinned and cannot be overridden');
  }
  const callerConfiguration = safeOptions.configuration === undefined
    ? {} : snapshotGameAiConfiguration(safeOptions.configuration);
  if (callerConfiguration.maxHpRiderTargetPreference === false) {
    r388ConfigurationError('R388_MAX_HP_CONFIGURATION_INVALID',
      'R388 max-HP rider-value target preference cannot be disabled');
  }
  const configuration = Object.freeze({
    ...callerConfiguration,
    maxHpRiderTargetPreference: true
  });
  const frozenOptions = Object.freeze({
    id: safeOptions.id === undefined
      ? 'veyra-r388-max-hp-rider-target-value-policy'
      : safeOptions.id,
    version: R388_MAX_HP_RIDER_VALUE_POLICY_VERSION,
    seed: safeOptions.seed === undefined ? 38801 : safeOptions.seed,
    profiles: safeOptions.profiles === undefined
      ? {} : snapshotGameAiActorProfiles(safeOptions.profiles, 'profiles'),
    defaultProfile: safeOptions.defaultProfile === undefined
      ? {} : snapshotGameAiActorProfile(safeOptions.defaultProfile, 'defaultProfile'),
    configuration
  });
  const firstPolicy = createGameAiBehaviorPolicy(frozenOptions);
  return Object.freeze({
    id: firstPolicy.id,
    version: R388_MAX_HP_RIDER_VALUE_POLICY_VERSION,
    configSha256: firstPolicy.configSha256,
    createPolicy: () => createGameAiBehaviorPolicy(frozenOptions)
  });
}

function r395ConfigurationError(code, message) {
  const error = new TypeError(message);
  error.code = code;
  throw error;
}

/**
 * Compose the existing per-skill R384/R386/R387/R388 target-value preferences
 * under one immutable response-policy identity. The preferences remain
 * conditional on their canonical skill riders and complete actor-observable
 * inputs; this does not create candidates or calculate a joint expected-damage
 * score.
 */
function createR395CompoundTargetValuePolicyDescriptor(options = {}) {
  const safeOptions = snapshotGameAiPolicyOptions(options);
  if (safeOptions.version !== undefined
      && safeOptions.version !== R395_COMPOUND_TARGET_VALUE_POLICY_VERSION) {
    r395ConfigurationError('R395_POLICY_VERSION_MISMATCH',
      'R395 compound target-value policy version is pinned and cannot be overridden');
  }
  const callerConfiguration = safeOptions.configuration === undefined
    ? {} : snapshotGameAiConfiguration(safeOptions.configuration);
  const requiredPreferences = [
    'poisonedTargetSynergyPreference',
    'finalSentencePoisonedLifestealPreference',
    'shieldAwareTargetPreference',
    'maxHpRiderTargetPreference'
  ];
  for (let index = 0; index < requiredPreferences.length; index += 1) {
    const preference = requiredPreferences[index];
    if (callerConfiguration[preference] === false) {
      r395ConfigurationError('R395_COMPOUND_TARGET_VALUE_CONFIGURATION_INVALID',
        'R395 cannot disable its version-pinned ' + preference);
    }
  }
  if (callerConfiguration.appliedHealTargetPreference === true) {
    r395ConfigurationError('R395_COMPOUND_TARGET_VALUE_CONFIGURATION_INVALID',
      'R395 does not combine the separately versioned R391 applied-Heal policy');
  }
  const configuration = Object.freeze({
    ...callerConfiguration,
    poisonedTargetSynergyPreference: true,
    finalSentencePoisonedLifestealPreference: true,
    shieldAwareTargetPreference: true,
    maxHpRiderTargetPreference: true
  });
  const frozenOptions = Object.freeze({
    id: safeOptions.id === undefined
      ? 'veyra-r395-compound-target-value-policy'
      : safeOptions.id,
    version: R395_COMPOUND_TARGET_VALUE_POLICY_VERSION,
    seed: safeOptions.seed === undefined ? 39501 : safeOptions.seed,
    profiles: safeOptions.profiles === undefined
      ? {} : snapshotGameAiActorProfiles(safeOptions.profiles, 'profiles'),
    defaultProfile: safeOptions.defaultProfile === undefined
      ? {} : snapshotGameAiActorProfile(safeOptions.defaultProfile, 'defaultProfile'),
    configuration
  });
  const firstPolicy = createGameAiBehaviorPolicy(frozenOptions);
  return Object.freeze({
    id: firstPolicy.id,
    version: R395_COMPOUND_TARGET_VALUE_POLICY_VERSION,
    configSha256: firstPolicy.configSha256,
    createPolicy: () => createGameAiBehaviorPolicy(frozenOptions)
  });
}

function r391ConfigurationError(code, message) {
  const error = new TypeError(message);
  error.code = code;
  throw error;
}
function createR391AppliedHealValuePolicyDescriptor(options = {}) {
  const safeOptions = snapshotGameAiPolicyOptions(options);
  if (safeOptions.version !== undefined && safeOptions.version !== R391_APPLIED_HEAL_POLICY_VERSION) {
    r391ConfigurationError('R391_POLICY_VERSION_MISMATCH',
      'R391 applied-heal policy version is pinned and cannot be overridden');
  }
  const callerConfiguration = safeOptions.configuration === undefined
    ? {} : snapshotGameAiConfiguration(safeOptions.configuration);
  if (callerConfiguration.appliedHealTargetPreference === false) {
    r391ConfigurationError('R391_POLICY_CONFIGURATION_INVALID',
      'R391 applied-heal target preference cannot be disabled');
  }
  const configuration = Object.freeze({ ...callerConfiguration, appliedHealTargetPreference: true });
  const sourceProfiles = safeOptions.profiles === undefined
    ? {} : snapshotGameAiActorProfiles(safeOptions.profiles, 'profiles');
  const profiles = {};
  for (const [actorRef, profile] of Object.entries(sourceProfiles)) {
    profiles[actorRef] = Object.freeze({ ...profile, supportTargetRule: 'highest_applied_heal' });
  }
  const sourceDefault = safeOptions.defaultProfile === undefined
    ? {} : snapshotGameAiActorProfile(safeOptions.defaultProfile, 'defaultProfile');
  const frozenOptions = Object.freeze({
    id: safeOptions.id === undefined ? 'veyra-r391-applied-heal-value-policy' : safeOptions.id,
    version: R391_APPLIED_HEAL_POLICY_VERSION,
    seed: safeOptions.seed === undefined ? 39101 : safeOptions.seed,
    profiles: Object.freeze(profiles),
    defaultProfile: Object.freeze({ ...sourceDefault, supportTargetRule: 'highest_applied_heal' }),
    configuration
  });
  const firstPolicy = createGameAiBehaviorPolicy(frozenOptions);
  return Object.freeze({
    id: firstPolicy.id, version: R391_APPLIED_HEAL_POLICY_VERSION,
    configSha256: firstPolicy.configSha256,
    createPolicy: () => createGameAiBehaviorPolicy(frozenOptions)
  });
}

function r394ConfigurationError(code, message) {
  const error = new TypeError(message);
  error.code = code;
  throw error;
}
function normalizeR394ReviveResourceProfile(profile, label) {
  const snapshot = snapshotGameAiActorProfile(profile, label);
  if (snapshot.reviveTargetRule != null
      && snapshot.reviveTargetRule !== 'highest_resource_fraction') {
    r394ConfigurationError('R394_POLICY_PROFILE_MISMATCH',
      label + '.reviveTargetRule is fixed by the R394 resource policy');
  }
  return Object.freeze({
    ...snapshot,
    reviveTargetRule: 'highest_resource_fraction'
  });
}
function createR394ReviveResourceFractionPolicyDescriptor(options = {}) {
  const safeOptions = snapshotGameAiPolicyOptions(options);
  if (safeOptions.version !== undefined
      && safeOptions.version !== R394_REVIVE_RESOURCE_FRACTION_POLICY_VERSION) {
    r394ConfigurationError('R394_POLICY_VERSION_MISMATCH',
      'R394 Revive resource policy version is pinned and cannot be overridden');
  }
  const configuration = safeOptions.configuration === undefined
    ? {} : snapshotGameAiConfiguration(safeOptions.configuration);
  const sourceProfiles = safeOptions.profiles === undefined
    ? {} : snapshotGameAiActorProfiles(safeOptions.profiles, 'profiles');
  const profiles = {};
  for (const [actorRef, profile] of Object.entries(sourceProfiles)) {
    profiles[actorRef] = normalizeR394ReviveResourceProfile(profile, 'profiles.' + actorRef);
  }
  const sourceDefault = safeOptions.defaultProfile === undefined
    ? {} : snapshotGameAiActorProfile(safeOptions.defaultProfile, 'defaultProfile');
  const frozenOptions = Object.freeze({
    id: safeOptions.id === undefined
      ? 'veyra-r394-revive-resource-fraction-policy'
      : safeOptions.id,
    version: R394_REVIVE_RESOURCE_FRACTION_POLICY_VERSION,
    seed: safeOptions.seed === undefined ? 39401 : safeOptions.seed,
    profiles: Object.freeze(profiles),
    defaultProfile: normalizeR394ReviveResourceProfile(sourceDefault, 'defaultProfile'),
    configuration
  });
  const firstPolicy = createGameAiBehaviorPolicy(frozenOptions);
  return Object.freeze({
    id: firstPolicy.id,
    version: R394_REVIVE_RESOURCE_FRACTION_POLICY_VERSION,
    configSha256: firstPolicy.configSha256,
    createPolicy: () => createGameAiBehaviorPolicy(frozenOptions)
  });
}
function createInferredActorProfile(observations, options = {}, rng = Math.random) {
  const { targetObservations = [], ...rotationOptions } = options;
  const inference = inferRotationHypotheses(observations, rotationOptions);
  const selected = sampleRotationHypothesis(inference, rng);
  if (!selected) return { inference, targetInference: null, profile: null };
  const targetInference = targetObservations.length ? inferTargetBehavior(targetObservations) : null;
  return {
    inference, targetInference,
    profile: {
      rotationSlots: selected.rotationSlots,
      skipIfEffectActive: selected.skipIfEffectActive,
      pointer: selected.pointer,
      ownActionIndex: selected.ownActionIndex,
      lastUsed: selected.lastUsed,
      ...(targetInference ? { targetPosterior: targetInference.posterior } : {}),
      rotationInference: { observationCount: inference.observationCount, hypothesisCount: inference.hypotheses.length, selectedWeight: selected.weight }
    }
  };
}

function assessRotationTraceSource(rows, { controllerMode = null } = {}) {
  if (!Array.isArray(rows)) throw new TypeError('rows must be an array');
  const autoFlagCounts = { true: 0, false: 0, missing: 0, other: 0 };
  let explicitTimeoutRows = 0;
  const evidenceFailures = [];
  for (const [index, row] of rows.entries()) {
    if (row?.actionAutoFlag === true) autoFlagCounts.true++;
    else if (row?.actionAutoFlag === false) autoFlagCounts.false++;
    else if (row?.actionAutoFlag == null) autoFlagCounts.missing++;
    else autoFlagCounts.other++;

    const timeoutId = Number(row?.timeoutLogId);
    const actionId = Number(row?.logId);
    const sameActor = typeof row?.actorId === 'string' && row.actorId.length > 0
      && row?.timeoutActorId === row.actorId;
    const sameTurn = row?.timeoutTurnNo != null && row?.turnNo != null
      && String(row.timeoutTurnNo) === String(row.turnNo);
    const priorTimeout = Number.isFinite(timeoutId) && Number.isFinite(actionId) && timeoutId < actionId;
    const explicitMessage = row?.explicitTimeoutMessage === true
      && row?.controllerEvidence === 'explicit_same_actor_same_turn_timeout_message';
    const valid = explicitMessage && sameActor && sameTurn && priorTimeout;
    if (valid) explicitTimeoutRows++;
    else evidenceFailures.push({ index,
      explicitMessage, sameActor, sameTurn, priorTimeout,
      reason: !explicitMessage ? 'explicit_timeout_message_marker_missing'
        : !sameActor ? 'timeout_actor_identity_mismatch'
        : !sameTurn ? 'timeout_turn_mismatch'
        : 'timeout_message_not_before_action' });
  }

  const distinct = field => [...new Set(rows.map(row => row?.[field]).filter(value => value != null && String(value).trim() !== '').map(String))];
  const traceIdentity = {
    matchIds: distinct('matchId'), actorIds: distinct('actorId'),
    actorClasses: distinct('actorClass'), modes: distinct('mode')
  };
  const singleActorMatchTrace = traceIdentity.matchIds.length === 1
    && traceIdentity.actorIds.length === 1
    && traceIdentity.actorClasses.length === 1
    && traceIdentity.modes.length === 1;
  const actionLogIds = rows.map(row => Number(row?.logId));
  const timeoutLogIds = rows.map(row => Number(row?.timeoutLogId));
  const timestamps = rows.map(row => Number(row?.timestamp));
  const uniqueActionLogIds = actionLogIds.every(Number.isSafeInteger)
    && new Set(actionLogIds).size === actionLogIds.length;
  const uniqueTimeoutLogIds = timeoutLogIds.every(Number.isSafeInteger)
    && new Set(timeoutLogIds).size === timeoutLogIds.length;
  const strictlyIncreasingLogIds = actionLogIds.every(Number.isSafeInteger)
    && actionLogIds.every((value, index) => index === 0 || value > actionLogIds[index - 1]);
  const nondecreasingTimestamps = timestamps.every(Number.isFinite)
    && timestamps.every((value, index) => index === 0 || value >= timestamps[index - 1]);
  const traceOrder = {
    uniqueActionLogIds, uniqueTimeoutLogIds, strictlyIncreasingLogIds, nondecreasingTimestamps,
    valid: uniqueActionLogIds && uniqueTimeoutLogIds && strictlyIncreasingLogIds && nondecreasingTimestamps
  };
  const common = {
    schema: 'veyra.game_ai_rotation_trace_admission_r378.v1',
    rows: rows.length, autoFlagCounts, explicitTimeoutRows, traceIdentity, singleActorMatchTrace, traceOrder,
    rawAutoFlagDisagreementRows: rows.filter(row => row?.actionAutoFlag === false
      && row?.explicitTimeoutMessage === true).length,
    declaredControllerMode: controllerMode,
    patternMiningEligible: rows.length > 0
  };
  if (rows.length === 0) return {
    ...common, status: 'insufficient_observations', rotationInferenceEligible: false,
    reason: 'No action rows are available.'
  };
  if (explicitTimeoutRows === rows.length && !singleActorMatchTrace) return {
    ...common,
    status: 'explicit_timeout_ai_action_inventory',
    rotationInferenceEligible: false,
    controllerEvidence: 'each_action_has_per_action_same_actor_same_turn_timeout_message',
    qualification: 'action_inventory_only_group_by_match_and_actor_before_rotation_inference',
    rawAutoFlagIsNonAuthoritative: true,
    reason: 'Every action is directly linked to a timeout-to-Battle-AI message, but this input contains multiple actor/match traces. It is an action inventory, not one rotation sequence; partition by matchId and actorId before inference.'
  };
  if (explicitTimeoutRows === rows.length && !traceOrder.valid) return {
    ...common,
    status: 'explicit_timeout_ai_action_order_invalid',
    rotationInferenceEligible: false,
    reason: 'Every action has a direct timeout-to-Battle-AI link, but the per-actor sequence contains duplicate or non-monotonic source ordering. Sort and deduplicate by source log identity before inference; do not infer a rotation from this input.'
  };
  if (explicitTimeoutRows === rows.length) return {
    ...common,
    status: 'explicit_timeout_ai_action_candidate',
    rotationInferenceEligible: true,
    controllerEvidence: 'per_action_same_actor_same_turn_timeout_message',
    qualification: 'timeout_battle_ai_action_sequence_only_not_saved_rotation_configuration',
    rawAutoFlagIsNonAuthoritative: true,
    reason: 'Every action is preceded by a roster-resolved, same-actor, same-turn timeout message identifying Battle AI control. Raw actionAutoFlag values are retained but do not override that direct event evidence.'
  };
  if (explicitTimeoutRows > 0) return {
    ...common,
    status: 'mixed_or_incomplete_controller_evidence', rotationInferenceEligible: false,
    reason: 'Only some rows have a complete same-actor, same-turn timeout-to-Battle-AI linkage. Do not infer a single continuous rotation across unsupported rows.',
    evidenceFailures
  };
  const onlyFalse = autoFlagCounts.false === rows.length;
  const onlyTrue = autoFlagCounts.true === rows.length;
  return {
    ...common,
    status: onlyFalse ? (singleActorMatchTrace ? 'controller_unverified_pattern_candidate' : 'controller_unverified_pattern_inventory')
      : onlyTrue ? (singleActorMatchTrace ? 'auto_flag_only_pattern_candidate' : 'auto_flag_only_pattern_inventory')
      : 'controller_not_established',
    rotationInferenceEligible: false,
    reason: 'No per-action controller event or saved configuration is established. Spectator actionAutoFlag and match-level auto_play fields are treated as noisy metadata: retain these rows for descriptive pattern mining, but do not label them as game-managed actions.',
    evidenceFailures
  };
}

module.exports = {
  MAX_ROTATION_SLOTS,
  SKIP_DURATION_OWN_ACTIONS,
  SKIP_FLAG_PRIOR,
  TARGET_TYPES,
  TARGET_PRIOR,
  TARGET_NOISE,
  TARGET_LEAVE_RATE,
  LEGACY_UNSEEN_ULTIMATE_PRIORS,
  inferRotationHypotheses,
  replayRotation,
  sampleRotationHypothesis,
  createInferredActorProfile,
  inferTargetBehavior,
  chooseTargetFromCandidates,
  normalizeTargetPosterior,
  createGameAiBehaviorPolicy,
  createR384PoisonSynergyPolicyDescriptor,
  R384_POISON_SYNERGY_POLICY_VERSION,
  createR386ShieldSynergyPolicyDescriptor,
  R386_SHIELD_SYNERGY_POLICY_VERSION,
  createR387FinalSentencePoisonedLifestealPolicyDescriptor,
  R387_FINAL_SENTENCE_LIFESTEAL_POLICY_VERSION,
  createR388MaxHpRiderValuePolicyDescriptor,
  R388_MAX_HP_RIDER_VALUE_POLICY_VERSION,
  createR395CompoundTargetValuePolicyDescriptor,
  R395_COMPOUND_TARGET_VALUE_POLICY_VERSION,
  createR391AppliedHealValuePolicyDescriptor,
  R391_APPLIED_HEAL_POLICY_VERSION,
  createR394ReviveResourceFractionPolicyDescriptor,
  R394_REVIVE_RESOURCE_FRACTION_POLICY_VERSION,
  assessRotationTraceSource,
  stableJson,
  hashConfig,
  getSkill,
  skillBook
};
