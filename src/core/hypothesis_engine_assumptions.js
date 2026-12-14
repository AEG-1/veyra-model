'use strict';

// Private, process-local capability registry for typed simulator-only Engine
// assumptions. The module is shared by the core effects layer and the
// maintained hypothesis scorer; it is not re-exported by any product entry.
// Possessing a copied scenario or a policy string never creates a capability.
const issuedScenarioAssumptions = new WeakMap();

const ALLOWED_POLICIES = Object.freeze({
  aegisOverkillPolicy: Object.freeze([
    'cap_at_each_participant_hp',
    'redistribute_overflow_to_other_participant'
  ]),
  partyApReapplicationPolicy: Object.freeze([
    'reject_reapplication',
    'refresh_preserve_source',
    'replace_latest',
    'additive_refresh_latest'
  ])
});

function snapshotEngineAssumptions(value) {
  const snapshot = Object.create(null);
  if (value == null) return Object.freeze(snapshot);
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('trusted Engine assumptions must be a plain own-data record');
  }
  let prototype;
  let keys;
  try {
    prototype = Object.getPrototypeOf(value);
    keys = Reflect.ownKeys(value);
  } catch (_reflectionError) {
    throw new TypeError('trusted Engine assumptions descriptor inspection failed');
  }
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError('trusted Engine assumptions must not inherit from a custom prototype');
  }
  for (const key of keys) {
    if (typeof key !== 'string') {
      throw new TypeError('trusted Engine assumptions must not contain symbol keys');
    }
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(value, key);
    } catch (_reflectionError) {
      throw new TypeError('trusted Engine assumptions descriptor inspection failed');
    }
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      throw new TypeError('trusted Engine assumptions must contain own data properties only');
    }
    const allowed = ALLOWED_POLICIES[key];
    if (!allowed || !allowed.includes(descriptor.value)) {
      throw new TypeError('trusted Engine assumption key or policy is unsupported');
    }
    snapshot[key] = descriptor.value;
  }
  return Object.freeze(snapshot);
}

function issueTrustedHypothesisScenarioEngineAssumptions(scenario, assumptions) {
  if (scenario === null || typeof scenario !== 'object' || Array.isArray(scenario)
      || !Object.isFrozen(scenario) || issuedScenarioAssumptions.has(scenario)) {
    throw new TypeError('Engine assumptions require a new frozen scorer-issued scenario identity');
  }
  const snapshot = snapshotEngineAssumptions(assumptions);
  issuedScenarioAssumptions.set(scenario, snapshot);
  return scenario;
}

function readTrustedHypothesisScenarioEngineAssumptions(scenario) {
  if (scenario === null || typeof scenario !== 'object') return null;
  return issuedScenarioAssumptions.get(scenario) || null;
}

module.exports = Object.freeze({
  issueTrustedHypothesisScenarioEngineAssumptions,
  readTrustedHypothesisScenarioEngineAssumptions
});
