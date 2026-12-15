'use strict';

// Exact source-response identity shared by the R244 and R246 adapters.
// Object identity is stronger than match/turn/log watermarks: separate polls
// can keep those values unchanged while me.skills changes.
const responseIdentities = new WeakMap();
const normalizedStates = new WeakMap();
const issuedSkillInventories = new WeakMap();

function fail(code, message) {
  const error = new TypeError(message);
  error.code = code;
  throw error;
}

function requireObject(value, label) {
  if (value === null || typeof value !== 'object') {
    throw new TypeError(label + ' must be an object');
  }
  return value;
}

function identityFor(payload) {
  requireObject(payload, 'source response');
  let identity = responseIdentities.get(payload);
  if (!identity) {
    identity = Object.freeze({});
    responseIdentities.set(payload, identity);
  }
  return identity;
}

function bindNormalizedR244State(normalizedState, payload) {
  requireObject(normalizedState, 'R244 normalized state');
  normalizedStates.set(normalizedState, identityFor(payload));
}

function readNormalizedR244SourceResponseIdentity(normalizedState) {
  if (normalizedState === null || typeof normalizedState !== 'object') return null;
  return normalizedStates.get(normalizedState) || null;
}

function isSameSourceResponseIdentity(payload, identity) {
  if (payload === null || typeof payload !== 'object'
      || identity === null || typeof identity !== 'object') return false;
  return responseIdentities.get(payload) === identity;
}

function ownDataDescriptor(value, key, path) {
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(value, key);
  } catch (_) {
    fail('R244_SKILL_INVENTORY_SOURCE_REFLECTION_INVALID',
      path + ' could not be inspected through an own property descriptor');
  }
  if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    fail('R244_SKILL_INVENTORY_SOURCE_DESCRIPTOR_INVALID',
      path + ' must be an own data property');
  }
  return descriptor;
}

