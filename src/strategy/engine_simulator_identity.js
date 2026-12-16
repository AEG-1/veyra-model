'use strict';

const Counterfactual = __require('src/strategy/strategic_counterfactual_runner.js');
const Manifest = __require('data/r173_simulator_identity.json');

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
      || typeof Counterfactual.hashJson !== 'function') {
    fail('maintained R173 simulator exports are unavailable');
  }
  const manifestKeys = [
    'configurationSchema', 'id', 'schema', 'scope', 'sourceModuleId', 'sourceSha256', 'version'
  ];
  if (!Manifest || typeof Manifest !== 'object' || Array.isArray(Manifest)
      || Object.keys(Manifest).sort().join('|') !== manifestKeys.slice().sort().join('|')
      || Manifest.schema !== 'veyra.r173_simulator_identity_manifest.v1'
      || Manifest.id !== SIMULATOR_ID
      || Manifest.sourceModuleId !== SIMULATOR_MODULE_ID
      || Manifest.configurationSchema !== SIMULATOR_CONFIGURATION_SCHEMA
      || Manifest.scope !== 'implementation_semantics_only'
      || Manifest.version !== Counterfactual.SIMULATION_VERSION
      || !/^[a-f0-9]{64}$/i.test(Manifest.sourceSha256 || '')) {
    fail('R173 simulator identity manifest is invalid or does not match the maintained runner');
  }
  const configuration = {
    schema: Manifest.configurationSchema,
    simulationVersion: Manifest.version,
    scope: Manifest.scope
  };
  return validateSimulatorIdentity({
    id: Manifest.id,
    version: Manifest.version,
    configSha256: Counterfactual.hashJson(configuration),
    sourceSha256: Manifest.sourceSha256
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
