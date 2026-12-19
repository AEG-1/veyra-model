'use strict';

// Exact source-response identity shared by the R244 and R246 adapters.
// Object identity is deliberately stronger than match/turn/log watermarks:
// two separate polls may keep those values unchanged while me.skills changes.
const responseIdentities = new WeakMap();
const normalizedStates = new WeakMap();
// A response can be normalized more than once by public/offline helpers. Only
// the exact snapshot registered by the trusted transport before invoking a
// page callback is authoritative for the Native Engine roster.
const preCallbackNormalizedStates = new WeakMap();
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

function getNormalizedR244SourceResponseIdentity(normalizedState) {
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

// First registration wins for the lifetime of this response object. A
// callback may re-normalize a mutated payload, but that later state cannot
// replace the transport's already-captured pre-callback snapshot.
function registerPreCallbackNormalizedR244State(normalizedState, sourcePayload) {
  requireObject(normalizedState, 'pre-callback R244 normalized state');
  requireObject(sourcePayload, 'source response');
  if (!areSameSourceResponse(normalizedState, sourcePayload)) return false;
  const registered = preCallbackNormalizedStates.get(sourcePayload);
  if (registered !== undefined) return registered === normalizedState;
  preCallbackNormalizedStates.set(sourcePayload, normalizedState);
  return true;
}

function isRegisteredPreCallbackNormalizedR244State(normalizedState, sourcePayload) {
  if (normalizedState === null || typeof normalizedState !== 'object'
      || sourcePayload === null || typeof sourcePayload !== 'object') return false;
  return preCallbackNormalizedStates.get(sourcePayload) === normalizedState;
}

module.exports = Object.freeze({
  bindNormalizedR244State,
  getNormalizedR244SourceResponseIdentity,
  areSameSourceResponse,
  registerPreCallbackNormalizedR244State,
  isRegisteredPreCallbackNormalizedR244State
});