function captureSkillInventoryGraph(skills) {
  const snapshots = [];
  const seen = new WeakSet();
  const active = new WeakSet();

  function capture(node, path, depth) {
    if (node === null || typeof node !== 'object') {
      if (typeof node === 'function' || typeof node === 'symbol' || typeof node === 'bigint') {
        fail('R244_SKILL_INVENTORY_SOURCE_VALUE_INVALID',
          path + ' contains a non-JSON source value');
      }
      return;
    }
    if (active.has(node)) {
      fail('R244_SKILL_INVENTORY_SOURCE_CYCLE_INVALID',
        path + ' contains a cyclic source reference');
    }
    if (seen.has(node)) return;
    if (depth >= 128) {
      fail('R244_SKILL_INVENTORY_SOURCE_DEPTH_LIMIT',
        path + ' exceeds the bounded source graph depth');
    }

    let isArray;
    let prototype;
    let descriptors;
    try {
      isArray = Array.isArray(node);
      prototype = Object.getPrototypeOf(node);
      descriptors = Object.getOwnPropertyDescriptors(node);
    } catch (_) {
      fail('R244_SKILL_INVENTORY_SOURCE_REFLECTION_INVALID',
        path + ' could not be captured through own data descriptors');
    }
    const expectedPrototype = isArray ? Array.prototype : Object.prototype;
    if (prototype !== expectedPrototype && prototype !== null) {
      fail('R244_SKILL_INVENTORY_SOURCE_PROTOTYPE_INVALID',
        path + ' must be a plain JSON object or array');
    }

    const keys = Reflect.ownKeys(descriptors);
    if (keys.some(key => typeof key === 'symbol')) {
      fail('R244_SKILL_INVENTORY_SOURCE_SYMBOL_KEY_INVALID',
        path + ' contains a symbol-keyed source property');
    }
    let arrayLength = null;
    if (isArray) {
      const length = descriptors.length;
      if (!length || !Object.prototype.hasOwnProperty.call(length, 'value')
          || !Number.isSafeInteger(length.value) || length.value < 0) {
        fail('R244_SKILL_INVENTORY_SOURCE_ARRAY_INVALID',
          path + ' must have an own safe-integer array length');
      }
      arrayLength = length.value;
      for (let index = 0; index < arrayLength; index += 1) {
        if (!Object.prototype.hasOwnProperty.call(descriptors, String(index))) {
          fail('R244_SKILL_INVENTORY_SOURCE_ARRAY_SLOT_INVALID',
            path + '[' + index + '] is a missing array slot');
        }
      }
    }

    seen.add(node);
    active.add(node);
    const properties = [];
    for (const key of keys) {
      if (isArray && key === 'length') continue;
      const descriptor = descriptors[key];
      if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
        fail('R244_SKILL_INVENTORY_SOURCE_ACCESSOR_INVALID',
          path + '.' + key + ' must be an own data property; getters are not invoked');
      }
      if (descriptor.enumerable !== true) {
        fail('R244_SKILL_INVENTORY_SOURCE_PROPERTY_INVALID',
          path + '.' + key + ' must be enumerable JSON data');
      }
      if (isArray && (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= arrayLength)) {
        fail('R244_SKILL_INVENTORY_SOURCE_ARRAY_PROPERTY_INVALID',
          path + '.' + key + ' is not a dense array element');
      }
      properties.push(Object.freeze({
        key,
        value: descriptor.value,
        enumerable: descriptor.enumerable,
        configurable: descriptor.configurable,
        writable: descriptor.writable
      }));
      capture(descriptor.value, path + (isArray ? '[' + key + ']' : '.' + key), depth + 1);
    }
    snapshots.push(Object.freeze({
      node,
      prototype,
      isArray,
      arrayLength,
      properties: Object.freeze(properties)
    }));
    active.delete(node);
  }

  if (!Array.isArray(skills)) {
    fail('R244_SKILL_INVENTORY_SOURCE_ARRAY_INVALID',
      'me.skills must be an array before the inventory capability is issued');
  }
  capture(skills, 'me.skills', 0);
  if (typeof structuredClone !== 'function') {
    fail('R244_SKILL_INVENTORY_SOURCE_SNAPSHOT_UNSUPPORTED',
      'the runtime cannot verify a detached current-viewer skill source graph');
  }
  try {
    structuredClone(skills);
  } catch (_) {
    fail('R244_SKILL_INVENTORY_SOURCE_PROXY_UNSUPPORTED',
      'me.skills contains a Proxy-backed or uncloneable source value');
  }
  return Object.freeze(snapshots);
}

function descriptorMatches(actual, expected) {
  return Boolean(actual)
    && Object.prototype.hasOwnProperty.call(actual, 'value')
    && Object.is(actual.value, expected.value)
    && actual.enumerable === expected.enumerable
    && actual.configurable === expected.configurable
    && actual.writable === expected.writable;
}

function isSkillInventoryGraphUnchanged(entry) {
  try {
    if (Object.getPrototypeOf(entry.sourcePayload) !== entry.payloadPrototype
        || Object.getPrototypeOf(entry.sourceMe) !== entry.mePrototype) return false;
    const payloadMe = Object.getOwnPropertyDescriptor(entry.sourcePayload, 'me');
    if (!descriptorMatches(payloadMe, entry.payloadMeDescriptor)) return false;
    const meSkills = Object.getOwnPropertyDescriptor(entry.sourceMe, 'skills');
    if (!descriptorMatches(meSkills, entry.meSkillsDescriptor)) return false;

    for (const snapshot of entry.graph) {
      if (Object.getPrototypeOf(snapshot.node) !== snapshot.prototype) return false;
      const descriptors = Object.getOwnPropertyDescriptors(snapshot.node);
      const keys = Reflect.ownKeys(descriptors);
      const expectedKeys = snapshot.isArray
        ? [...snapshot.properties.map(property => property.key), 'length']
        : snapshot.properties.map(property => property.key);
      if (keys.length !== expectedKeys.length
          || keys.some((key, index) => key !== expectedKeys[index])) return false;
      if (snapshot.isArray) {
        const length = descriptors.length;
        if (!length || !Object.prototype.hasOwnProperty.call(length, 'value')
            || length.value !== snapshot.arrayLength) return false;
      }
      for (const property of snapshot.properties) {
        if (!descriptorMatches(descriptors[property.key], property)) return false;
      }
    }
    return true;
  } catch (_) {
    return false;
  }
}

