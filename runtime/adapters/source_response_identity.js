'use strict';

// Exact source-response identity shared by the R244 and R246 adapters.
// Object identity is deliberately stronger than match/turn/log watermarks:
// two separate polls may keep those values unchanged while me.skills changes.
const responseIdentities = new WeakMap();
const normalizedStates = new WeakMap();
const observationBatches = new WeakMap();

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

function bindObservationR246Batch(observationBatch, payload) {
  requireObject(observationBatch, 'R246 observation batch');
  observationBatches.set(observationBatch, identityFor(payload));
}

function readNormalizedR244SourceResponseIdentity(normalizedState) {
  if (normalizedState === null || typeof normalizedState !== 'object') return null;
  return normalizedStates.get(normalizedState) || null;
}

function areSameSourceResponse(normalizedState, observationBatch) {
  if (normalizedState === null || typeof normalizedState !== 'object'
      || observationBatch === null || typeof observationBatch !== 'object') return false;
  const normalizedIdentity = normalizedStates.get(normalizedState);
  const observationIdentity = observationBatches.get(observationBatch);
  return normalizedIdentity !== undefined
    && observationIdentity !== undefined
    && normalizedIdentity === observationIdentity;
}

module.exports = Object.freeze({
  bindNormalizedR244State,
  bindObservationR246Batch,
  readNormalizedR244SourceResponseIdentity,
  areSameSourceResponse
});
