'use strict';

const Counterfactual = __require('src/strategy/strategic_counterfactual_runner.js');
const Registry = __require('build/module-registry.json');

const SIMULATOR_MODULE_ID = 'src/strategy/strategic_counterfactual_runner.js';
const SIMULATOR_ID = 'veyra-strategic-counterfactual-runner';
const SIMULATOR_CONFIGURATION_SCHEMA = 'veyra.r173_simulator_engine_configuration.v1';

function fail(message) {
  const error = new TypeError(message);
  error.code = 'ENGINE_SIMULATOR_IDENTITY_INVALID';
  throw error;
}

function validateSimulatorIdentity(value, label = 'simulatorIdentity') {
  const keys = ['configSha256', 'id', 'sourceSha256', 'version'];
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).sort().join('|') !== keys.join('|')) {
    fail(label + ' must contain exactly id, version, configSha256 and sourceSha256');
  }
  if (typeof value.id !== 'string' || !value.id.trim()
      || typeof value.version !== 'string' || !value.version.trim()
      || !/^[a-f0-9]{64}$/i.test(value.configSha256 || '')
      || !/^[a-f0-9]{64}$/i.test(value.sourceSha256 || '')) {
    fail(label + ' fields are invalid');
  }
  return Object.freeze({
    id: value.id.trim(),
    version: value.version.trim(),
    configSha256: value.configSha256.toLowerCase(),
    sourceSha256: value.sourceSha256.toLowerCase()
  });
}

function getSimulatorIdentity() {
  if (typeof Counterfactual.SIMULATION_VERSION !== 'string'
      || !Counterfactual.SIMULATION_VERSION.trim()
      || typeof Counterfactual.hashJson !== 'function'
      || !Array.isArray(Registry.modules)) {
    fail('maintained R173 simulator or source registry is unavailable');
  }
  const matches = Registry.modules.filter(row => row && row.id === SIMULATOR_MODULE_ID);
  if (matches.length !== 1 || !Number.isSafeInteger(matches[0].bytes) || matches[0].bytes < 1
      || !/^[a-f0-9]{64}$/i.test(matches[0].sha256 || '')) {
    fail('maintained R173 simulator must have exactly one registered source identity');
  }
  const configuration = {
    schema: SIMULATOR_CONFIGURATION_SCHEMA,
    simulationVersion: Counterfactual.SIMULATION_VERSION,
    scope: 'implementation_semantics_only'
  };
  return validateSimulatorIdentity({
    id: SIMULATOR_ID,
    version: Counterfactual.SIMULATION_VERSION,
    configSha256: Counterfactual.hashJson(configuration),
    sourceSha256: matches[0].sha256
  });
}

function sameSimulatorIdentity(left, right) {
  try {
    return JSON.stringify(validateSimulatorIdentity(left))
      === JSON.stringify(validateSimulatorIdentity(right));
  } catch {
    return false;
  }
}

module.exports = Object.freeze({
  SIMULATOR_MODULE_ID,
  SIMULATOR_ID,
  SIMULATOR_CONFIGURATION_SCHEMA,
  validateSimulatorIdentity,
  getSimulatorIdentity,
  sameSimulatorIdentity
});
