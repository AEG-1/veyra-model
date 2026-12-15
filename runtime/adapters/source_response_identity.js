'use strict';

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
  if (payloadMeDescriptor.value !== sourceMe || meSkillsDescriptor.value !== sourceSkills
      || !Object.isFrozen(observation) || !Array.isArray(observation.skills)
      || !Object.isFrozen(observation.skills)) {
    fail('R244_SKILL_INVENTORY_SOURCE_IDENTITY_MISMATCH',
      'R244 inventory observation must be the frozen sidecar for the exact raw response graph');
  }
  // Do not retain sourceSkills or traverse source-owned children after issue.
  // The immutable normalized observation is the evidence consumed downstream.
  issuedSkillInventories.set(observation, Object.freeze({
    sourceResponseIdentity,
    currentViewerBinding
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
  areSameSourceResponse
});