function bindNormalizedR244SkillInventoryObservation(
  observation, sourcePayload, sourceMe, sourceSkills, currentViewerBinding
) {
  requireObject(observation, 'R244 skill inventory observation');
  requireObject(sourcePayload, 'R244 source response');
  requireObject(sourceMe, 'R244 source me record');
  requireObject(currentViewerBinding, 'R244 current-viewer binding');
  const sourceResponseIdentity = responseIdentities.get(sourcePayload);
  if (!sourceResponseIdentity) {
    fail('R244_SKILL_INVENTORY_SOURCE_IDENTITY_MISSING',
      'R244 skill inventory must be bound after the source response identity is issued');
  }
  const payloadMeDescriptor = ownDataDescriptor(sourcePayload, 'me', 'battleState.me');
  const meSkillsDescriptor = ownDataDescriptor(sourceMe, 'skills', 'me.skills');
  if (payloadMeDescriptor.value !== sourceMe || meSkillsDescriptor.value !== sourceSkills) {
    fail('R244_SKILL_INVENTORY_SOURCE_IDENTITY_MISMATCH',
      'R244 skill inventory references must match the exact raw response graph');
  }
  const graph = captureSkillInventoryGraph(sourceSkills);
  issuedSkillInventories.set(observation, Object.freeze({
    sourceResponseIdentity,
    currentViewerBinding,
    sourcePayload,
    sourceMe,
    payloadPrototype: Object.getPrototypeOf(sourcePayload),
    mePrototype: Object.getPrototypeOf(sourceMe),
    payloadMeDescriptor: Object.freeze({
      value: payloadMeDescriptor.value,
      enumerable: payloadMeDescriptor.enumerable,
      configurable: payloadMeDescriptor.configurable,
      writable: payloadMeDescriptor.writable
    }),
    meSkillsDescriptor: Object.freeze({
      value: meSkillsDescriptor.value,
      enumerable: meSkillsDescriptor.enumerable,
      configurable: meSkillsDescriptor.configurable,
      writable: meSkillsDescriptor.writable
    }),
    graph
  }));
}

function readNormalizedR244SkillInventoryCapability(observation) {
  if (observation === null || typeof observation !== 'object') return null;
  const entry = issuedSkillInventories.get(observation);
  if (!entry) return null;
  return Object.freeze({
    sourceResponseIdentity: entry.sourceResponseIdentity,
    currentViewerBinding: entry.currentViewerBinding
  });
}

function isNormalizedR244SkillInventoryObservationUnchanged(observation) {
  if (observation === null || typeof observation !== 'object') return false;
  const entry = issuedSkillInventories.get(observation);
  return entry ? isSkillInventoryGraphUnchanged(entry) : false;
}

function areSameSourceResponse(normalizedState, sourcePayload) {
  if (normalizedState === null || typeof normalizedState !== 'object'
      || sourcePayload === null || typeof sourcePayload !== 'object') return false;
  const normalizedIdentity = normalizedStates.get(normalizedState);
  const payloadIdentity = responseIdentities.get(sourcePayload);
  return normalizedIdentity !== undefined
    && payloadIdentity !== undefined
    && normalizedIdentity === payloadIdentity;
}

module.exports = Object.freeze({
  bindNormalizedR244State,
  readNormalizedR244SourceResponseIdentity,
  isSameSourceResponseIdentity,
  bindNormalizedR244SkillInventoryObservation,
  readNormalizedR244SkillInventoryCapability,
  isNormalizedR244SkillInventoryObservationUnchanged,
  areSameSourceResponse
});
