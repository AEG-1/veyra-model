'use strict';

// Exact source-response identity shared by the R244 and R246 adapters.
// Object identity is deliberately stronger than match/turn/log watermarks:
// two separate polls may keep those values unchanged while me.skills changes.
const responseIdentities = new WeakMap();
const normalizedStates = new WeakMap();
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
  areSameSourceResponse
});
