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
// Reverse membership lets Native consumers verify the exact registered
// snapshot after cloneDecisionContext removes the mutable raw payload from
// later provider callbacks.
const preCallbackNormalizedStateSet = new WeakSet();
const SOURCE_RESPONSE_OBJECT = Object;
const SOURCE_RESPONSE_OBJECT_FREEZE = SOURCE_RESPONSE_OBJECT.freeze;
const SOURCE_RESPONSE_REFLECT_APPLY = Reflect.apply;
const SOURCE_RESPONSE_WEAK_SET_ADD = WeakSet.prototype.add;
function sourceResponseFreeze(value) {
  return SOURCE_RESPONSE_REFLECT_APPLY(
    SOURCE_RESPONSE_OBJECT_FREEZE, SOURCE_RESPONSE_OBJECT, [value]
  );
}
const SOURCE_RESPONSE_WEAK_SET_HAS = WeakSet.prototype.has;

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
    identity = sourceResponseFreeze({});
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
  if (registered !== undefined) {
    if (registered !== normalizedState) return false;
  } else {
    preCallbackNormalizedStates.set(sourcePayload, normalizedState);
  }
  SOURCE_RESPONSE_REFLECT_APPLY(
    SOURCE_RESPONSE_WEAK_SET_ADD, preCallbackNormalizedStateSet, [normalizedState]
  );
  return true;
}

function isRegisteredPreCallbackNormalizedR244Snapshot(normalizedState) {
  if (normalizedState === null || typeof normalizedState !== 'object') return false;
  return SOURCE_RESPONSE_REFLECT_APPLY(
    SOURCE_RESPONSE_WEAK_SET_HAS, preCallbackNormalizedStateSet, [normalizedState]
  );
}

function isRegisteredPreCallbackNormalizedR244State(normalizedState, sourcePayload) {
  if (normalizedState === null || typeof normalizedState !== 'object'
      || sourcePayload === null || typeof sourcePayload !== 'object') return false;
  return preCallbackNormalizedStates.get(sourcePayload) === normalizedState;
}

module.exports = sourceResponseFreeze({
  bindNormalizedR244State,
  getNormalizedR244SourceResponseIdentity,
  areSameSourceResponse,
  registerPreCallbackNormalizedR244State,
  isRegisteredPreCallbackNormalizedR244State,
  isRegisteredPreCallbackNormalizedR244Snapshot
});
