'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
global.__nativeRequire = require;
global.nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
const runner = require('../src/strategy/strategic_counterfactual_runner.js');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const EngineSimulatorIdentity = global.__require('src/strategy/engine_simulator_identity.js');
const StrategicPolicy = global.__require('src/strategy/strategic_policy.js');
const StrategicSha256 = global.__require('src/core/sha256.js');
const realValidateScenario = runner.validateScenario;
const realRunComparison = runner.runCounterfactualActionComparison;
runner.validateScenario = scenario => scenario;
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const MultiWorldQuality = require('../training/evaluation/strategic_multiworld_quality.js');
const GameAI = global.__require('training/opponents/game_ai_behavior_policy_r376.js');

// Preserve strict R376 posterior input validation and restore semantics while
// the R380-R383 policy families build on the same maintained selector.
const R376_TARGET_TYPES = [
  'dyn_low', 'st_low', 'st_rand', 'st_front', 'st_mage', 'st_cleric', 'st_high'
];
function makeR376TargetPosteriorPolicy(targetPosterior) {
  return GameAI.createGameAiBehaviorPolicy({
    id: 'r824-r376-target-posterior-validation',
    version: 'r376-target-posterior-validation-v1',
    seed: 82401,
    profiles: {
      'self:1': {
        rotationSlots: ['Slash'],
        targetPosterior
      }
    }
  });
}
function makeR376TargetPosteriorDescriptor(targetPosterior) {
  return Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-r376-target-posterior-descriptor-validation',
    version: 'r376-target-posterior-descriptor-validation-v1',
    seed: 82402,
    profiles: {
      'self:1': {
        rotationSlots: ['Slash'],
        targetPosterior
      }
    }
  });
}
assert.doesNotThrow(() => makeR376TargetPosteriorPolicy({ st_low: 0.7, st_high: 0.3 }),
  'a finite sparse weight override remains supported and unspecified target types retain the documented legacy prior');
const inferredR376Posterior = GameAI.inferTargetBehavior([{
  candidates: [
    { key: 'r376-target-front', hp: 750, slot: 1, role: 'Warrior' },
    { key: 'r376-target-back', hp: 1000, slot: 5, role: 'Mage' }
  ],
  targetKey: 'r376-target-front'
}]).posterior;
assert.deepEqual(Object.keys(inferredR376Posterior).sort(), R376_TARGET_TYPES.slice().sort());
assert.ok(Object.values(inferredR376Posterior).every(weight => Number.isFinite(weight) && weight > 0));
assert.doesNotThrow(() => makeR376TargetPosteriorPolicy(inferredR376Posterior),
  'the maintained R376 inference producer must continue to feed a valid plain targetPosterior into policy creation');
for (const [label, invalidPosterior] of [
  ['NaN', { st_low: Number.NaN }],
  ['positive infinity', { st_low: Number.POSITIVE_INFINITY }],
  ['negative weight', { st_low: -0.1 }],
  ['non-numeric weight', { st_low: '0.5' }],
  ['null weight', { st_low: null }],
  ['unknown target key', { st_typo: 1 }],
  ['array input', [0.5]],
  ['Date input', new Date(0)],
  ['Map input', new Map([['st_low', 1]])],
  ['zero effective mass', Object.fromEntries(R376_TARGET_TYPES.map(type => [type, 0]))],
  ['overflow effective mass', { st_low: Number.MAX_VALUE, st_high: Number.MAX_VALUE }],
  ['symbol key', Object.defineProperty({ st_low: 1 }, Symbol('unsupported'), { value: 1, enumerable: true })]
]) {
  assert.throws(
    () => makeR376TargetPosteriorPolicy(invalidPosterior),
    error => error?.code === 'R376_TARGET_POSTERIOR_INVALID',
    'R376 must reject invalid targetPosterior configuration: ' + label
  );
  assert.throws(
    () => makeR376TargetPosteriorDescriptor(invalidPosterior),
    error => error?.code === 'R376_TARGET_POSTERIOR_INVALID',
    'the maintained R376 descriptor wrapper must reject invalid targetPosterior configuration before cloning: ' + label
  );
}

function makeR376RestoreSnapshot(policy, targetPosterior) {
  const snapshot = policy.snapshotState();
  return {
    ...snapshot,
    actors: {
      'self:1': {
        rotationSlots: ['Slash'],
        targetPosterior
      }
    }
  };
}
// A revoked Proxy throws from Array.isArray() itself. The record/array
// classification is part of the typed boundary and must normalize this before
// policy creation, rather than leaking the host's raw TypeError.
{
  const revoked = Proxy.revocable({ st_low: 1 }, {});
  revoked.revoke();
  assert.throws(
    () => makeR376TargetPosteriorPolicy(revoked.proxy),
    error => error?.code === 'R376_TARGET_POSTERIOR_INVALID',
    'a revoked Proxy must fail through the typed target-posterior configuration contract'
  );
  const revokedDescriptor = Proxy.revocable({ st_low: 1 }, {});
  revokedDescriptor.revoke();
  assert.throws(
    () => makeR376TargetPosteriorDescriptor(revokedDescriptor.proxy),
    error => error?.code === 'R376_TARGET_POSTERIOR_INVALID',
    'the R376 descriptor wrapper must normalize a revoked targetPosterior Proxy before any structured clone'
  );
}

// A revoked Proxy fails even before getPrototypeOf/ownKeys: Array.isArray()
// itself throws. Normalize this entry classification error with the same
// typed contract before policy construction or target sampling.
{
  const restorePolicy = makeR376TargetPosteriorPolicy({ st_low: 1 });
  const revokedPosterior = Proxy.revocable({ st_low: 1 }, {});
  revokedPosterior.revoke();
  assert.throws(
    () => restorePolicy.restoreState(makeR376RestoreSnapshot(restorePolicy, revokedPosterior.proxy)),
    error => error?.code === 'R376_TARGET_POSTERIOR_INVALID',
    'revoked targetPosterior proxies must be normalized before restored actor state is committed'
  );
}

const descriptorTrapPolicy = makeR376TargetPosteriorPolicy({ st_low: 1 });
let descriptorTrapValueReads = 0;
const descriptorTrapPosterior = new Proxy({ st_low: 1 }, {
  get(target, key) {
    descriptorTrapValueReads += 1;
    return Reflect.get(target, key);
  },
  getPrototypeOf(target) { return Reflect.getPrototypeOf(target); },
  ownKeys(target) { return Reflect.ownKeys(target); },
  getOwnPropertyDescriptor(target, key) {
    if (key === 'st_low') throw new Error('synthetic descriptor trap');
    return Reflect.getOwnPropertyDescriptor(target, key);
  }
});
assert.throws(
  () => descriptorTrapPolicy.restoreState(makeR376RestoreSnapshot(descriptorTrapPolicy, descriptorTrapPosterior)),
  error => error?.code === 'R376_TARGET_POSTERIOR_INVALID',
  'R376 must translate a throwing per-key descriptor Proxy trap into its typed fail-closed configuration error'
);
assert.equal(descriptorTrapValueReads, 0,
  'R376 must inspect property descriptors without reading values through Proxy get traps');
const accessorTrapPolicy = makeR376TargetPosteriorPolicy({ st_low: 1 });
const accessorPosterior = {};
let accessorGetterCalls = 0;
Object.defineProperty(accessorPosterior, 'st_low', {
  enumerable: true,
  configurable: true,
  get() {
    accessorGetterCalls += 1;
    throw new Error('synthetic targetPosterior getter must not execute');
  }
});
assert.throws(
  () => accessorTrapPolicy.restoreState(makeR376RestoreSnapshot(accessorTrapPolicy, accessorPosterior)),
  error => error?.code === 'R376_TARGET_POSTERIOR_INVALID',
  'R376 must reject accessor-backed target weights without invoking the getter'
);
assert.equal(accessorGetterCalls, 0,
  'R376 policy restore must not execute an accessor-backed targetPosterior getter');

const descriptorAccessorPosterior = {};
let descriptorAccessorGetterCalls = 0;
Object.defineProperty(descriptorAccessorPosterior, 'st_low', {
  enumerable: true,
  configurable: true,
  get() {
    descriptorAccessorGetterCalls += 1;
    return 1;
  }
});
assert.throws(
  () => makeR376TargetPosteriorDescriptor(descriptorAccessorPosterior),
  error => error?.code === 'R376_TARGET_POSTERIOR_INVALID',
  'the R376 descriptor wrapper must reject accessor-backed target weights before cloning'
);
assert.equal(descriptorAccessorGetterCalls, 0,
  'the R376 descriptor wrapper must never invoke targetPosterior accessors');

const accessorProfile = { rotationSlots: ['Slash'] };
let accessorProfileGetterCalls = 0;
Object.defineProperty(accessorProfile, 'targetPosterior', {
  enumerable: true,
  configurable: true,
  get() {
    accessorProfileGetterCalls += 1;
    return { st_low: 1 };
  }
});
assert.throws(
  () => GameAI.createGameAiBehaviorPolicy({
    id: 'r824-r376-accessor-profile-validation',
    profiles: { 'self:1': accessorProfile }
  }),
  error => error?.code === 'R376_TARGET_POSTERIOR_INVALID',
  'R376 must reject an accessor-backed profile.targetPosterior without reading it'
);
assert.equal(accessorProfileGetterCalls, 0,
  'R376 must not execute a profile.targetPosterior accessor');

// Every maintained R380/R382/R383 descriptor also snapshots R376 profiles.
// The wrapper layer must not execute or untype targetPosterior accessors before
// the shared R376 normalizer receives them.
for (const [label, createDescriptor] of [
  ['R380', () => Ensemble.createR380SupportTriagePolicyDescriptor({
    id: 'r824-r380-target-posterior-boundary',
    defaultProfile: { rotationSlots: ['Heal'], targetPosterior: descriptorAccessorPosterior }
  })],
  ['R382', () => Ensemble.createR382StunFocusPolicyDescriptor({
    id: 'r824-r382-target-posterior-boundary',
    defaultProfile: { rotationSlots: ['Slash'], targetPosterior: descriptorAccessorPosterior }
  })],
  ['R383', () => Ensemble.createR383StunAvoidancePolicyDescriptor({
    id: 'r824-r383-target-posterior-boundary',
    defaultProfile: { rotationSlots: ['Slash'], targetPosterior: descriptorAccessorPosterior }
  })]
]) {
  const beforeCalls = descriptorAccessorGetterCalls;
  assert.throws(
    createDescriptor,
    error => error?.code === 'R376_TARGET_POSTERIOR_INVALID',
    label + ' must route targetPosterior validation through the strict R376 descriptor boundary'
  );
  assert.equal(descriptorAccessorGetterCalls, beforeCalls,
    label + ' descriptor creation must not execute targetPosterior accessors');
}

// R380-R383 public descriptor factories must snapshot the outer options
// object and nested configuration before reading any caller-controlled field.
// This mirrors the strict R376 own-data boundary above.
let responsePolicyOptionGetterCalls = 0;
function responsePolicyAccessorOption(key, value) {
  const options = {};
  Object.defineProperty(options, key, {
    enumerable: true,
    configurable: true,
    get() {
      responsePolicyOptionGetterCalls += 1;
      return value;
    }
  });
  return options;
}
for (const [label, createDescriptor] of [
  ['R380', options => Ensemble.createR380SupportTriagePolicyDescriptor(options)],
  ['R381', options => Ensemble.createR381TokenConservationPolicyDescriptor(options)],
  ['R382', options => Ensemble.createR382StunFocusPolicyDescriptor(options)],
  ['R383', options => Ensemble.createR383StunAvoidancePolicyDescriptor(options)]
]) {
  const beforeCalls = responsePolicyOptionGetterCalls;
  assert.throws(
    () => createDescriptor(responsePolicyAccessorOption('id', 'r824-' + label.toLowerCase() + '-accessor-options')),
    error => error?.code === 'R824_POLICY_DESCRIPTOR_OPTIONS_INVALID',
    label + ' must reject an accessor-backed outer descriptor option'
  );
  assert.equal(responsePolicyOptionGetterCalls, beforeCalls,
    label + ' must not execute an outer descriptor-option getter');
}

// R376 wrappers must recursively snapshot every nested profile value before
// structured cloning or downstream policy construction. A getter inside a
// rotation array is not safe merely because the outer profile field is data.
for (const [label, createDescriptor] of [
  ['R376', options => Ensemble.createR376OpponentPolicyDescriptor(options)],
  ['R380', options => Ensemble.createR380SupportTriagePolicyDescriptor(options)],
  ['R382', options => Ensemble.createR382StunFocusPolicyDescriptor(options)],
  ['R383', options => Ensemble.createR383StunAvoidancePolicyDescriptor(options)]
]) {
  let nestedRotationGetterCalls = 0;
  const rotationSlots = [];
  Object.defineProperty(rotationSlots, '0', {
    enumerable: true,
    configurable: true,
    get() {
      nestedRotationGetterCalls += 1;
      return 'Slash';
    }
  });
  assert.throws(
    () => createDescriptor({
      id: 'r824-' + label.toLowerCase() + '-nested-rotation-accessor',
      defaultProfile: { rotationSlots }
    }),
    error => error instanceof TypeError,
    label + ' must reject nested accessor-backed rotation slots before cloning'
  );
  assert.equal(nestedRotationGetterCalls, 0,
    label + ' must not execute nested rotation-slot getters while snapshotting profiles');
}

// The standalone R376 descriptor options path must apply the same recursive
// own-data boundary to non-profile options, including nested configuration.
{
  let nestedConfigurationGetterCalls = 0;
  const nestedValues = [];
  Object.defineProperty(nestedValues, '0', {
    enumerable: true,
    configurable: true,
    get() {
      nestedConfigurationGetterCalls += 1;
      return true;
    }
  });
  assert.throws(
    () => Ensemble.createR376OpponentPolicyDescriptor({
      id: 'r824-r376-nested-configuration-accessor',
      configuration: { tauntAwareTargetPreference: nestedValues }
    }),
    error => error instanceof TypeError,
    'R376 descriptor options must reject nested accessors before structured cloning configuration'
  );
  assert.equal(nestedConfigurationGetterCalls, 0,
    'R376 descriptor options must not execute nested configuration getters');
}

for (const [label, createDescriptor] of [
  ['R380', options => Ensemble.createR380SupportTriagePolicyDescriptor(options)],
  ['R382', options => Ensemble.createR382StunFocusPolicyDescriptor(options)],
  ['R383', options => Ensemble.createR383StunAvoidancePolicyDescriptor(options)]
]) {
  let configurationGetterCalls = 0;
  const configuration = {};
  Object.defineProperty(configuration, 'stunAwareTargetPreference', {
    enumerable: true,
    configurable: true,
    get() {
      configurationGetterCalls += 1;
      return true;
    }
  });
  const beforeCalls = responsePolicyOptionGetterCalls;
  assert.throws(
    () => createDescriptor({
      id: 'r824-' + label.toLowerCase() + '-configuration-accessor',
      configuration
    }),
    error => error?.code === 'R824_POLICY_DESCRIPTOR_OPTIONS_INVALID',
    label + ' must reject an accessor-backed nested configuration option'
  );
  assert.equal(configurationGetterCalls, 0,
    label + ' must not execute a nested configuration getter');
  assert.equal(responsePolicyOptionGetterCalls, beforeCalls,
    label + ' option snapshotting must not execute other outer getters');
}
{
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.throws(
    () => Ensemble.createR380SupportTriagePolicyDescriptor(revoked.proxy),
    error => error?.code === 'R824_POLICY_DESCRIPTOR_OPTIONS_INVALID',
    'R380 must normalize revoked-proxy option inspection into a typed descriptor error'
  );
}

const wrapperProxy = new Proxy({ st_low: 1 }, {
  get(target, key) {
    descriptorTrapValueReads += 1;
    return Reflect.get(target, key);
  }
});
assert.doesNotThrow(() => makeR376TargetPosteriorDescriptor(wrapperProxy),
  'the R376 wrapper must normalize valid own-data Proxy weights into a plain stored posterior');
assert.equal(descriptorTrapValueReads, 0,
  'R376 descriptor normalization must not read a Proxy targetPosterior through its get trap');

let directFactoryProxyGetCalls = 0;
const directFactoryProxyPosterior = new Proxy({ st_low: 1 }, {
  get(target, key) {
    directFactoryProxyGetCalls += 1;
    return Reflect.get(target, key);
  }
});
assert.doesNotThrow(() => GameAI.createGameAiBehaviorPolicy({
  id: 'r824-r376-direct-proxy-posterior',
  version: 'r376-direct-proxy-posterior-v1',
  profiles: {
    'self:1': {
      rotationSlots: ['Slash'],
      targetPosterior: directFactoryProxyPosterior
    }
  }
}), 'the direct R376 factory must accept safely normalized own-data Proxy posterior weights');
const mutableConfiguration = { stunAvoidanceTargetPreference: false };
const immutableConfigurationPolicy = GameAI.createGameAiBehaviorPolicy({
  id: 'r824-r376-immutable-configuration',
  version: 'r376-immutable-configuration-v1',
  configuration: mutableConfiguration,
  defaultProfile: { rotationSlots: ['Slash'] }
});
const immutableConfigurationHash = immutableConfigurationPolicy.configSha256;
assert.equal(immutableConfigurationPolicy.describe().stunAvoidanceTargetPreference, 'disabled');
mutableConfiguration.stunAvoidanceTargetPreference = true;
assert.equal(immutableConfigurationPolicy.configSha256, immutableConfigurationHash,
  'R376 configuration identity must not change after policy creation');
assert.equal(immutableConfigurationPolicy.describe().stunAvoidanceTargetPreference, 'disabled',
  'R376 selection metadata must remain bound to the creation-time configuration snapshot');

let configurationGetterCalls = 0;
const accessorConfiguration = {};
Object.defineProperty(accessorConfiguration, 'tauntAwareTargetPreference', {
  enumerable: true,
  configurable: true,
  get() {
    configurationGetterCalls += 1;
    return false;
  }
});
assert.throws(() => GameAI.createGameAiBehaviorPolicy({
  id: 'r824-r376-accessor-configuration',
  configuration: accessorConfiguration
}), error => error?.code === 'R376_POLICY_CONFIGURATION_INVALID',
'R376 must reject accessor-backed policy configuration without evaluating it');
assert.equal(configurationGetterCalls, 0,
  'R376 policy configuration snapshotting must not execute caller getters');

const revokedConfiguration = Proxy.revocable({}, {});
revokedConfiguration.revoke();
assert.throws(() => GameAI.createGameAiBehaviorPolicy({
  id: 'r824-r376-revoked-configuration',
  configuration: revokedConfiguration.proxy
}), error => error?.code === 'R376_POLICY_CONFIGURATION_INVALID',
'R376 must normalize revoked configuration Proxies into a typed fail-closed error');

let directProfileGetterCalls = 0;
const accessorRotationProfile = {};
Object.defineProperty(accessorRotationProfile, 'rotationSlots', {
  enumerable: true,
  configurable: true,
  get() {
    directProfileGetterCalls += 1;
    return ['Slash'];
  }
});
assert.throws(() => GameAI.createGameAiBehaviorPolicy({
  id: 'r824-r376-direct-accessor-profile',
  profiles: { 'self:1': accessorRotationProfile }
}), error => error?.code === 'R376_POLICY_PROFILE_INVALID',
'R376 direct factory must reject an accessor-backed rotationSlots field');
assert.equal(directProfileGetterCalls, 0,
  'R376 direct factory must not execute actor-profile getters');

let directProfilesMapGetterCalls = 0;
const accessorProfilesMap = {};
Object.defineProperty(accessorProfilesMap, 'self:1', {
  enumerable: true,
  configurable: true,
  get() {
    directProfilesMapGetterCalls += 1;
    return { rotationSlots: ['Slash'] };
  }
});
assert.throws(() => GameAI.createGameAiBehaviorPolicy({
  id: 'r824-r376-direct-accessor-profile-map',
  profiles: accessorProfilesMap
}), error => error?.code === 'R376_POLICY_PROFILE_INVALID',
'R376 direct factory must reject accessor-backed actor profile map entries');
assert.equal(directProfilesMapGetterCalls, 0,
  'R376 direct factory must not execute actor profile map getters');

const accessorRotationSlots = ['Slash'];
Object.defineProperty(accessorRotationSlots, '0', {
  enumerable: true,
  configurable: true,
  get() {
    directProfileGetterCalls += 1;
    return 'Slash';
  }
});
assert.throws(() => GameAI.createGameAiBehaviorPolicy({
  id: 'r824-r376-direct-accessor-rotation-array',
  defaultProfile: { rotationSlots: accessorRotationSlots }
}), error => error?.code === 'R376_POLICY_PROFILE_INVALID',
'R376 direct factory must reject accessor-backed rotation array entries');
assert.equal(directProfileGetterCalls, 0,
  'R376 nested profile snapshotting must not execute array getters');

const prototypePollutingProfile = {};
Object.defineProperty(prototypePollutingProfile, '__proto__', {
  value: { rotationSlots: ['Judgment Bash'] },
  enumerable: true,
  configurable: true,
  writable: true
});
assert.throws(() => GameAI.createGameAiBehaviorPolicy({
  id: 'r824-r376-prototype-key-profile',
  defaultProfile: prototypePollutingProfile
}), error => error?.code === 'R376_POLICY_PROFILE_INVALID',
'R376 direct factory must reject prototype-mutating actor-profile keys');

const revokedProfile = Proxy.revocable({}, {});
revokedProfile.revoke();
assert.throws(() => GameAI.createGameAiBehaviorPolicy({
  id: 'r824-r376-direct-revoked-profile',
  defaultProfile: revokedProfile.proxy
}), error => error?.code === 'R376_POLICY_PROFILE_INVALID',
'R376 direct factory must normalize revoked actor profile Proxies into a typed error');

for (const invalidLastUsed of [Infinity, -Infinity, NaN]) {
  assert.throws(() => GameAI.createGameAiBehaviorPolicy({
    id: 'r824-r376-nonfinite-last-used-' + String(invalidLastUsed),
    defaultProfile: {
      rotationSlots: ['Taunt', 'Slash'],
      skipIfEffectActive: { Taunt: true },
      lastUsed: { Taunt: invalidLastUsed },
      ownActionIndex: 1
    }
  }), error => error?.code === 'R376_POLICY_PROFILE_INVALID',
  'R376 must reject non-finite lastUsed values rather than hash them as JSON null');
}

let topLevelOptionsGetterCalls = 0;
const accessorPolicyOptions = {};
Object.defineProperty(accessorPolicyOptions, 'profiles', {
  enumerable: true,
  configurable: true,
  get() {
    topLevelOptionsGetterCalls += 1;
    return { 'self:1': { rotationSlots: ['Slash'] } };
  }
});
assert.throws(() => GameAI.createGameAiBehaviorPolicy(accessorPolicyOptions),
  error => error?.code === 'R376_POLICY_OPTIONS_INVALID',
  'R376 must reject accessor-backed top-level options before destructuring');
assert.equal(topLevelOptionsGetterCalls, 0,
  'R376 top-level option snapshotting must not execute caller getters');

let topLevelOptionsGetTrapCalls = 0;
const proxiedPolicyOptions = new Proxy({
  id: 'r824-r376-proxy-options',
  defaultProfile: { rotationSlots: ['Slash'] }
}, {
  get(target, key, receiver) {
    topLevelOptionsGetTrapCalls += 1;
    return Reflect.get(target, key, receiver);
  }
});
assert.doesNotThrow(() => GameAI.createGameAiBehaviorPolicy(proxiedPolicyOptions),
  'R376 must snapshot supported top-level option descriptors without property reads');
assert.equal(topLevelOptionsGetTrapCalls, 0,
  'R376 top-level option processing must not invoke a Proxy get trap');

let seedCoercionGetterCalls = 0;
const objectSeed = {};
Object.defineProperty(objectSeed, 'valueOf', {
  enumerable: true,
  get() {
    seedCoercionGetterCalls += 1;
    return () => 82401;
  }
});
assert.throws(() => GameAI.createGameAiBehaviorPolicy({
  id: 'r824-r376-object-seed',
  seed: objectSeed
}), error => error?.code === 'R376_POLICY_OPTIONS_INVALID',
'R376 must reject object-valued seeds before numeric coercion');
assert.equal(seedCoercionGetterCalls, 0,
  'R376 must not execute user-controlled seed coercion hooks');

const revokedPolicyOptions = Proxy.revocable({}, {});
revokedPolicyOptions.revoke();
assert.throws(() => GameAI.createGameAiBehaviorPolicy(revokedPolicyOptions.proxy),
  error => error?.code === 'R376_POLICY_OPTIONS_INVALID',
  'R376 must normalize revoked top-level option Proxies into a typed fail-closed error');

assert.equal(directFactoryProxyGetCalls, 0,
  'R376 policy identity hashing must use normalized profiles rather than re-reading caller Proxy values');

// R380 support triage is a distinct, explicitly configured policy family. It
// consumes only the same-side, public-health observations and Heal candidates
// already present at the actor-observable boundary. The legacy R376 default
// continues to use the first legal Heal candidate.
const StrategicObservation = global.__require('src/strategy/strategic_observation.js');
const SkillRules = global.__require('src/core/skill_rules.js');
function makeR380HealInput(targetRows) {
  const units = [{
    id: 'support-owner',
    side: 'ally',
    position: 1,
    hp: 100,
    maxHP: 100,
    alive: true
  }];
  for (const row of targetRows) {
    units.push({
      id: row.id,
      side: 'ally',
      position: row.slot,
      hp: row.hp,
      maxHP: row.maxHP,
      alive: true
    });
  }
  units.push({
    id: 'public-foe',
    side: 'enemy',
    position: 1,
    hp: 10,
    maxHP: 100,
    alive: true
  });
  const actions = targetRows.map(row => ({
    actionId: 'r380-heal:' + row.id,
    actorId: 'support-owner',
    skill: 'Heal',
    kind: 'heal',
    targetId: row.id
  }));
  actions.push({
    actionId: 'r380-attack:fallback',
    actorId: 'support-owner',
    skill: 'Slash',
    kind: 'atk',
    targetId: 'public-foe'
  });
  return StrategicObservation.buildActorObservableSelectorInput({
    roster: units,
    actorId: 'support-owner',
    legalActions: actions,
    perspectiveSide: 'ally',
    ply: 4
  });
}
const r380Options = {
  id: 'r824-r380-public-health-support-triage',
  seed: 38024,
  defaultProfile: {
    rotationSlots: ['Heal', 'Slash'],
    targetType: 'st_low'
  }
};
const r380Descriptor = Ensemble.createR380SupportTriagePolicyDescriptor(r380Options);
assert.equal(r380Descriptor.version, 'r380-public-health-support-triage-v1');
const r380Policy = r380Descriptor.createPolicy();
const r380Input = makeR380HealInput([
  { id: 'ally-recipient-2', slot: 2, hp: 80, maxHP: 100 },
  { id: 'ally-recipient-3', slot: 3, hp: 30, maxHP: 100 }
]);
const r380Selection = r380Policy.selectAction(r380Input);
assert.equal(r380Selection, 'candidate:1',
  'R380 must choose the legal Heal recipient with the lowest observed HP fraction');
const r376DirectTriageDescriptor = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r376-direct-lowest-health-triage',
  version: 'r376-direct-support-triage-contract-v1',
  defaultProfile: {
    rotationSlots: ['Heal'],
    supportTargetRule: 'lowest_hp_fraction'
  }
});
assert.equal(r376DirectTriageDescriptor.createPolicy().selectAction(r380Input), 'candidate:1',
  'the maintained R376 profile rule itself must perform public-health Heal triage');
assert.ok(r380Input.candidates.some(row => row.handle === r380Selection),
  'R380 may only return a handle from the current actor-observable legal candidate set');
assert.equal(r380Policy.describe().qualification,
  'explicit_simulator_assumption_policy_not_observed_behavior');
const r380Snapshot = r380Policy.snapshotState();
const restoredR380Policy = r380Descriptor.createPolicy();
assert.equal(restoredR380Policy.restoreState(r380Snapshot).restoredActorCount, 1,
  'R380 must delegate the full actor-specific R376 policy snapshot/restore contract');
assert.equal(restoredR380Policy.selectAction(r380Input), 'candidate:2',
  'a policy restored from an R380 snapshot must continue at the same R376 rotation slot');
const r380AttackOnlyInput = makeR380HealInput([]);
assert.equal(r380Descriptor.createPolicy().selectAction(r380AttackOnlyInput), 'candidate:0',
  'R380 must preserve R376 attack fallback when no current legal Heal candidate exists');
const r380ReorderedInput = makeR380HealInput([
  { id: 'ally-recipient-3', slot: 3, hp: 30, maxHP: 100 },
  { id: 'ally-recipient-2', slot: 2, hp: 80, maxHP: 100 }
]);
assert.equal(r380Descriptor.createPolicy().selectAction(r380ReorderedInput), 'candidate:0',
  'R380 must follow the observed recipient state when candidate enumeration order changes');
const r380TieInput = makeR380HealInput([
  { id: 'ally-recipient-3', slot: 3, hp: 50, maxHP: 100 },
  { id: 'ally-recipient-2', slot: 2, hp: 75, maxHP: 150 }
]);
assert.equal(r380Descriptor.createPolicy().selectAction(r380TieInput), 'candidate:1',
  'equal HP fractions must use the deterministic lower structural slot tie-break');

// R381 is a separate resource-conserving response-policy archetype. It
// ranks only the current Engine-projected legal candidates by their fixed
// skill-book token cost; it neither generates actions nor invents missing cost.
function makeR381Input(actionRows) {
  const roster = [
    { id: 'r381-owner', side: 'enemy', position: 1, hp: 100, maxHP: 100, alive: true },
    { id: 'r381-target-a', side: 'ally', position: 1, hp: 100, maxHP: 100, alive: true },
    { id: 'r381-target-b', side: 'ally', position: 2, hp: 90, maxHP: 100, alive: true }
  ];
  const legalActions = actionRows.map((row, index) => {
    const skill = SkillRules.getSkill(row.skillName);
    return {
      actionId: 'r381-action:' + index,
      actorId: 'r381-owner',
      skill: row.skillName,
      kind: 'atk',
      targetId: row.targetId,
      cost: skill.cost
    };
  });
  return StrategicObservation.buildActorObservableSelectorInput({
    roster,
    actorId: 'r381-owner',
    legalActions,
    perspectiveSide: 'enemy',
    ply: 1
  });
}
const r381SlashCost = SkillRules.getSkill('Slash').cost;
const r381JudgmentCost = SkillRules.getSkill('Judgment Bash').cost;
assert.equal(r381SlashCost, 0, 'the canonical Paladin Slash token cost is zero');
assert.equal(r381JudgmentCost, 5, 'the canonical Paladin Judgment Bash token cost is five');
const r381Descriptor = Ensemble.createR381TokenConservationPolicyDescriptor({
  id: 'r824-r381-token-conserving-response'
});
assert.equal(r381Descriptor.version, 'r381-token-conservation-v1');
assert.equal(r381Descriptor.createPolicy().describe().qualification,
  'explicit_simulator_assumption_policy_not_observed_behavior');
const r381Input = makeR381Input([
  { skillName: 'Judgment Bash', targetId: 'r381-target-a' },
  { skillName: 'Slash', targetId: 'r381-target-a' }
]);
assert.equal(r381Descriptor.createPolicy().selectAction(r381Input), 'candidate:1',
  'R381 must choose the lower-cost legal Slash candidate even when it appears later');
const r376SpendingControl = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r376-token-spending-control',
  version: 'r376-token-spending-control-v1',
  defaultProfile: { rotationSlots: ['Judgment Bash'], targetType: 'st_low' }
});
assert.equal(r376SpendingControl.createPolicy().selectAction(r381Input), 'candidate:0',
  'the R376 rotation control must retain its configured Judgment Bash selection');
const r381TieInput = makeR381Input([
  { skillName: 'Slash', targetId: 'r381-target-a' },
  { skillName: 'Slash', targetId: 'r381-target-b' }
]);
assert.equal(r381Descriptor.createPolicy().selectAction(r381TieInput), 'candidate:0',
  'equal token costs must use the stable current candidate-order tie-break');
const r381MissingCostInput = structuredClone(r381Input);
delete r381MissingCostInput.candidates[0].cost;
assert.throws(() => r381Descriptor.createPolicy().selectAction(r381MissingCostInput),
  error => error?.code === 'R381_TOKEN_COST_UNKNOWN',
  'R381 must reject a missing cost instead of interpreting it as zero');
const r381AccessorCostInput = structuredClone(r381Input);
let r381AccessorGetterCalls = 0;
Object.defineProperty(r381AccessorCostInput.candidates[0], 'cost', {
  enumerable: true,
  configurable: true,
  get() {
    r381AccessorGetterCalls += 1;
    return r381JudgmentCost;
  }
});
assert.throws(() => r381Descriptor.createPolicy().selectAction(r381AccessorCostInput),
  error => error?.code === 'R381_TOKEN_COST_UNKNOWN',
  'R381 must reject an accessor-backed cost without treating the getter result as canonical data');
assert.equal(r381AccessorGetterCalls, 0,
  'R381 must inspect the own property descriptor without executing an accessor-backed cost getter');
const r381HiddenCostInput = structuredClone(r381Input);
Object.defineProperty(r381HiddenCostInput.candidates[0], 'cost', {
  value: r381JudgmentCost,
  enumerable: false,
  configurable: true,
  writable: true
});
assert.throws(() => r381Descriptor.createPolicy().selectAction(r381HiddenCostInput),
  error => error?.code === 'R381_TOKEN_COST_UNKNOWN',
  'R381 must not consume a non-enumerable cost omitted from the projected candidate record');

const r381HiddenHandleInput = structuredClone(r381Input);
const r381HandleValue = r381HiddenHandleInput.candidates[0].handle;
delete r381HiddenHandleInput.candidates[0].handle;
Object.defineProperty(r381HiddenHandleInput.candidates[0], 'handle', {
  value: r381HandleValue,
  enumerable: false,
  configurable: true,
  writable: true
});
assert.throws(() => r381Descriptor.createPolicy().selectAction(r381HiddenHandleInput),
  error => error?.code === 'R381_CANDIDATE_SET_INVALID',
  'R381 must bind candidates only through enumerable projected identity handles');
const r381InvalidCostInput = structuredClone(r381Input);
r381InvalidCostInput.candidates[0].cost = -1;
assert.throws(() => r381Descriptor.createPolicy().selectAction(r381InvalidCostInput),
  error => error?.code === 'R381_TOKEN_COST_INVALID',
  'R381 must reject a negative token cost');
const r381FractionalCostInput = structuredClone(r381Input);
r381FractionalCostInput.candidates[0].cost = 1.5;
assert.throws(() => r381Descriptor.createPolicy().selectAction(r381FractionalCostInput),
  error => error?.code === 'R381_TOKEN_COST_INVALID',
  'R381 must reject a fractional token cost');
const r381MismatchedCostInput = structuredClone(r381Input);
r381MismatchedCostInput.candidates[0].cost = 4;
assert.throws(() => r381Descriptor.createPolicy().selectAction(r381MismatchedCostInput),
  error => error?.code === 'R381_TOKEN_COST_MISMATCH'
    && error.canonicalCost === r381JudgmentCost,
  'R381 must independently verify projected candidate cost against the canonical skill book');

// R382 is a distinct status-aware target hypothesis. It consumes only
// public stun counters from current actor-observable targets already present
// in the selected skill's legal candidate set; no target or stun state is inferred.
function makeR382Input({ targetRows = null } = {}) {
  const targets = targetRows || [
    { id: 'r382-low', position: 1, hp: 25, maxHP: 100, stunTurns: 0 },
    { id: 'r382-stunned', position: 2, hp: 100, maxHP: 100, stunTurns: 3 },
    { id: 'r382-unknown', position: 3, hp: 65, maxHP: 100 }
  ];
  const roster = [
    { id: 'r382-owner', side: 'enemy', position: 1, hp: 100, maxHP: 100, alive: true },
    ...targets.map(row => ({
      ...row,
      side: 'ally',
      class: 'Paladin',
      role: 'Warrior',
      alive: true
    }))
  ];
  const legalActions = targets.map(row => ({
    actorId: 'r382-owner',
    skill: 'Judgment Bash',
    kind: 'atk',
    targetId: row.id
  }));
  return StrategicObservation.buildActorObservableSelectorInput({
    roster,
    actorId: 'r382-owner',
    legalActions,
    perspectiveSide: 'enemy',
    ply: 1
  });
}
const r382Input = makeR382Input();
const r382FocusDescriptor = Ensemble.createR382StunFocusPolicyDescriptor({
  id: 'r824-r382-public-stun-focus',
  seed: 38201,
  defaultProfile: { rotationSlots: ['Judgment Bash'], targetType: 'st_cleric' }
});
const r382BaselineDescriptor = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r376-stun-unaware-target-control',
  version: 'r376-stun-unaware-target-control-v1',
  seed: 38201,
  defaultProfile: { rotationSlots: ['Judgment Bash'], targetType: 'st_cleric' }
});
assert.equal(r382FocusDescriptor.version, 'r382-stun-focus-v1');
assert.equal(r382FocusDescriptor.createPolicy().describe().targetStatusField,
  'actor_observable_public.stunTurns');
assert.equal(r382BaselineDescriptor.createPolicy().selectAction(r382Input), 'candidate:0',
  'the R376 control must keep its lowest-slot target when no role-specific candidate exists');
assert.equal(r382FocusDescriptor.createPolicy().selectAction(r382Input), 'candidate:1',
  'R382 must prefer the currently stunned target even when another legal target has lower HP and slot');

// The same policy instance must consume the current public status on every
// decision. Forking a saved policy snapshot for another branch must not mutate
// the first branch's rotation/target state.
const r382StatefulPolicy = r382FocusDescriptor.createPolicy();
const r382InitialSnapshot = r382StatefulPolicy.snapshotState();
assert.equal(r382StatefulPolicy.selectAction(r382Input), 'candidate:1');
const r382AfterFirstSnapshot = r382StatefulPolicy.snapshotState();
const r382UpdatedStatusInput = makeR382Input({
  targetRows: [
    { id: 'r382-low', position: 1, hp: 25, maxHP: 100, stunTurns: 0 },
    { id: 'r382-stunned', position: 2, hp: 100, maxHP: 100, stunTurns: 0 },
    { id: 'r382-newly-stunned', position: 3, hp: 65, maxHP: 100, stunTurns: 3 }
  ]
});
const r382ForkedPolicy = r382FocusDescriptor.createPolicy();
r382ForkedPolicy.restoreState(r382AfterFirstSnapshot);
assert.equal(r382ForkedPolicy.selectAction(r382UpdatedStatusInput), 'candidate:2',
  'a forked R382 branch must prefer the newly stunned target from its current observation');
assert.deepEqual(r382StatefulPolicy.snapshotState(), r382AfterFirstSnapshot,
  'advancing a restored R382 branch must not mutate the source branch snapshot');
r382StatefulPolicy.restoreState(r382AfterFirstSnapshot);
assert.equal(r382StatefulPolicy.selectAction(r382Input), 'candidate:1',
  'restoring the source branch must preserve its own target-selection state');
r382StatefulPolicy.restoreState(r382InitialSnapshot);
assert.equal(r382StatefulPolicy.selectAction(r382UpdatedStatusInput), 'candidate:2',
  'restoring the initial state must still use the new decision-time status rather than a cached target');

const r382NoLegalStunInput = makeR382Input({
  targetRows: [
    { id: 'r382-low', position: 1, hp: 25, maxHP: 100, stunTurns: 0 },
    { id: 'r382-unknown', position: 3, hp: 65, maxHP: 100 }
  ]
});
assert.equal(r382FocusDescriptor.createPolicy().selectAction(r382NoLegalStunInput), 'candidate:0',
  'R382 must not synthesize or select a stunned target absent from the current legal candidate set');
const r382UnknownStatusInput = makeR382Input({
  targetRows: [
    { id: 'r382-zero', position: 1, hp: 25, maxHP: 100, stunTurns: 0 },
    { id: 'r382-null', position: 2, hp: 100, maxHP: 100, stunTurns: null },
    { id: 'r382-negative', position: 3, hp: 65, maxHP: 100, stunTurns: -1 }
  ]
});
assert.equal(r382FocusDescriptor.createPolicy().selectAction(r382UnknownStatusInput), 'candidate:0',
  'zero is a known inactive counter; null and malformed counters do not count as active stun');
const r382AccessorInput = structuredClone(r382Input);
const r382AccessorTarget = r382AccessorInput.observation.units.find(unit => unit.ref === 'opponent:2');
let r382AccessorGetterCalls = 0;
Object.defineProperty(r382AccessorTarget.public, 'stunTurns', {
  enumerable: true,
  configurable: true,
  get() {
    r382AccessorGetterCalls += 1;
    return 3;
  }
});
assert.equal(r382FocusDescriptor.createPolicy().selectAction(r382AccessorInput), 'candidate:0',
  'an accessor-backed stun counter must remain unknown and must not override the configured target rule');
assert.equal(r382AccessorGetterCalls, 0,
  'R382 must inspect the own data descriptor without invoking an accessor-backed stun getter');
const r382InheritedInput = structuredClone(r382Input);
const r382InheritedTarget = r382InheritedInput.observation.units.find(unit => unit.ref === 'opponent:2');
assert.equal(delete r382InheritedTarget.public.stunTurns, true,
  'the inherited-counter fixture must remove the original own stun data property first');
Object.setPrototypeOf(r382InheritedTarget.public, { stunTurns: 3 });
assert.equal(Object.getOwnPropertyDescriptor(r382InheritedTarget.public, 'stunTurns'), undefined,
  'the inherited-counter fixture must expose no own stun descriptor');
assert.equal(r382FocusDescriptor.createPolicy().selectAction(r382InheritedInput), 'candidate:0',
  'an inherited stun counter must remain unknown and must not activate the R382 preference');
const r382FractionalStatusInput = structuredClone(r382Input);
const r382FractionalTarget = r382FractionalStatusInput.observation.units.find(unit => unit.ref === 'opponent:2');
r382FractionalTarget.public.stunTurns = 1.5;
assert.equal(r382FocusDescriptor.createPolicy().selectAction(r382FractionalStatusInput), 'candidate:0',
  'a fractional stun counter must remain unknown and must not activate the R382 preference');
assert.throws(() => Ensemble.createR382StunFocusPolicyDescriptor({
  id: 'r824-r382-invalid-override',
  configuration: { stunAwareTargetPreference: false }
}), error => error?.code === 'R382_STUN_FOCUS_CONFIGURATION_INVALID',
'R382 must not permit callers to disable its version-pinned target rule');

// R383 is the complementary, version-pinned target-allocation hypothesis:
// avoid only targets known to be actively stunned, and only when another
// current legal candidate remains. Unknown status is preserved as unknown.
const r383AvoidanceDescriptor = Ensemble.createR383StunAvoidancePolicyDescriptor({
  id: 'r824-r383-public-stun-avoidance',
  seed: 38301,
  defaultProfile: { rotationSlots: ['Judgment Bash'], targetType: 'st_cleric' }
});
assert.equal(r383AvoidanceDescriptor.version, 'r383-stun-avoidance-v1');
const r383Description = r383AvoidanceDescriptor.createPolicy().describe();
assert.equal(r383Description.targetStatusField, 'actor_observable_public.stunTurns');
assert.equal(r383Description.unknownStatus, 'retained_as_unresolved_candidate_not_assumed_inactive');

// R383 must also update sticky targeting when the prior legal target becomes
// known stunned. The singleton first decision records the old target; on the
// next decision, that target remains in the Engine legal list but is removed
// from R383's preference subset, so the policy moves to the other legal target.
const r383StickyPolicy = r383AvoidanceDescriptor.createPolicy();
const r383StickyInitialInput = makeR382Input({
  targetRows: [
    { id: 'r383-previous', position: 1, hp: 80, maxHP: 100, stunTurns: 0 }
  ]
});
assert.equal(r383StickyPolicy.selectAction(r383StickyInitialInput), 'candidate:0',
  'R383 must record the only current legal target as its previous target');
const r383StickyPriorSnapshot = r383StickyPolicy.snapshotState();
const r383NewlyStunnedInput = makeR382Input({
  targetRows: [
    { id: 'r383-previous', position: 1, hp: 80, maxHP: 100, stunTurns: 2 },
    { id: 'r383-alternative', position: 2, hp: 90, maxHP: 100, stunTurns: 0 }
  ]
});
const r383StickyFork = r383AvoidanceDescriptor.createPolicy();
r383StickyFork.restoreState(r383StickyPriorSnapshot);
assert.equal(r383StickyFork.selectAction(r383NewlyStunnedInput), 'candidate:1',
  'R383 must switch from its previous target when that target becomes known stunned and another legal target remains');
assert.deepEqual(r383StickyPolicy.snapshotState(), r383StickyPriorSnapshot,
  'advancing the R383 switch branch must not mutate the original sticky-target snapshot');
assert.equal(r383StickyPolicy.selectAction(r383StickyInitialInput), 'candidate:0',
  'the original R383 branch must retain its own previous target after another branch switches');

const r383KnownAlternativesInput = makeR382Input({
  targetRows: [
    { id: 'r383-stunned', position: 1, hp: 100, maxHP: 100, stunTurns: 3 },
    { id: 'r383-clear', position: 2, hp: 70, maxHP: 100, stunTurns: 0 },
    { id: 'r383-unknown', position: 3, hp: 80, maxHP: 100 }
  ]
});
assert.equal(r382BaselineDescriptor.createPolicy().selectAction(r383KnownAlternativesInput), 'candidate:0',
  'R376 control must retain current lowest-slot targeting before the R383 assumption');
assert.equal(r383AvoidanceDescriptor.createPolicy().selectAction(r383KnownAlternativesInput), 'candidate:1',
  'R383 must avoid a known active stun when a known inactive legal target remains');
const r383UnknownAlternativeInput = makeR382Input({
  targetRows: [
    { id: 'r383-stunned', position: 1, hp: 100, maxHP: 100, stunTurns: 3 },
    { id: 'r383-unknown', position: 2, hp: 80, maxHP: 100 },
    { id: 'r383-clear', position: 3, hp: 70, maxHP: 100, stunTurns: 0 }
  ]
});
assert.equal(r383AvoidanceDescriptor.createPolicy().selectAction(r383UnknownAlternativeInput), 'candidate:1',
  'R383 must retain an unknown-status alternative rather than treating missing status as zero or active');

// The maintained actor-observation projector admits only enumerable own data
// fields. A hand-built/non-projected value must not become a known status just
// because it has an own descriptor on an object passed directly to the policy.
const r383NonEnumerableStatusInput = structuredClone(r383KnownAlternativesInput);
const r383NonEnumerableStatusTarget = r383NonEnumerableStatusInput.observation.units
  .find(unit => unit.ref === 'opponent:1');
Object.defineProperty(r383NonEnumerableStatusTarget.public, 'stunTurns', {
  value: 3, enumerable: false, configurable: true, writable: true
});
assert.equal(r383AvoidanceDescriptor.createPolicy().selectAction(r383NonEnumerableStatusInput), 'candidate:0',
  'R383 must treat a non-enumerable status as unresolved rather than excluding its candidate');

// The public wrapper itself is also part of the enumerable projection boundary.
const r383NonEnumerablePublicInput = structuredClone(r383KnownAlternativesInput);
const r383NonEnumerablePublicTarget = r383NonEnumerablePublicInput.observation.units
  .find(unit => unit.ref === 'opponent:1');
const r383PublicProjection = r383NonEnumerablePublicTarget.public;
delete r383NonEnumerablePublicTarget.public;
Object.defineProperty(r383NonEnumerablePublicTarget, 'public', {
  value: r383PublicProjection, enumerable: false, configurable: true, writable: true
});
assert.equal(r383AvoidanceDescriptor.createPolicy().selectAction(r383NonEnumerablePublicInput), 'candidate:0',
  'R383 must not treat a hidden non-enumerable public wrapper as source-observed status');
const r383AllStunnedInput = makeR382Input({
  targetRows: [
    { id: 'r383-stunned-a', position: 1, hp: 100, maxHP: 100, stunTurns: 3 },
    { id: 'r383-stunned-b', position: 2, hp: 80, maxHP: 100, stunTurns: 1 }
  ]
});
assert.equal(r383AvoidanceDescriptor.createPolicy().selectAction(r383AllStunnedInput), 'candidate:0',
  'R383 must fall back to the existing legal candidate set rather than return no action when all targets are known stunned');
const r383TauntPriorityInput = makeR382Input({
  targetRows: [
    { id: 'r383-taunt-stunned', position: 1, hp: 100, maxHP: 100, stunTurns: 3, tauntTurnsRemaining: 2, tauntSkipNextOwnerEnd: false, tauntSource: 'Taunt' },
    { id: 'r383-clear', position: 2, hp: 80, maxHP: 100, stunTurns: 0 }
  ]
});
assert.equal(r383AvoidanceDescriptor.createPolicy().selectAction(r383TauntPriorityInput), 'candidate:0',
  'R383 must preserve the configured taunt-target preference when its preferred target subset is entirely known stunned');

const r376TauntRangeRows = [
  { id: 'r376-taunt-range-priority', position: 1, hp: 100, maxHP: 100, tauntTurnsRemaining: 2, tauntSkipNextOwnerEnd: false, tauntSource: 'Taunt' },
  { id: 'r376-taunt-range-low-hp', position: 2, hp: 20, maxHP: 100 }
];
function makeR376TauntRangeInput(priorityTauntClock) {
  // The actor-observation selector returns a deeply frozen snapshot. Build a
  // fresh source fixture per case instead of mutating that trusted projection.
  const activeTuple = Number.isSafeInteger(priorityTauntClock)
    && priorityTauntClock > 0 && priorityTauntClock <= 2;
  const targetRows = r376TauntRangeRows.map((row, index) => index === 0
    ? {
      ...row,
      tauntTurnsRemaining: priorityTauntClock,
      tauntSkipNextOwnerEnd: false,
      tauntSource: activeTuple ? 'Taunt' : null
    }
    : { ...row });
  return makeR382Input({ targetRows });
}
function makeR376TauntRangePolicy(id) {
  return GameAI.createGameAiBehaviorPolicy({
    id,
    version: 'r376-taunt-clock-range-v1',
    defaultProfile: { rotationSlots: ['Judgment Bash'], targetType: 'st_low' }
  });
}
const r376ValidTauntRangeInput = makeR376TauntRangeInput(2);
assert.equal(makeR376TauntRangePolicy('r824-r376-taunt-clock-valid')
  .selectAction(r376ValidTauntRangeInput), 'candidate:0',
'R376 may prefer only a complete same-response Taunt tuple with a one- or two-action clock');
const r376ExpiredTauntRangeInput = makeR376TauntRangeInput(0);
assert.equal(makeR376TauntRangePolicy('r824-r376-taunt-clock-expired')
  .selectAction(r376ExpiredTauntRangeInput), 'candidate:1',
  'an explicit expired Taunt counter must not activate the preference');
for (const invalidTauntClock of [3, -1, 1.5, '1']) {
  const malformedTauntRangeInput = makeR376TauntRangeInput(invalidTauntClock);
  assert.equal(makeR376TauntRangePolicy('r824-r376-taunt-clock-invalid-' + String(invalidTauntClock))
    .selectAction(malformedTauntRangeInput), 'candidate:1',
    'out-of-range, negative, fractional or coercible Taunt clocks must not trigger a target preference');
}
assert.throws(() => Ensemble.createR383StunAvoidancePolicyDescriptor({
  id: 'r824-r383-disabled',
  configuration: { stunAvoidanceTargetPreference: false }
}), error => error?.code === 'R383_STUN_AVOIDANCE_CONFIGURATION_INVALID',
'R383 must not permit callers to disable its version-pinned target rule');
assert.throws(() => Ensemble.createR383StunAvoidancePolicyDescriptor({
  id: 'r824-r383-conflict',
  configuration: { stunAwareTargetPreference: true }
}), error => error?.code === 'R383_STUN_TARGET_PREFERENCE_CONFLICT',
'R383 and R382 target filters must not be combined into one ambiguous policy');
assert.throws(() => Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r376-conflicting-stun-filters',
  configuration: {
    stunAwareTargetPreference: true,
    stunAvoidanceTargetPreference: true
  }
}), error => error?.code === 'R376_STUN_TARGET_PREFERENCE_CONFLICT',
'the maintained R376 selector must reject mutually exclusive focus/avoid filters');


// Re-evaluate from the next public roster after a native Heal. The first
// recipient starts lowest, receives the maintained Heal rate, and must lose
// priority to the now-more-injured ally on the next Heal decision.
const r380DynamicHealRules = global.__require('src/core/skill_rules.js');
const r380DynamicPolicyDescriptor = Ensemble.createR380SupportTriagePolicyDescriptor({
  id: 'r824-r380-dynamic-support-triage',
  defaultProfile: { rotationSlots: ['Heal'] }
});
assert.equal(r380DynamicPolicyDescriptor.version, 'r380-public-health-support-triage-v1');
const r380DynamicPolicy = r380DynamicPolicyDescriptor.createPolicy();
const r380DynamicBeforeHeal = makeR380HealInput([
  { id: 'ally-recipient-2', slot: 2, hp: 48, maxHP: 100 },
  { id: 'ally-recipient-3', slot: 3, hp: 45, maxHP: 100 }
]);
assert.equal(r380DynamicPolicy.selectAction(r380DynamicBeforeHeal), 'candidate:1',
  'the initially lowest public HP fraction must receive the first Heal');
const r380DynamicAfterHeal = makeR380HealInput([
  { id: 'ally-recipient-2', slot: 2, hp: 48, maxHP: 100 },
  {
    id: 'ally-recipient-3',
    slot: 3,
    hp: 45 + Math.round(100 * r380DynamicHealRules.getSkill('Heal').healRate),
    maxHP: 100
  }
]);
assert.equal(r380DynamicPolicy.selectAction(r380DynamicAfterHeal), 'candidate:0',
  'the next Heal decision must re-rank the updated public roster rather than persist the previous support target');

const r376LegacyDescriptor = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-r376-first-legal-heal-control',
  version: 'r376-native-heal-first-legal-control-v1',
  defaultProfile: { rotationSlots: ['Heal'], supportTargetRule: 'first_legal' }
});
assert.equal(r376LegacyDescriptor.createPolicy().selectAction(r380Input), 'candidate:0',
  'the R380 opt-in must not change R376 legacy first-legal support selection');
const r380BadHealthInput = structuredClone(r380Input);
const r380Recipient = r380BadHealthInput.observation.units.find(unit => unit.ref === 'self:2');
delete r380Recipient.public.hp;
const r380RejectedPolicy = r380Descriptor.createPolicy();
const r380StateBeforeRejectedDecision = r380RejectedPolicy.snapshotState();
assert.throws(() => r380RejectedPolicy.selectAction(r380BadHealthInput),
  error => error?.code === 'R376_SUPPORT_TARGET_OBSERVATION_INVALID',
  'R380 must fail closed when a legal Heal target lacks public HP/maxHP inputs');
assert.deepEqual(r380RejectedPolicy.snapshotState(), r380StateBeforeRejectedDecision,
  'a rejected R380 support decision must not advance the stateful R376 rotation');

const r380UnsafeSlotInput = structuredClone(r380Input);
const r380UnsafeTargetRef = 'self:9007199254740992';
r380UnsafeSlotInput.observation.units.find(unit => unit.ref === 'self:2').ref = r380UnsafeTargetRef;
r380UnsafeSlotInput.candidates[0].target = r380UnsafeTargetRef;
const r380UnsafeSlotPolicy = r380Descriptor.createPolicy();
const r380UnsafeSlotState = r380UnsafeSlotPolicy.snapshotState();
assert.throws(() => r380UnsafeSlotPolicy.selectAction(r380UnsafeSlotInput),
  error => error?.code === 'R376_SUPPORT_TARGET_OBSERVATION_INVALID',
  'R380 must reject structural target slots outside the safe-integer domain used by deterministic tie-breaking');
assert.deepEqual(r380UnsafeSlotPolicy.snapshotState(), r380UnsafeSlotState,
  'an unsafe structural slot must not consume rotation or target history');

const r376RejectedPolicy = r376DirectTriageDescriptor.createPolicy();
const r376StateBeforeRejectedDecision = r376RejectedPolicy.snapshotState();
assert.throws(() => r376RejectedPolicy.selectAction(r380BadHealthInput),
  error => error?.code === 'R376_SUPPORT_TARGET_OBSERVATION_INVALID',
  'the maintained R376 support rule must reject missing public target health');
assert.deepEqual(r376RejectedPolicy.snapshotState(), r376StateBeforeRejectedDecision,
  'a rejected direct R376 support decision must leave no partial actor profile or rotation advancement');
const r380BadHandleInput = structuredClone(r380Input);
r380BadHandleInput.candidates[1].handle = 'candidate:0';
assert.throws(() => r380Descriptor.createPolicy().selectAction(r380BadHandleInput),
  error => error?.code === 'R376_SUPPORT_TARGET_OBSERVATION_INVALID',
  'R380 must reject a target candidate whose handle is not bound to its current legal-set index');
assert.throws(() => Ensemble.createR380SupportTriagePolicyDescriptor({
  id: 'r824-r380-invalid-support-rule',
  defaultProfile: { rotationSlots: ['Heal'], supportTargetRule: 'first_legal' }
}),
error => error?.code === 'R380_SUPPORT_TARGET_RULE_INVALID',
'R380 policy identity must not silently accept a conflicting support-selection rule');


  // Exercise the new rule through the real R824 multi-world/policy producer
  // and R173 Engine response path, not just through a selector unit fixture.
  const r380EngineSkillRules = global.__require('src/core/skill_rules.js');
  const R380_ENGINE_EVIDENCE =
    'TEST-ONLY synthetic R380 Engine response fixture; not source legality or R509 evidence';
  const r380EngineDigest = value => String(value).repeat(64);
  const R380_ENGINE_ROOT_ID = 'r380-engine-root-paladin';
  const R380_ENGINE_HEALER_ID = 'r380-engine-enemy-cleric';

  function makeR380EngineCombatant({
    id, side, className, position, hp, maxHP, attackCore, attackEquipment = 0
  }) {
    const unit = api.effects.makeCombatant({
      id, side, class: className, position, hp, maxHP, shield: 0,
      tokens: 100, tokensMax: 100,
      advancedResourceName: className === 'Cleric' ? 'Grace' : 'Oath',
      resource: 0, resourceMax: 100, armorPenBuff: 0,
      critChance: 0, critMultiplier: 1, retaliationCritChance: 0,
      retaliationCritMultiplier: 1, evadeChance: 0,
      attackCore, attackEquipment, petAttackContribution: 0,
      defenseCore: 5, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0
    });
    unit.position = position;
    unit.poisonTurns = 0;
    unit.miracleThreadHealCut = 0;
    unit.reviveShieldAmount = 0;
    unit.reviveShieldTurns = 0;
    return unit;
  }

  function makeR380EngineScenario(scenarioId, alternateHealthWorld) {
    const initialState = [];
    const initiativeOrder = [];
    const enemyHealth = alternateHealthWorld
      ? [
        null,
        { hp: 10000, maxHP: 20000 },
        { hp: 18000, maxHP: 40000 },
        { hp: 12000, maxHP: 20000 },
        { hp: 10000, maxHP: 100000 }
      ]
      : [
        null,
        { hp: 12000, maxHP: 20000 },
        { hp: 16000, maxHP: 40000 },
        { hp: 10000, maxHP: 20000 },
        { hp: 19000, maxHP: 20000 }
      ];
    for (let position = 1; position <= 5; position += 1) {
      const allyId = position === 1
        ? R380_ENGINE_ROOT_ID : 'r380-engine-ally-paladin-' + position;
      const enemyId = position === 1
        ? R380_ENGINE_HEALER_ID : 'r380-engine-enemy-paladin-' + position;
      const ally = makeR380EngineCombatant({
        id: allyId, side: 'ally', className: 'Paladin', position,
        hp: 100000, maxHP: 100000, attackCore: position === 1 ? 1000 : 100000
      });
      const enemyStats = position === 1
        ? { hp: 140000, maxHP: 140000 }
        : enemyHealth[position - 1];
      const enemy = makeR380EngineCombatant({
        id: enemyId,
        side: 'enemy',
        className: position === 1 ? 'Cleric' : 'Paladin',
        position,
        hp: enemyStats.hp,
        maxHP: enemyStats.maxHP,
        attackCore: position === 1 ? 1000 : 1500,
        attackEquipment: position === 1 && alternateHealthWorld ? 200 : 0
      });
      initialState.push(ally, enemy);
      initiativeOrder.push(allyId, enemyId);
    }
    return {
      scenarioId,
      sourceMatchId: 'synthetic-' + scenarioId,
      sourceMatchStartedAtMs: 100,
      sourceMatchFinalAtMs: 3000,
      scenarioStartedAtMs: 110,
      randomSeed: alternateHealthWorld ? 38025 : 38024,
      initialActorId: R380_ENGINE_ROOT_ID,
      initiativeOrder,
      initialStateCluster: 'r824-r380-engine-support-triage',
      syntheticOnly: true,
      initialState
    };
  }

  const r380EngineScenarios = [
    makeR380EngineScenario('r380-engine-world-standard', false),
    makeR380EngineScenario('r380-engine-world-alternate-health', true)
  ];

  function makeR380EngineExcludedUnit(unit, actor) {
    return {
      unitId: String(unit.id),
      reason: String(unit.side) === String(actor.side)
        ? 'same_side_not_attackable' : 'defeated_or_unoccupied_target',
      evidence: R380_ENGINE_EVIDENCE
    };
  }

  function makeR380EngineExcludedSkill(skillName) {
    return {
      skillName,
      status: 'excluded',
      reasonCode: 'r380_engine_fixture_skill_exclusion',
      reason: 'This synthetic response provider declares only the explicit fixture rotation slots.',
      evidence: R380_ENGINE_EVIDENCE
    };
  }

  function makeR380EngineExcludedNativeAction(skillName) {
    return {
      skillName,
      status: 'excluded',
      reasonCode: 'r380_engine_fixture_native_action_exclusion',
      reason: 'This synthetic response provider declares only Cleric Heal.',
      evidence: R380_ENGINE_EVIDENCE
    };
  }

  function makeR380EngineTokenTransition(actor, skill) {
    return {
      cost: skill.cost,
      gain: 0,
      max: actor.tokensMax,
      costPhase: 'after_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    };
  }

  function r380EngineLegalActionsProvider(roster, currentActorId, context = {}) {
    const actor = roster.find(unit => String(unit.id) === String(currentActorId));
    if (!actor) throw new Error('R380 Engine fixture received an unknown actor');
    const eligibleTargetIds = roster
      .filter(unit => unit.slotVacant !== true && unit.side !== actor.side
        && unit.alive === true && unit.hp > 0)
      .map(unit => String(unit.id)).sort();
    const eligibleTargetSet = new Set(eligibleTargetIds);
    const excludedUnits = roster.filter(unit => !eligibleTargetSet.has(String(unit.id)))
      .map(unit => makeR380EngineExcludedUnit(unit, actor));
    const activeSkills = actor.class === 'Cleric' ? ['Power Slash', 'Slash'] : ['Slash'];
    const declaredSkillNames = runner.listCatalogAttackSkills(actor.class);
    const activeSkillSet = new Set(activeSkills);
    const excludedSkills = declaredSkillNames
      .filter(skillName => !activeSkillSet.has(skillName))
      .map(makeR380EngineExcludedSkill);
    const declaredNativeActionNames = runner.listCatalogNativeActionSkills(actor.class);
    const nativeActionNames = declaredNativeActionNames.includes('Heal') ? ['Heal'] : [];
    const nativeActionSet = new Set(nativeActionNames);
    const excludedNativeActions = declaredNativeActionNames
      .filter(skillName => !nativeActionSet.has(skillName))
      .map(makeR380EngineExcludedNativeAction);
    const healTargetRows = nativeActionNames.includes('Heal')
      ? roster.filter(unit => unit.slotVacant !== true
        && String(unit.side) === String(actor.side)
        && unit.alive === true && Number(unit.hp) > 0)
        // Deliberately expose a legal order that is not the lowest HP fraction:
        // legacy first_legal and R380 must make different decisions.
        .sort((left, right) => Number(left.hp) - Number(right.hp)
          || Number(left.position) - Number(right.position)
          || String(left.id).localeCompare(String(right.id)))
      : [];
    const nativeActionTargetCoverage = nativeActionNames.includes('Heal') ? [{
      skillName: 'Heal',
      evaluatedUnitIds: roster.map(unit => String(unit.id)),
      eligibleUnitIds: healTargetRows.map(unit => String(unit.id)).sort(),
      excludedUnits: roster
        .filter(unit => !healTargetRows.some(target => String(target.id) === String(unit.id)))
        .map(unit => ({
          unitId: String(unit.id),
          reason: 'not a living same-side occupied Heal recipient in this synthetic state',
          evidence: R380_ENGINE_EVIDENCE
        }))
    }] : [];
    const actions = [];
    for (const skillName of activeSkills) {
      const skill = r380EngineSkillRules.getSkill(skillName);
      for (const targetId of eligibleTargetIds) {
        const action = {
          actionId: 'r380-engine:' + context.scenarioId + ':' + currentActorId
            + ':' + skillName + ':' + targetId,
          actorId: String(currentActorId),
          skill: skillName,
          kind: 'atk',
          targetId,
          turnBonus: 1
        };
        if (skill.cost > 0) {
          action.tokenTransition = makeR380EngineTokenTransition(actor, skill);
          action.tokenTransitionEvidence = R380_ENGINE_EVIDENCE;
        }
        actions.push(action);
      }
    }
    for (const target of healTargetRows) {
      const skill = r380EngineSkillRules.getSkill('Heal');
      actions.push({
        actionId: 'r380-engine:' + context.scenarioId + ':' + currentActorId + ':Heal:' + target.id,
        actorId: String(currentActorId),
        skill: 'Heal',
        kind: 'heal',
        targetId: String(target.id),
        targetIds: [],
        targetCount: 1,
        turnBonus: 1,
        resourceTransition: null,
        tokenTransition: makeR380EngineTokenTransition(actor, skill),
        tokenTransitionEvidence: R380_ENGINE_EVIDENCE,
        healMultiplier: 1,
        healMultiplierComplete: true,
        healMultiplierStage: 'pre_poison',
        healMultiplierEvidence: R380_ENGINE_EVIDENCE
      });
    }
    return {
      complete: true,
      evidence: R380_ENGINE_EVIDENCE,
      coverage: {
        evaluatedUnitIds: roster.map(unit => String(unit.id)),
        eligibleTargetIds,
        excludedUnits,
        declaredSkillNames,
        skillNames: activeSkills,
        excludedSkills,
        unresolvedSkills: [],
        declaredNativeActionNames,
        nativeActionNames,
        excludedNativeActions,
        unresolvedNativeActions: [],
        nativeActionTargetCoverage,
        actionSetCompleteness: 'complete',
        trainingEligible: false,
        winProbabilityEligible: false,
        fixtureQualification: 'synthetic_test_only'
      },
      actions
    };
  }

  const r380EngineRootProvided = r380EngineLegalActionsProvider(
    structuredClone(r380EngineScenarios[0].initialState),
    R380_ENGINE_ROOT_ID,
    { scenarioId: r380EngineScenarios[0].scenarioId, phase: 'r380_engine_root_preflight', ply: 0 }
  );
  const r380EngineRootCandidateBaseline = runner.validateActionSet(
    r380EngineScenarios[0].initialState, R380_ENGINE_ROOT_ID, r380EngineRootProvided);
  assert.equal(r380EngineRootCandidateBaseline.length, 5);
  assert.ok(r380EngineRootCandidateBaseline.every(action => action.skill === 'Slash'));

  const r380EngineLegalProviderIdentity = {
    id: 'r824-r380-engine-legal-actions',
    version: 'v1',
    configSha256: runner.hashJson({
      id: 'r824-r380-engine-legal-actions',
      rootSkill: 'Slash',
      clericSkills: ['Power Slash', 'Slash'],
      nativeSkill: 'Heal',
      healCost: 5,
      healRate: 0.05,
      healOrder: 'current-public-raw-hp-then-position',
      fixtureEvidence: R380_ENGINE_EVIDENCE
    })
  };
  // Obtain the same post-owner-start root state and legal set used by
  // every R173 forced branch. Strategic Move must bind this exact prepared
  // root, not the pre-preparation scenario roster.
  const r380EngineRootPreflight = runner.runCounterfactualActionComparison({
    scenarios: [r380EngineScenarios[0]],
    legalActionsProvider: r380EngineLegalActionsProvider,
    opponentPolicy: actions => actions[0],
    opponentPolicyId: 'r824-r380-engine-root-preflight',
    opponentPolicyVersion: 'v1',
    opponentPolicyConfigHash: r380EngineDigest('e'),
    legalActionProviderId: r380EngineLegalProviderIdentity.id,
    legalActionProviderConfigHash: r380EngineLegalProviderIdentity.configSha256,
    continuationPolicy: 'material_baseline',
    informationMode: 'full_information_diagnostic',
    perspectiveSide: 'ally',
    searchPlies: 2,
    nodeBudget: 1,
    maxPlies: 32,
    maxCandidates: 5,
    maxTotalBranches: 5
  });
  assert.equal(r380EngineRootPreflight.decisions.length, 1);
  const r380EngineRootDecision = r380EngineRootPreflight.decisions[0];
  let r380EngineRootCandidates = r380EngineRootDecision.rootLegalActions;
  assert.equal(r380EngineRootCandidates.length, 5);
  assert.deepEqual(
    r380EngineRootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
    r380EngineRootCandidateBaseline.map(action => runner.counterfactualActionExecutionKey(action)),
    'post-preparation root candidates must retain the exact provider execution set'
  );
  // Bind the producer identity to the same maintained post-owner-start
  // preflight used by every forced branch, including its canonical state digest.
  const r380EngineIdentityPreflight = runner.prepareCounterfactualRootDecision({
    scenario: r380EngineScenarios[0],
    legalActionsProvider: r380EngineLegalActionsProvider,
    perspectiveSide: 'ally',
    continuationPolicy: 'material_baseline',
    maxCandidates: 5
  });
  assert.deepEqual(
    r380EngineIdentityPreflight.legalActions.map(action => runner.counterfactualActionExecutionKey(action)),
    r380EngineRootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
    'the decision point must bind the exact same post-preparation owner candidate set used by the producer'
  );
  const r380EngineDecisionCursor = { turnNo: 1, actionIndex: 0, eventOrder: 0 };
  const r380EngineDecisionPointIdentity = {
    schema: Ensemble.DECISION_POINT_SCHEMA,
    actorId: r380EngineIdentityPreflight.actorId,
    side: r380EngineIdentityPreflight.side,
    decisionCursor: r380EngineDecisionCursor,
    rootStateSha256: r380EngineIdentityPreflight.decisionStateSha256,
    candidateSetSha256: runner.hashJson(r380EngineIdentityPreflight.legalActions),
    candidateCount: r380EngineIdentityPreflight.legalActions.length
  };
  const r380EngineBeliefProviderIdentity = {
    id: 'r824-r380-engine-synthetic-worlds',
    version: 'v1',
    configSha256: r380EngineDigest('a'),
    sourceSha256: r380EngineDigest('b')
  };
  const r380EnginePolicy = Ensemble.createR380SupportTriagePolicyDescriptor({
    id: 'r824-r380-engine-lowest-health-support',
    seed: 38024,
    profiles: {
      'self:1': { rotationSlots: ['Heal', 'Power Slash'], targetType: 'st_low' }
    },
    defaultProfile: { rotationSlots: ['Slash'], targetType: 'st_low' }
  });
  const r380EngineFirstLegalControl = Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-r380-engine-first-legal-control',
    version: 'r376-engine-first-legal-support-control-v1',
    seed: 38025,
    profiles: {
      'self:1': {
        rotationSlots: ['Heal', 'Power Slash'],
        targetType: 'st_low',
        supportTargetRule: 'first_legal'
      }
    },
    defaultProfile: { rotationSlots: ['Slash'], targetType: 'st_low' }
  });
  const r380EngineCapturedRuns = [];
  const r380EngineOriginalComparison = runner.runCounterfactualActionComparison;
  let r380EngineEnvelope;
  let r380EngineEvaluation;
  try {
    runner.runCounterfactualActionComparison = function captureR380EngineComparison(args) {
      const comparison = r380EngineOriginalComparison(args);
      r380EngineCapturedRuns.push({
        scenarioId: args.scenarios[0].scenarioId,
        policyId: args.opponentPolicyId,
        comparison
      });
      return comparison;
    };
    r380EngineEnvelope = Ensemble.runOpponentPolicyEnsembleWithCandidateSetBinding({
      worlds: r380EngineScenarios.map((scenario, index) => ({
        worldId: index === 0 ? 'r380-engine-world-standard' : 'r380-engine-world-alternate-health',
        scenario,
        evidenceClass: 'simulator_assumption',
        evidenceRef: 'fixture://r380-engine-world-' + String(index + 1),
        evidenceSha256: r380EngineDigest(index === 0 ? 'c' : 'd')
      })),
      opponentPolicies: [r380EnginePolicy, r380EngineFirstLegalControl],
      legalActionsProvider: r380EngineLegalActionsProvider,
      verifiedRootLegalActions: r380EngineRootCandidates,
      verifiedRootCandidateSetSha256: r380EngineDecisionPointIdentity.candidateSetSha256,
      legalActionProviderIdentity: r380EngineLegalProviderIdentity,
      beliefProviderIdentity: r380EngineBeliefProviderIdentity,
      decisionPointIdentity: r380EngineDecisionPointIdentity,
      worldInventory: { complete: false },
      continuationPolicy: 'material_baseline',
      horizonPlies: 32,
      maxCandidates: 5,
      maxCells: 4,
      maxTotalBranches: 20
    });
    r380EngineEvaluation = r380EngineEnvelope.output;
  } finally {
    runner.runCounterfactualActionComparison = r380EngineOriginalComparison;
  }

  assert.deepEqual(r380EngineEvaluation.evaluation.coverage, {
    expectedCellCount: 4,
    completedCellCount: 4,
    missingCellKeys: [],
    gridComplete: true
  }, 'R380 Engine world-policy grid must execute every cell: '
    + JSON.stringify(r380EngineEvaluation.diagnostics.cells));
  assert.equal(r380EngineCapturedRuns.length, 4);
  assert.ok(r380EngineEvaluation.evaluation.worldCells.every(cell =>
    cell.candidateOutcomes.length === 5
      && cell.candidateOutcomes.every(row => row.complete === true && row.terminal === true)
  ), 'R380 Engine response cells must preserve the same five verified own candidates');

  const r380EngineRunsByCell = new Map(r380EngineCapturedRuns.map(run =>
    [run.scenarioId + '|' + run.policyId, run]));
  let r380EngineObservedPolicyDifference = false;
  for (const cell of r380EngineEvaluation.evaluation.worldCells) {
    const scenarioIndex = cell.worldId === 'r380-engine-world-standard' ? 0 : 1;
    const scenario = r380EngineScenarios[scenarioIndex];
    const run = r380EngineRunsByCell.get(
      scenario.scenarioId + '|' + cell.opponentPolicyIdentity.id
    );
    assert.ok(run, 'each R380 Engine cell must retain the underlying R173 comparison');
    const comparison = run.comparison;
    assert.equal(comparison.metadata.syntheticOnly, true);
    assert.equal(comparison.traces.length, 5);
    assert.equal(comparison.decisions.length, 1);
    assert.deepEqual(
      comparison.decisions[0].rootLegalActions.map(action => runner.counterfactualActionExecutionKey(action)),
      r380EngineRootCandidates.map(action => runner.counterfactualActionExecutionKey(action)),
      'the exact same five verified root candidates must be preserved across worlds and policies'
    );

    for (const trace of comparison.traces) {
      const events = trace.events;
      const healEvent = events.find(event => event.type === 'native_action'
        && event.actorId === R380_ENGINE_HEALER_ID && event.skill === 'Heal');
      assert.ok(healEvent, 'the Cleric R376/R380 response policy must execute native Heal through R173');
      const healerBefore = healEvent.stateBeforeSnapshot
        .find(unit => String(unit.id) === R380_ENGINE_HEALER_ID);
      const livingSameSide = healEvent.stateBeforeSnapshot.filter(unit =>
        unit.slotVacant !== true && String(unit.side) === String(healerBefore.side)
        && unit.alive === true && Number(unit.hp) > 0);
      const lowestFraction = livingSameSide.slice().sort((left, right) =>
        Number(left.hp) / Number(left.maxHP) - Number(right.hp) / Number(right.maxHP)
        || Number(left.position) - Number(right.position)
        || String(left.id).localeCompare(String(right.id)))[0];
      const firstLegal = livingSameSide.slice().sort((left, right) =>
        Number(left.hp) - Number(right.hp)
        || Number(left.position) - Number(right.position)
        || String(left.id).localeCompare(String(right.id)))[0];
      const expectedRecipient = cell.opponentPolicyIdentity.id === r380EnginePolicy.id
        ? lowestFraction : firstLegal;
      assert.equal(healEvent.targetId, String(expectedRecipient.id),
        'the response target must follow its named R380 public-health or R376 first-legal policy');
      assert.equal(healEvent.targetStateBefore.id, healEvent.targetId);
      assert.equal(healEvent.targetStateAfter.id, healEvent.targetId);
      assert.equal(healEvent.targetStateAfter.alive, true);
      assert.equal(healEvent.tokenTransition.cost, 5);
      assert.equal(healEvent.tokenTransition.afterCost, healEvent.tokenTransition.before - 5);
      const expectedHealAmount = Math.round(
        healEvent.targetStateBefore.maxHP * r380EngineSkillRules.getSkill('Heal').healRate
      );
      assert.equal(healEvent.targetStateAfter.hp - healEvent.targetStateBefore.hp, expectedHealAmount);
      const nextClericTurn = events.find((event, index) =>
        index > events.indexOf(healEvent) && event.actorId === R380_ENGINE_HEALER_ID
          && ['attack_action', 'native_action'].includes(event.type));
      assert.ok(nextClericTurn, 'the native Heal response must continue the Cleric rotation');
      assert.equal(nextClericTurn.type, 'attack_action');
      assert.equal(nextClericTurn.skill, 'Power Slash');
      if (String(lowestFraction.id) !== String(firstLegal.id)
          && cell.opponentPolicyIdentity.id === r380EnginePolicy.id) {
        r380EngineObservedPolicyDifference = true;
      }
    }
  }
  assert.equal(r380EngineObservedPolicyDifference, true,
    'the R380 rollout must diverge from first_legal when public health fraction differs from provider order');

  // Exercise the maintained R824 -> R558 boundary with real Engine output:
  // cells, terminal digests, receipts and the planner utility identity all
  // come from runOpponentPolicyEnsembleWithCandidateSetBinding above. Only
  // the independent reference scorer and outer planner summary are test
  // adapters; no producer identity or cell is hand-authored.
  assert.equal(
    r380EngineEvaluation.diagnostics.utilityEvaluatorIdentity.sourceSha256,
    runner.terminalUtilityEvaluatorSourceSha256
  );
  assert.equal(
    r380EngineEvaluation.diagnostics.utilityEvaluatorIdentity.configSha256,
    runner.hashJson(runner.TERMINAL_UTILITY_SCALE)
  );
  assert.match(
    r380EngineEvaluation.diagnostics.utilityEvaluatorIdentity.sourceSha256,
    /^[a-f0-9]{64}$/
  );
  const terminalStateSourceModule = global.__require('src/core/terminal_state.js');
  const expectedTerminalSourceDescriptor = terminalStateSourceModule.TERMINAL_STATE_EVALUATOR_SOURCE
    || Object.freeze({
      schema: 'veyra.core.terminal_state_evaluator_source.predicate_only_legacy.v1',
      evaluateTerminalState: terminalStateSourceModule.evaluateTerminalState.toString()
    });
  assert.deepEqual(runner.terminalStateEvaluatorSourceDescriptor,
    expectedTerminalSourceDescriptor,
    'R173 must bind the exact maintained terminal-state source descriptor');
  assert.deepEqual(runner.terminalUtilityEvaluatorSourceDescriptor.terminalPredicateEvaluatorSource,
    expectedTerminalSourceDescriptor,
    'terminal helper identity must be included inside the R173 utility source digest');
  assert.equal(runner.terminalUtilityEvaluatorSourceSha256,
    runner.hashJson(runner.terminalUtilityEvaluatorSourceDescriptor),
    'the published R173 utility digest must hash its complete source descriptor');
  if (terminalStateSourceModule.TERMINAL_STATE_EVALUATOR_SOURCE) {
    for (const field of ['terminalInputError', 'readTerminalOwnData',
      'snapshotTerminalCombatants', 'evaluateTerminalState']) {
      assert.equal(typeof expectedTerminalSourceDescriptor[field], 'string');
      assert.ok(expectedTerminalSourceDescriptor[field].length > 0);
    }
    assert.ok(expectedTerminalSourceDescriptor.evaluateTerminalState.includes('readTerminalOwnData'));
    assert.ok(expectedTerminalSourceDescriptor.snapshotTerminalCombatants.includes('readTerminalOwnData'));
  }
  const changedTerminalHelperSource = {
    ...expectedTerminalSourceDescriptor,
    snapshotTerminalCombatants: expectedTerminalSourceDescriptor.snapshotTerminalCombatants
      + '\\n// helper-only source change'
  };
  const changedTerminalUtilityDescriptor = {
    ...runner.terminalUtilityEvaluatorSourceDescriptor,
    terminalPredicateEvaluatorSource: changedTerminalHelperSource
  };
  assert.notEqual(runner.hashJson(changedTerminalUtilityDescriptor),
    runner.terminalUtilityEvaluatorSourceSha256,
    'a helper-only terminal implementation change must invalidate the R173 utility source identity');
  assert.equal(runner.mapKnownTerminalOutcomeToUtility({
    outcomeKnown: true, winnerSide: 'ally', draw: false
  }, 'ally'), runner.TERMINAL_UTILITY_SCALE.win);
  assert.equal(runner.mapKnownTerminalOutcomeToUtility({
    outcomeKnown: true, winnerSide: 'enemy', draw: false
  }, 'ally'), runner.TERMINAL_UTILITY_SCALE.loss);
  assert.equal(runner.mapKnownTerminalOutcomeToUtility({
    outcomeKnown: true, winnerSide: 'draw', draw: true
  }, 'ally'), runner.TERMINAL_UTILITY_SCALE.confirmedDraw);
  assert.equal(runner.mapKnownTerminalOutcomeToUtility({
    outcomeKnown: false, winnerSide: null, draw: null
  }, 'ally'), null);
  assert.throws(() => runner.mapKnownTerminalOutcomeToUtility({
    outcomeKnown: true, winnerSide: 'draw', draw: false
  }, 'ally'), /consistent known win\/loss\/draw tuple/);
  const r380IssuedReceipts = r380EngineEvaluation.evaluation.worldCells.flatMap(cell =>
    cell.candidateOutcomes.map(row => row.continuationReceipt).filter(Boolean));
  assert.ok(r380IssuedReceipts.length > 0,
    'the real Engine fixture must issue continuation receipts for identity propagation coverage');
  assert.ok(r380EngineEvaluation.evaluation.worldCells.every(cell =>
    cell.utilityEvaluatorIdentity.sourceSha256
      === r380EngineEvaluation.diagnostics.utilityEvaluatorIdentity.sourceSha256
      && cell.candidateOutcomes.every(row => row.continuationReceipt === null
        || row.continuationReceipt.utilityEvaluatorIdentity.sourceSha256
          === r380EngineEvaluation.diagnostics.utilityEvaluatorIdentity.sourceSha256)
  ), 'the genuine utility implementation identity must survive cells and every issued simulator continuation receipt');
  assert.ok(r380IssuedReceipts.every(receipt =>
    receipt.utilityEvaluatorIdentity.sourceSha256
      === r380EngineEvaluation.diagnostics.utilityEvaluatorIdentity.sourceSha256));

  const r380ReferenceScale = Object.freeze({ loss: -1, confirmedDraw: 0, win: 1 });
  function r380ReferenceUtilityFromTrace(trace, perspectiveSide) {
    const terminal = trace.events.slice().reverse().find(event => event.type === 'terminal');
    if (!terminal || terminal.outcomeKnown !== true) {
      throw new Error('independent R380 test reference requires a known terminal event');
    }
    if (terminal.draw === true || terminal.winnerSide === 'draw') {
      return r380ReferenceScale.confirmedDraw;
    }
    return terminal.winnerSide === perspectiveSide
      ? r380ReferenceScale.win : r380ReferenceScale.loss;
  }
  const r380ReferenceIdentity = {
    id: 'r380-independent-terminal-trace-reference',
    version: '1.0.0',
    configSha256: runner.hashJson(r380ReferenceScale),
    sourceSha256: runner.hashJson(r380ReferenceUtilityFromTrace.toString())
  };
  assert.notEqual(r380ReferenceIdentity.sourceSha256,
    r380EngineEvaluation.diagnostics.utilityEvaluatorIdentity.sourceSha256,
    'the reference evaluator must have an independently hashed implementation');

  const r380Evaluation = r380EngineEvaluation.evaluation;
  const r380PlannerIdentity = r380EngineEvaluation.diagnostics.utilityEvaluatorIdentity;
  const r380CandidateCount = r380Evaluation.decisionPoint.candidateCount;
  const r380QualityAggregates = Array.from({ length: r380CandidateCount }, (_, candidateIndex) => ({
    candidateHandle: 'candidate:' + candidateIndex,
    candidateIndex,
    worstCaseUtility: Infinity,
    bestCaseUtility: -Infinity,
    worstCaseRegret: -Infinity,
    rankRange: { best: Infinity, worst: -Infinity }
  }));
  const r380ReferenceCells = [];
  const r380ComparisonRunsByCell = new Map(r380EngineCapturedRuns.map(run =>
    [run.scenarioId + '|' + run.policyId, run]));
  for (const cell of r380Evaluation.worldCells) {
    const utilities = cell.candidateOutcomes.map(row => row.utility);
    const bestUtility = Math.max(...utilities);
    const ranks = utilities.map(value => 1 + utilities.filter(other => other > value).length);
    for (let candidateIndex = 0; candidateIndex < r380CandidateCount; candidateIndex += 1) {
      const aggregate = r380QualityAggregates[candidateIndex];
      aggregate.worstCaseUtility = Math.min(aggregate.worstCaseUtility, utilities[candidateIndex]);
      aggregate.bestCaseUtility = Math.max(aggregate.bestCaseUtility, utilities[candidateIndex]);
      aggregate.worstCaseRegret = Math.max(aggregate.worstCaseRegret,
        bestUtility - utilities[candidateIndex]);
      aggregate.rankRange.best = Math.min(aggregate.rankRange.best, ranks[candidateIndex]);
      aggregate.rankRange.worst = Math.max(aggregate.rankRange.worst, ranks[candidateIndex]);
    }
    const scenarioIndex = cell.worldId === 'r380-engine-world-standard' ? 0 : 1;
    const scenario = r380EngineScenarios[scenarioIndex];
    const run = r380ComparisonRunsByCell.get(scenario.scenarioId + '|' + cell.opponentPolicyIdentity.id);
    assert.ok(run, 'every real R824 output cell must have its original R173 trace set');
    const candidateReferences = cell.candidateOutcomes.map((outcome, candidateIndex) => {
      const trace = run.comparison.traces[candidateIndex];
      const utility = r380ReferenceUtilityFromTrace(trace, r380Evaluation.decisionPoint.side);
      const finalAllies = trace.finalState.filter(unit => unit.side === 'ally'
        && unit.slotVacant !== true);
      const defeatedAllies = finalAllies.filter(unit => unit.alive !== true || Number(unit.hp) <= 0).length;
      return {
        candidateHandle: outcome.candidateHandle,
        utility,
        finalStateSha256: outcome.finalStateSha256,
        trajectorySha256: outcome.trajectorySha256,
        tacticalRiskScore: finalAllies.length === 0 ? 0 : defeatedAllies / finalAllies.length,
        criticalFailure: utility === r380ReferenceScale.loss
      };
    });
    r380ReferenceCells.push({
      worldId: cell.worldId,
      worldStateSha256: cell.worldStateSha256,
      evidenceClass: cell.evidenceClass,
      evidenceRef: cell.evidenceRef,
      evidenceSha256: cell.evidenceSha256,
      knownnessSha256: cell.knownnessSha256,
      beliefProviderIdentity: cell.beliefProviderIdentity,
      decisionCursor: cell.decisionCursor,
      opponentPolicyIdentity: cell.opponentPolicyIdentity,
      simulatorIdentity: cell.simulatorIdentity,
      referenceEvaluatorIdentity: r380ReferenceIdentity,
      horizonPlies: cell.horizonPlies,
      candidateReferences
    });
  }
  r380QualityAggregates.sort((left, right) =>
    right.worstCaseUtility - left.worstCaseUtility
    || left.worstCaseRegret - right.worstCaseRegret
    || left.rankRange.worst - right.rankRange.worst
    || left.candidateIndex - right.candidateIndex);
  const r380First = r380QualityAggregates[0];
  const r380Second = r380QualityAggregates[1];
  const r380UniqueLeader = !r380Second
    || r380First.worstCaseUtility !== r380Second.worstCaseUtility
    || r380First.worstCaseRegret !== r380Second.worstCaseRegret
    || r380First.rankRange.worst !== r380Second.rankRange.worst;
  const r380ChosenHandle = r380UniqueLeader ? r380First.candidateHandle : null;
  const r380DecisionPoint = r380Evaluation.decisionPoint;
  const r380MultiWorldEvaluation = r380Evaluation; // exact maintained R824 v3 producer envelope
  const r380PlannerResult = {
    decisionPointIdentity: r380DecisionPoint,
    multiWorldPlanner: {
      schema: MultiWorldQuality.PLANNER_SCHEMA,
      chosenCandidateHandle: r380ChosenHandle,
      aggregation: 'maximin_utility_then_worst_case_regret_then_worst_case_rank_over_enumerated_cells',
      probabilitiesAssigned: false,
      worldInventoryComplete: false,
      stateWorldCount: new Set(r380Evaluation.worldCells.map(cell => cell.worldId)).size,
      opponentPolicyCount: new Set(r380Evaluation.worldCells.map(cell => cell.opponentPolicyIdentity.id)).size,
      completedCellCount: r380Evaluation.coverage.completedCellCount,
      expectedCellCount: r380Evaluation.coverage.expectedCellCount,
      candidateOutcomeCount: r380Evaluation.worldCells.reduce((sum, cell) =>
        sum + cell.candidateOutcomes.length, 0),
      gridComplete: r380Evaluation.coverage.gridComplete,
      missingCellKeys: r380Evaluation.coverage.missingCellKeys,
      horizonPlies: r380Evaluation.worldCells[0].horizonPlies,
      beliefProviderIdentity: r380Evaluation.worldCells[0].beliefProviderIdentity,
      simulatorIdentity: r380Evaluation.worldCells[0].simulatorIdentity,
      utilityEvaluatorIdentity: r380PlannerIdentity,
      recommendation: {
        status: r380UniqueLeader
          ? 'conditional_robust_candidate_over_enumerated_cells' : 'withheld_robust_tie',
        candidateHandle: r380ChosenHandle,
        liveSubmissionAuthorized: false,
        qualification: 'research_consumer_unqualified'
      }
    },
    reports: r380QualityAggregates.map(aggregate => ({
      action: r380EngineRootCandidates[aggregate.candidateIndex],
      decisionScore: aggregate.worstCaseUtility,
      multiWorld: aggregate
    })),
    chosenAction: r380ChosenHandle === null
      ? null : r380EngineRootCandidates[r380First.candidateIndex]
  };
  function r380BaselineScore(candidateIndex, candidateCount) {
    return candidateCount - candidateIndex;
  }
  function r380AblationScore(utility, candidateIndex) {
    return utility - candidateIndex * 0.01;
  }
  const r380BaselineIdentity = {
    id: 'r380-one-ply-reference-blind-baseline',
    version: '1.0.0',
    configSha256: runner.hashJson({ method: 'reverse_candidate_order_score' }),
    sourceSha256: runner.hashJson(r380BaselineScore.toString())
  };
  const r380AblationIdentity = {
    id: 'r380-terminal-utility-feature-ablation',
    version: '1.0.0',
    configSha256: runner.hashJson({ removed: ['terminal_outcome_utility_feature'] }),
    sourceSha256: runner.hashJson(r380AblationScore.toString())
  };
  const r380ComparisonEvaluations = [
    {
      schema: MultiWorldQuality.COMPARISON_SCHEMA,
      kind: 'baseline',
      id: r380BaselineIdentity.id,
      evaluatorIdentity: r380BaselineIdentity,
      ablationOf: null,
      removedFeatureGroups: [],
      decisionPoint: r380DecisionPoint,
      worldCells: r380Evaluation.worldCells.map(cell => ({
        worldId: cell.worldId,
        worldStateSha256: cell.worldStateSha256,
        evidenceClass: cell.evidenceClass,
        evidenceRef: cell.evidenceRef,
        evidenceSha256: cell.evidenceSha256,
        knownnessSha256: cell.knownnessSha256,
        beliefProviderIdentity: cell.beliefProviderIdentity,
        decisionCursor: cell.decisionCursor,
        opponentPolicyIdentity: cell.opponentPolicyIdentity,
        simulatorIdentity: cell.simulatorIdentity,
        horizonPlies: 1,
        candidateScores: cell.candidateOutcomes.map((outcome, candidateIndex) => ({
          candidateHandle: outcome.candidateHandle,
          score: r380BaselineScore(candidateIndex, r380CandidateCount)
        }))
      }))
    },
    {
      schema: MultiWorldQuality.COMPARISON_SCHEMA,
      kind: 'ablation',
      id: r380AblationIdentity.id,
      evaluatorIdentity: r380AblationIdentity,
      ablationOf: r380PlannerIdentity,
      removedFeatureGroups: ['terminal_outcome_utility_feature'],
      decisionPoint: r380DecisionPoint,
      worldCells: r380Evaluation.worldCells.map(cell => ({
        worldId: cell.worldId,
        worldStateSha256: cell.worldStateSha256,
        evidenceClass: cell.evidenceClass,
        evidenceRef: cell.evidenceRef,
        evidenceSha256: cell.evidenceSha256,
        knownnessSha256: cell.knownnessSha256,
        beliefProviderIdentity: cell.beliefProviderIdentity,
        decisionCursor: cell.decisionCursor,
        opponentPolicyIdentity: cell.opponentPolicyIdentity,
        simulatorIdentity: cell.simulatorIdentity,
        horizonPlies: cell.horizonPlies,
        candidateScores: cell.candidateOutcomes.map((outcome, candidateIndex) => ({
          candidateHandle: outcome.candidateHandle,
          score: r380AblationScore(outcome.utility, candidateIndex),
          finalStateSha256: outcome.finalStateSha256,
          trajectorySha256: outcome.trajectorySha256
        }))
      }))
    }
  ];
  const r380QualityResult = MultiWorldQuality.evaluateStrategicMultiWorldQuality({
    plannerResult: r380PlannerResult,
    multiWorldEvaluation: r380MultiWorldEvaluation,
    referenceEvaluation: {
      schema: MultiWorldQuality.REFERENCE_SCHEMA,
      decisionPoint: r380DecisionPoint,
      coverage: r380Evaluation.coverage,
      referenceEvaluatorIdentity: r380ReferenceIdentity,
      worldCells: r380ReferenceCells
    },
    comparisonEvaluations: r380ComparisonEvaluations,
    k: 3
  });
  assert.equal(r380QualityResult.status, 'complete_conditional_quality_evaluation');
  assert.equal(r380QualityResult.evidenceClass, 'synthetic_contract_fixture');
  assert.equal(r380QualityResult.planner.utilityEvaluatorIdentity.sourceSha256,
    r380PlannerIdentity.sourceSha256);
  assert.equal(r380QualityResult.independentReferenceEvaluatorIdentity.sourceSha256,
    r380ReferenceIdentity.sourceSha256);
  assert.ok([
    'evaluated',
    'reference_robust_tie',
    'evaluated_choice_withheld'
  ].includes(r380QualityResult.robustChoiceAssessment.status));
  assert.equal(r380QualityResult.planner.utilityEvaluatorIdentity.sourceSha256,
    r380EngineEvaluation.diagnostics.utilityEvaluatorIdentity.sourceSha256,
    'R558 quality must consume the exact utility source identity emitted by the maintained R824 producer');



assert.equal(typeof Ensemble.isSimulatorCreatedContinuationReceipt, 'function',
  'the maintained R824 module exposes only the public receipt-authenticity verifier');
assert.equal(typeof Ensemble.validateSimulatorCreatedContinuationReceipt, 'function',
  'receipt integrity is validated by the same module that privately issues continuation receipts');
assert.equal(typeof StrategicPolicy.createCandidateContinuationReceiptIssuer, 'undefined');
assert.equal(typeof StrategicPolicy.assertSimulatorCreatedContinuationReceipt, 'undefined');
const WprInference = global.__require('src/strategy/wpr_model_inference.js');
assert.equal(typeof WprInference.createCandidateContinuationReceiptIssuer, 'undefined');
const forgedContinuationReceipt = {
  schema: Ensemble.CONTINUATION_RECEIPT_SCHEMA,
  receiptSha256: 'a'.repeat(64)
};
assert.equal(Ensemble.isSimulatorCreatedContinuationReceipt(forgedContinuationReceipt), false,
  'a structurally plausible receipt cannot forge the module-private simulator receipt capability');
assert.throws(
  () => Ensemble.validateSimulatorCreatedContinuationReceipt(forgedContinuationReceipt),
  error => error?.code === 'R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED',
  'the maintained R824 verifier must reject receipt-shaped objects not issued by its private producer'
);
const DIGEST = value => String(value).repeat(64);
const decisionPointIdentity = {
  schema: Ensemble.DECISION_POINT_SCHEMA,
  actorId: 'controlled-actor',
  side: 'ally',
  decisionCursor: {
    turnNo: 7,
    actionIndex: 2,
    eventOrder: 19
  },
  rootStateSha256: DIGEST('a'),
  candidateSetSha256: DIGEST('b'),
  candidateCount: 2
};
function makeUnit(id, side, hp, position) {
  const unit = api.effects.makeCombatant({
    id,
    side,
    class: 'Warrior',
    position,
    hp,
    maxHP: 100,
    shield: 0,
    tokens: 100,
    tokensMax: 100,
    advancedResourceName: 'Rage',
    resource: 0,
    resourceMax: 100,
    critChance: 0,
    critMultiplier: 1,
    retaliationCritChance: 0,
    retaliationCritMultiplier: 1,
    evadeChance: 0,
    attackCore: 1000,
    attackEquipment: 0,
    petAttackContribution: 0,
    armorPenBuff: 0,
    defenseCore: 5,
    defenseEquipment: 0,
    petDefenseContribution: 0,
    petDefenseRaw: 0
  });
  unit.position = position;
  return unit;
}

function makeScenario(scenarioId, marker) {
  return {
    scenarioId,
    sourceMatchId: `synthetic-${scenarioId}`,
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 300,
    scenarioStartedAtMs: 110,
    randomSeed: 821 + marker,
    initialActorId: 'controlled-actor',
    initiativeOrder: ['controlled-actor', 'enemy-actor', 'enemy-actor-2'],
    syntheticOnly: true,
    initialState: [
      makeUnit('controlled-actor', 'ally', 100, 1),
      makeUnit('enemy-actor', 'enemy', 100 - marker, 1),
      makeUnit('enemy-actor-2', 'enemy', 100, 2)
    ]
  };
}
const worlds = [{
  worldId: 'world-a',
  scenario: makeScenario('scenario-a',
  0),
  evidenceClass: 'simulator_assumption',
  evidenceRef: 'fixture://world-a',
  evidenceSha256: DIGEST('c')
},
{
  worldId: 'world-b',
  scenario: makeScenario('scenario-b',
  10),
  evidenceClass: 'simulator_assumption',
  evidenceRef: 'fixture://world-b',
  evidenceSha256: DIGEST('d')
}];
const beliefProviderIdentity = {
  id: 'r824-test-belief-provider',
  version: '1',
  configSha256: DIGEST('e'),
  sourceSha256: DIGEST('f')
};
const legalActionProviderIdentity = {
  id: 'r824-test-own-candidates',
  version: '1',
  configSha256: DIGEST('1')
};
const rootActions = [{
  actionId: 'controlled:slash',
  actorId: 'controlled-actor',
  skill: 'Slash',
  kind: 'atk',
  targetId: 'enemy-actor',
  legalityEvidence: {
    schema: 'veyra.r824.test_legal_action_evidence.v1',
    evidenceClass: 'synthetic_test_only',
    providerId: 'r824-test-own-candidates',
    sourceRef: 'candidate-0'
  },
  tokenTransitionEvidence: {
    schema: 'veyra.r824.test_token_transition_evidence.v1',
    evidenceClass: 'synthetic_test_only',
    before: { tokens: 3 },
    after: { tokens: 2 }
  },
},
{
  actionId: 'controlled:slash-secondary',
  actorId: 'controlled-actor',
  skill: 'Slash',
  kind: 'atk',
  targetId: 'enemy-actor-2',
  legalityEvidence: {
    schema: 'veyra.r824.test_legal_action_evidence.v1',
    evidenceClass: 'synthetic_test_only',
    providerId: 'r824-test-own-candidates',
    sourceRef: 'candidate-1'
  },
  tokenTransitionEvidence: {
    schema: 'veyra.r824.test_token_transition_evidence.v1',
    evidenceClass: 'synthetic_test_only',
    before: { tokens: 3 },
    after: { tokens: 2 }
  },
}];
decisionPointIdentity.candidateSetSha256 = runner.hashJson(rootActions);
const continuationActions = rootActions.map(action => {
  const projected = structuredClone(action);
  delete projected.tokenTransitionEvidence;
  return projected;
});
function testLegalActionsProvider(roster, actorId) {
  const actor = roster.find(unit => String(unit.id) === String(actorId));
  if (!actor) throw new Error('unit test continuation provider received an unknown actor');
  const eligibleTargetIds = roster.filter(unit =>
    unit.slotVacant !== true && unit.side !== actor.side
      && unit.alive === true && unit.hp > 0
  ).map(unit => String(unit.id)).sort();
  const eligible = new Set(eligibleTargetIds);
  const excludedUnits = roster.filter(unit => !eligible.has(String(unit.id))).map(unit => ({
    unitId: String(unit.id),
    reason: unit.side === actor.side ? 'same_side_not_attackable' : 'defeated_target',
    evidence: 'synthetic unit-test continuation fixture'
  }));
  const declaredSkillNames = runner.listCatalogAttackSkills(actor.class);
  const declaredNativeActionNames = runner.listCatalogNativeActionSkills(actor.class);
  const skillNames = [...new Set(rootActions.map(action => action.skill))].sort();
  const excludedSkills = declaredSkillNames.filter(name => !skillNames.includes(name)).map(skillName => ({
    skillName, reason: 'not_in_unit_test_loadout',
    evidence: 'synthetic unit-test continuation fixture'
  }));
  const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
    skillName, reason: 'not_in_unit_test_loadout',
    evidence: 'synthetic unit-test continuation fixture'
  }));
  return {
    complete: true,
    evidence: 'synthetic unit-test continuation fixture',
    coverage: {
      evaluatedUnitIds: roster.map(unit => String(unit.id)),
      eligibleTargetIds,
      excludedUnits,
      declaredSkillNames,
      skillNames,
      excludedSkills,
      unresolvedSkills: [],
      declaredNativeActionNames,
      nativeActionNames: [],
      excludedNativeActions,
      unresolvedNativeActions: [],
      nativeActionTargetCoverage: [],
      actionSetCompleteness: 'complete',
      trainingEligible: false,
      winProbabilityEligible: false,
      fixtureQualification: 'synthetic_test_only'
    },
    actions: continuationActions
  };
}

const opponentActions = [{
  actionId: 'enemy:slash',
  actorId: 'enemy-actor',
  skill: 'Slash',
  kind: 'atk',
  targetId: 'controlled-actor'
},
{
  actionId: 'enemy:guard',
  actorId: 'enemy-actor',
  skill: 'Shield Bash',
  kind: 'atk',
  targetId: 'controlled-actor'
}];
const actorObservableInput = {
  observation: {
    perspective: {
      actorRef: 'self:1'
    },
    units: [{
      ref: 'self:1',
      side: 'self',
      public: {
      }
    }]
  },
  candidates: [{
    handle: 'candidate:0'
  },
  {
    handle: 'candidate:1'
  }]
};
let policyFactoryCalls = 0;
let expectedActorContinuationPolicyIdentity = null;
let actorContinuationPolicyFactoryCalls = 0;
const actorContinuationPolicyIdentity = {
  id: 'r824-test-actor-continuation-policy',
  version: '1',
  configSha256: DIGEST('4')
};
const actorObservableContinuationPolicy = {
  ...actorContinuationPolicyIdentity,
  createPolicy() {
    actorContinuationPolicyFactoryCalls += 1;
    let selections = 0;
    return {
      ...actorContinuationPolicyIdentity,
      selectAction() {
        selections += 1;
        return 'candidate:0';
      },
      snapshotState() {
        return { selections };
      },
      restoreState(snapshot) {
        assert.ok(Number.isSafeInteger(snapshot.selections));
        selections = snapshot.selections;
      }
    };
  }
};
expectedActorContinuationPolicyIdentity = actorContinuationPolicyIdentity;
function makePolicy(id, version, configSha256, selection) {
  let callsSinceSnapshot = 0;
  return {
    id,
    version,
    configSha256,
    selectAction(input) {
      assert.equal(input,
      actorObservableInput);
      assert.equal(callsSinceSnapshot,
      0,
      'each forced-root candidate must begin from the same underlying opponent-policy snapshot');
      callsSinceSnapshot += 1;
      return selection;
    },
    snapshotState() {
      return {
        callsSinceSnapshot
      };
    },
    restoreState(snapshot) {
      assert.ok(Number.isSafeInteger(snapshot.callsSinceSnapshot));
      callsSinceSnapshot = snapshot.callsSinceSnapshot;
    }
  };
}
function descriptor(id, configSha256, selection) {
  return {
    id,
    version: '1',
    configSha256,
    createPolicy() {
      policyFactoryCalls += 1;
      return makePolicy(id,
      '1',
      configSha256,
      selection);
    }
  };
}
const policies = [descriptor('policy-aggressive',
DIGEST('2'),
'candidate:0'),
descriptor('policy-conservative',
DIGEST('3'),
'candidate:1')];
let invocation = 0;
let omitFixtureCell = true;
let continuationReceiptTestMode = null;
const realHashJson = runner.hashJson;
const traceDigestHashCounts = new WeakMap();
const observedTraceDigestInputs = [];
runner.hashJson = value => {
  if (traceDigestHashCounts.has(value)) {
    traceDigestHashCounts.set(value, traceDigestHashCounts.get(value) + 1);
  }
  return realHashJson(value);
};
runner.runCounterfactualActionComparison = args => {
  invocation += 1;
  assert.equal(args.informationMode,
  'full_information_diagnostic');
  assert.equal(args.maxPlies,
  8);
  assert.equal(args.reusePrevalidatedRootDecision, false,
    'this orchestration stub uses the disabled prepared-root mode');
  assert.equal(typeof args.opponentPolicy.snapshotState,
  'function',
  'the R173 selector must forward the underlying stateful policy snapshot hook');
  assert.equal(typeof args.opponentPolicy.restoreState,
  'function',
  'the R173 selector must forward the underlying stateful policy restore hook');
  const policyBaseline = args.opponentPolicy.snapshotState();
  if (args.continuationPolicy === 'actor_observable_policy') {
    assert.ok(expectedActorContinuationPolicyIdentity);
    assert.equal(args.actorObservablePolicyId, expectedActorContinuationPolicyIdentity.id);
    assert.equal(args.actorObservablePolicyVersion, expectedActorContinuationPolicyIdentity.version);
    assert.equal(args.actorObservablePolicyConfigHash, expectedActorContinuationPolicyIdentity.configSha256);
    assert.equal(typeof args.actorObservablePolicy, 'function');
    assert.equal(typeof args.actorObservablePolicy.snapshotState, 'function');
    assert.equal(typeof args.actorObservablePolicy.restoreState, 'function');
    const continuationBaseline = args.actorObservablePolicy.snapshotState();
    for (let candidateIndex = 0; candidateIndex < rootActions.length; candidateIndex += 1) {
      args.actorObservablePolicy.restoreState(continuationBaseline);
      assert.equal(args.actorObservablePolicy({ candidateIndex }), 'candidate:0');
      assert.deepEqual(args.actorObservablePolicy.snapshotState(), { selections: 1 });
    }
    args.actorObservablePolicy.restoreState(continuationBaseline);
    assert.deepEqual(args.actorObservablePolicy.snapshotState(), continuationBaseline);
  }
  const selectedOpponentActions = [];
  for (let candidateIndex = 0; candidateIndex < rootActions.length; candidateIndex += 1) {
    args.opponentPolicy.restoreState(policyBaseline);
    const selected = args.opponentPolicy(opponentActions,
    {
      actorObservableInput
    });
    assert.ok(opponentActions.includes(selected),
    'an opponent policy can only select from its scenario-local legal actions');
    assert.deepEqual(args.opponentPolicy.snapshotState(),
    {
      callsSinceSnapshot: 1
    });
    selectedOpponentActions.push(selected);
  }
  args.opponentPolicy.restoreState(policyBaseline);
  const scenario = args.scenarios[0];
  if (omitFixtureCell && scenario.scenarioId === 'scenario-b' && args.opponentPolicyId === 'policy-aggressive') {
    const error = new Error('deliberately omitted fixture cell');
    error.code = 'R824_TEST_CELL_OMITTED';
    throw error;
  }
  const traces = rootActions.map((action, index) => {
    const rootState = structuredClone(scenario.initialState);
    const afterResponse = rootState.map(unit => String(unit.id) === 'controlled-actor'
      ? { ...unit, alive: true, hp: Math.max(1, unit.hp - 1) }
      : structuredClone(unit));
    const selectedOpponentAction = selectedOpponentActions[index];
    const winnerSide = index === 0 ? 'ally' : 'enemy';
    const finalState = scenario.initialState.map(unit => {
      const winnerAlive = unit.side === winnerSide && unit.hp > 0;
      return { ...unit, alive: winnerAlive, hp: winnerAlive ? Math.max(1, unit.hp - index) : 0 };
    });
    const trace = {
      branchId: scenario.scenarioId + ':forced-root:' + action.actionId,
      scenarioId: scenario.scenarioId,
      finalState,
      events: [
        {
          eventId: 'root:' + action.actionId,
          type: 'attack_action',
          actorId: action.actorId,
          actionId: action.actionId,
          skill: action.skill,
          targetId: action.targetId,
          beforeStateHash: runner.hashJson(rootState),
          stateBeforeSnapshot: rootState
        },
        {
          eventId: 'response:' + selectedOpponentAction.actionId,
          type: 'attack_action',
          actorId: selectedOpponentAction.actorId,
          actionId: selectedOpponentAction.actionId,
          skill: selectedOpponentAction.skill,
          targetId: selectedOpponentAction.targetId,
          beforeStateHash: runner.hashJson(rootState),
          stateBeforeSnapshot: rootState
        },
        {
          eventId: 'continuation:' + action.actionId,
          type: 'attack_action',
          actorId: 'controlled-actor',
          actionId: action.actionId,
          skill: action.skill,
          targetId: action.targetId,
          beforeStateHash: runner.hashJson(afterResponse),
          stateBeforeSnapshot: afterResponse
        },
        {
          eventId: 'terminal:' + action.actionId,
          type: 'terminal',
          reason: 'elimination',
          winnerSide,
          draw: false,
          outcomeKnown: true,
          actionCount: 4 + index,
          finalStateHash: runner.hashJson(finalState)
        }
      ]
    };
    if (continuationReceiptTestMode === 'no_later_same_actor_decision') {
      trace.events = trace.events.filter(event =>
        event.eventId !== 'continuation:' + action.actionId);
    } else if (continuationReceiptTestMode === 'no_intervening_response') {
      trace.events = trace.events.filter(event =>
        event.eventId !== 'response:' + selectedOpponentAction.actionId);
    }
    return trace;
  });
  for (const trace of traces) {
    for (const digestInput of [trace.events, trace.finalState]) {
      traceDigestHashCounts.set(digestInput, 0);
      observedTraceDigestInputs.push(digestInput);
    }
  }
  return {
    decisions: [{
      rootLegalActions: rootActions,
      rankedActions: rootActions.map((action,
      index) => ({
        candidateIndex: index,
        actionKey: runner.counterfactualActionExecutionKey(action),
        executedRootActionId: action.actionId,
        traceIndex: index,
        actionCount: 4 + index,
        terminalUtility: index === 0 ? 0.75: 0.25,
        outcomeKnown: true,
        winnerSide: index === 0 ? 'ally' : 'enemy',
        draw: false
      }))
    }],
    traces,
    preparedRootDecisionReuse: {
      requested: false,
      reusedBranchCount: 0,
      candidateBranchCount: rootActions.length,
      scope: 'test fixture: runner stub does not execute prepared-root reuse'
    }
  };
};
try {
  const bindingEnvelope = Ensemble.runOpponentPolicyEnsembleWithCandidateSetBinding({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    continuationPolicy: 'material_baseline',
    horizonPlies: 8,
    maxCandidates: 2,
    maxCells: 4
  });
  const result = bindingEnvelope.output;
  let worldInventoryGetterCalls = 0;
  const accessorWorldInventory = {};
  Object.defineProperty(accessorWorldInventory, 'complete', {
    enumerable: true,
    get() {
      worldInventoryGetterCalls += 1;
      return false;
    }
  });
  const providerInvocationsBeforeInvalidInventory = invocation;
  assert.throws(() => Ensemble.runOpponentPolicyEnsembleWithCandidateSetBinding({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    worldInventory: accessorWorldInventory,
    continuationPolicy: 'material_baseline',
    horizonPlies: 8,
    maxCandidates: 2,
    maxCells: 4
  }), /worldInventory.complete must be an enumerable own-data property/);
  assert.equal(worldInventoryGetterCalls, 0,
    'normalizing the world-inventory envelope must not invoke caller-owned getters');
  assert.equal(invocation, providerInvocationsBeforeInvalidInventory,
    'invalid inventory descriptors must fail before any rollout work starts');

  let inheritedCompleteGetterCalls = 0;
  const originalCompletePrototypeDescriptor =
    Object.getOwnPropertyDescriptor(Object.prototype, 'complete');
  const proxyWorldInventory = new Proxy({}, {
    ownKeys() {
      Object.defineProperty(Object.prototype, 'complete', {
        configurable: true,
        get() {
          inheritedCompleteGetterCalls += 1;
          return false;
        }
      });
      return ['unexpected'];
    },
    getOwnPropertyDescriptor(_target, key) {
      return key === 'unexpected'
        ? { configurable: true, enumerable: true, writable: true, value: 'ignored' }
        : undefined;
    }
  });
  const providerInvocationsBeforeProxyInventory = invocation;
  try {
    assert.throws(() => Ensemble.runOpponentPolicyEnsembleWithCandidateSetBinding({
      worlds,
      opponentPolicies: policies,
      legalActionsProvider: testLegalActionsProvider,
      verifiedRootLegalActions: rootActions,
      verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
      legalActionProviderIdentity,
      beliefProviderIdentity,
      decisionPointIdentity,
      worldInventory: proxyWorldInventory,
      continuationPolicy: 'material_baseline',
      horizonPlies: 8,
      maxCandidates: 2,
      maxCells: 4
    }), /worldInventory.complete must be an enumerable own-data property/);
  } finally {
    if (originalCompletePrototypeDescriptor) {
      Object.defineProperty(Object.prototype, 'complete', originalCompletePrototypeDescriptor);
    } else {
      delete Object.prototype.complete;
    }
  }
  assert.equal(inheritedCompleteGetterCalls, 0,
    'a Proxy trap that poisons Object.prototype must not turn descriptor lookup into an inherited getter read');
  assert.equal(invocation, providerInvocationsBeforeProxyInventory,
    'Proxy-poisoned inventory input must fail before any rollout work starts');
  assert.equal(bindingEnvelope.schema, Ensemble.CANDIDATE_SET_BINDING_ENVELOPE_SCHEMA);
  assert.equal(bindingEnvelope.receipt.schema, Ensemble.CANDIDATE_SET_BINDING_ENVELOPE_SCHEMA);
  assert.equal(bindingEnvelope.receipt.worldInventorySha256,
    runner.hashJson(result.evaluation.worldInventory),
    'the candidate-binding receipt must commit the producer world-inventory completeness envelope');
  assert.equal(bindingEnvelope.receipt.evaluationCoverageSha256, runner.hashJson({
    coverage: result.evaluation.coverage,
    continuationReceiptCoverage: result.evaluation.continuationReceiptCoverage
  }), 'the candidate-binding receipt must commit both aggregate coverage summaries');
  assert.equal(invocation,
  4);
  assert.equal(policyFactoryCalls,
  4,
  'each world-policy cell receives a fresh stateful policy instance');
  assert.equal(result.evaluation.schema,
  'veyra.strategic_move.multi_world_policy_evaluation.r558.v3');
  assert.equal(result.diagnostics.performance.cellResultCache, undefined,
    'the result cache must not change the default producer output shape');
  assert.ok(result.diagnostics.cells.every(row =>
    !Object.prototype.hasOwnProperty.call(row, 'cacheStatus')),
  'cache-disabled cells must retain the pre-cache diagnostics row shape');
  assert.equal(Object.prototype.hasOwnProperty.call(result.diagnostics.performance.workload, 'cachedCellCount'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(result.diagnostics.performance.workload, 'computedCellCount'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(result.diagnostics.performance.throughput, 'computedCellsPerSecond'), false);
  assert.equal(observedTraceDigestInputs.length,
    result.evaluation.worldCells.length * rootActions.length * 2,
    'every completed candidate branch exposes exactly its event-array and terminal-state digest inputs; cell diagnostics: '
      + JSON.stringify(result.diagnostics.cells));
  assert.ok(observedTraceDigestInputs.every(input => traceDigestHashCounts.get(input) === 1),
    'each branch trajectory and terminal state must be SHA-256 hashed exactly once and reused by receipt and outcome');
  assert.equal(result.evaluation.worldCells.length,
  3);
  assert.deepEqual(result.evaluation.coverage,
  {
    expectedCellCount: 4,
    completedCellCount: 3,
    missingCellKeys: [JSON.stringify(['world-b',
    'policy-aggressive',
    '1',
    DIGEST('2')])],
    gridComplete: false
  });
  assert.ok(result.evaluation.worldCells.every(cell => cell.candidateOutcomes.length === 2));
  const candidateSetBinding = bindingEnvelope.receipt.candidateSetBinding;
  assert.equal(candidateSetBinding.schema, Ensemble.ROOT_CANDIDATE_SET_BINDING_SCHEMA);
  assert.equal(candidateSetBinding.decisionPointSha256, runner.hashJson(decisionPointIdentity));
  assert.equal(candidateSetBinding.candidateSetSha256, runner.hashJson(rootActions));
  assert.equal(candidateSetBinding.candidateCount, rootActions.length);
  assert.equal(candidateSetBinding.orderedCandidateExecutionIdentitySha256s.length, rootActions.length);
  assert.equal(candidateSetBinding.bindingSha256,
    runner.hashJson({
      schema: candidateSetBinding.schema,
      decisionPointSha256: candidateSetBinding.decisionPointSha256,
      candidateSetSha256: candidateSetBinding.candidateSetSha256,
      candidateCount: candidateSetBinding.candidateCount,
      orderedCandidateExecutionIdentitySha256s: candidateSetBinding.orderedCandidateExecutionIdentitySha256s
    }));
  assert.deepEqual(Object.keys(result.evaluation).sort(), [
    'schema', 'decisionPoint', 'worldInventory', 'coverage',
    'continuationReceiptCoverage', 'worldCells'
  ].sort(), 'opt-in candidate identity must not add keys to the exact R558 v3 evaluation envelope');
  const v3CellKeys = [
    'worldId', 'worldStateSha256', 'knownnessSha256', 'evidenceClass',
    'evidenceRef', 'evidenceSha256', 'beliefProviderIdentity', 'decisionCursor',
    'opponentPolicyIdentity', 'simulatorIdentity', 'utilityEvaluatorIdentity',
    'horizonPlies', 'candidateOutcomes'
  ].sort();
  const v3OutcomeKeys = [
    'candidateHandle', 'utility', 'complete', 'completedPlies', 'terminal',
    'finalStateSha256', 'trajectorySha256', 'terminalOutcome', 'continuationReceipt',
    'continuationReceiptStatus', 'continuationReceiptUnavailableReason'
  ].sort();
  assert.ok(result.evaluation.worldCells.every(cell =>
    JSON.stringify(Object.keys(cell).sort()) === JSON.stringify(v3CellKeys)
      && cell.candidateOutcomes.every(row =>
        JSON.stringify(Object.keys(row).sort()) === JSON.stringify(v3OutcomeKeys))
  ), 'v3 cells and candidate-outcome rows must keep their exact-key contract');
  assert.ok(result.evaluation.worldCells.every(cell => cell.candidateOutcomes.length === rootActions.length));
  assert.equal(bindingEnvelope.receipt.cells.length, result.evaluation.worldCells.length);
  assert.ok(bindingEnvelope.receipt.cells.every((cell, cellIndex) =>
    cell.candidateSetBindingSha256 === candidateSetBinding.bindingSha256
      && cell.worldId === result.evaluation.worldCells[cellIndex].worldId
      && cell.cellSha256 === runner.hashJson(result.evaluation.worldCells[cellIndex])
      && cell.candidateRows.length === rootActions.length
      && cell.candidateRows.every((row, index) =>
        row.candidateIndex === index
          && row.candidateHandle === result.evaluation.worldCells[cellIndex].candidateOutcomes[index].candidateHandle
          && row.candidateExecutionIdentitySha256
            === candidateSetBinding.orderedCandidateExecutionIdentitySha256s[index]
          && row.candidateOutcomeSha256
            === runner.hashJson(result.evaluation.worldCells[cellIndex].candidateOutcomes[index])
      )
  ), 'the separately versioned binding receipt must map every v3 cell row to the exact ordered root identity');
  assert.strictEqual(Ensemble.validateCandidateSetBindingEnvelope(bindingEnvelope, {
    verifiedRootLegalActions: rootActions,
    decisionPointIdentity
  }), candidateSetBinding,
  'the binding validator must recompute the exact ordered identities from caller-supplied verified actions');
  const reorderedCellBindingEnvelope = {
    ...bindingEnvelope,
    output: {
      ...bindingEnvelope.output,
      evaluation: {
        ...result.evaluation,
        worldCells: result.evaluation.worldCells.map((cell, index) => index === 0
          ? { ...cell, candidateOutcomes: cell.candidateOutcomes.slice().reverse() } : cell)
      }
    }
  };
  assert.throws(
    () => Ensemble.validateCandidateSetBindingEnvelope(reorderedCellBindingEnvelope, {
      verifiedRootLegalActions: rootActions, decisionPointIdentity
    }),
    error => error?.code === 'R824_CANDIDATE_SET_BINDING_MISMATCH',
    'the opt-in receipt validator must reject reordered v3 candidate rows'
  );
  const substitutedCellBindingEnvelope = {
    ...bindingEnvelope,
    output: {
      ...bindingEnvelope.output,
      evaluation: {
        ...result.evaluation,
        worldCells: result.evaluation.worldCells.map((cell, index) => index === 0 ? {
          ...cell,
          candidateOutcomes: cell.candidateOutcomes.map((row, rowIndex) => rowIndex === 0
            ? { ...row, candidateHandle: 'candidate:substituted' } : row)
        } : cell)
      }
    }
  };
  assert.throws(
    () => Ensemble.validateCandidateSetBindingEnvelope(substitutedCellBindingEnvelope, {
      verifiedRootLegalActions: rootActions, decisionPointIdentity
    }),
    error => error?.code === 'R824_CANDIDATE_SET_BINDING_MISMATCH',
    'the opt-in receipt validator must reject a substituted v3 outcome handle'
  );
  const changedOutcomeValueEnvelope = {
    ...bindingEnvelope,
    output: {
      ...bindingEnvelope.output,
      evaluation: {
        ...result.evaluation,
        worldCells: result.evaluation.worldCells.map((cell, index) => index === 0 ? {
          ...cell,
          candidateOutcomes: cell.candidateOutcomes.map((row, rowIndex) => rowIndex === 0
            ? { ...row, utility: Math.max(0, Math.min(1, row.utility + 0.125)) } : row)
        } : cell)
      }
    }
  };
  assert.throws(
    () => Ensemble.validateCandidateSetBindingEnvelope(changedOutcomeValueEnvelope, {
      verifiedRootLegalActions: rootActions, decisionPointIdentity
    }),
    error => error?.code === 'R824_CANDIDATE_SET_BINDING_MISMATCH',
    'the sidecar must bind each verified candidate identity to the exact v3 utility/outcome row, not only its handle'
  );
  const changedCellStateEnvelope = {
    ...bindingEnvelope,
    output: {
      ...bindingEnvelope.output,
      evaluation: {
        ...result.evaluation,
        worldCells: result.evaluation.worldCells.map((cell, index) => index === 0
          ? { ...cell, worldStateSha256: DIGEST('7') } : cell)
      }
    }
  };
  assert.throws(
    () => Ensemble.validateCandidateSetBindingEnvelope(changedCellStateEnvelope, {
      verifiedRootLegalActions: rootActions, decisionPointIdentity
    }),
    error => error?.code === 'R824_CANDIDATE_SET_BINDING_MISMATCH',
    'the sidecar must bind the candidate rows to their exact world-policy cell identity'
  );
  const duplicatedCellBindingEnvelope = {
    ...bindingEnvelope,
    output: {
      ...bindingEnvelope.output,
      evaluation: {
        ...result.evaluation,
        worldCells: result.evaluation.worldCells.map((cell, index) => index === 0 ? {
          ...cell,
          candidateOutcomes: cell.candidateOutcomes.map((row, rowIndex) => rowIndex === 1
            ? { ...row, candidateHandle: cell.candidateOutcomes[0].candidateHandle } : row)
        } : cell)
      }
    }
  };
  assert.throws(
    () => Ensemble.validateCandidateSetBindingEnvelope(duplicatedCellBindingEnvelope, {
      verifiedRootLegalActions: rootActions, decisionPointIdentity
    }),
    error => error?.code === 'R824_CANDIDATE_SET_BINDING_MISMATCH',
    'the opt-in receipt validator must reject duplicate candidate handles'
  );
  assert.throws(
    () => Ensemble.validateCandidateSetBindingEnvelope(bindingEnvelope, {
      verifiedRootLegalActions: rootActions.slice().reverse(), decisionPointIdentity
    }),
    error => error?.code === 'R824_CANDIDATE_SET_BINDING_MISMATCH',
    'the opt-in receipt validator must reject an input array whose order differs from the caller decision point'
  );
  const substitutedRootActions = rootActions.map((action, index) => index === 0
    ? { ...action, actionId: action.actionId + ':source-substituted' } : action);
  assert.throws(
    () => Ensemble.validateCandidateSetBindingEnvelope(bindingEnvelope, {
      verifiedRootLegalActions: substitutedRootActions, decisionPointIdentity
    }),
    error => error?.code === 'R824_CANDIDATE_SET_BINDING_MISMATCH',
    'the opt-in receipt validator must reject a substituted original verified action even if execution identity is unchanged'
  );

  const changedWorldInventoryEnvelope = {
    ...bindingEnvelope,
    output: {
      ...bindingEnvelope.output,
      evaluation: {
        ...result.evaluation,
        worldInventory: {
          complete: true,
          completenessEvidenceRef: 'fixture://r824/forged-complete-world-inventory',
          completenessEvidenceSha256: DIGEST('f')
        }
      }
    }
  };
  assert.throws(
    () => Ensemble.validateCandidateSetBindingEnvelope(changedWorldInventoryEnvelope, {
      verifiedRootLegalActions: rootActions, decisionPointIdentity
    }),
    error => error?.code === 'R824_CANDIDATE_SET_BINDING_MISMATCH',
    'the opt-in receipt validator must reject a changed world-inventory completeness claim even when every world-policy cell is unchanged'
  );

  const changedGridCoverageEnvelope = {
    ...bindingEnvelope,
    output: {
      ...bindingEnvelope.output,
      evaluation: {
        ...result.evaluation,
        coverage: { ...result.evaluation.coverage, gridComplete: !result.evaluation.coverage.gridComplete }
      }
    }
  };
  assert.throws(
    () => Ensemble.validateCandidateSetBindingEnvelope(changedGridCoverageEnvelope, {
      verifiedRootLegalActions: rootActions, decisionPointIdentity
    }),
    error => error?.code === 'R824_CANDIDATE_SET_BINDING_MISMATCH',
    'the candidate-binding receipt must reject a changed world-policy grid summary when cells are unchanged'
  );

  const changedReceiptCoverageEnvelope = {
    ...bindingEnvelope,
    output: {
      ...bindingEnvelope.output,
      evaluation: {
        ...result.evaluation,
        continuationReceiptCoverage: {
          ...result.evaluation.continuationReceiptCoverage,
          complete: !result.evaluation.continuationReceiptCoverage.complete
        }
      }
    }
  };
  assert.throws(
    () => Ensemble.validateCandidateSetBindingEnvelope(changedReceiptCoverageEnvelope, {
      verifiedRootLegalActions: rootActions, decisionPointIdentity
    }),
    error => error?.code === 'R824_CANDIDATE_SET_BINDING_MISMATCH',
    'the candidate-binding receipt must reject a changed continuation-receipt coverage claim when cells are unchanged'
  );
  assert.ok(result.evaluation.worldCells.every(cell => cell.candidateOutcomes.every(row =>
    row.terminalOutcome
      && row.terminalOutcome.terminalStateSha256 === row.finalStateSha256
      && Object.isFrozen(row.terminalOutcome)
  )), 'candidate outcome diagnostics must carry the same immutable terminal label as the issued receipt');
  assert.ok(result.evaluation.worldCells.every(cell => cell.knownnessSha256 === null),
    'synthetic scenarios must not claim the upstream #823 knownness identity');
  assert.ok(result.diagnostics.worldProvenance.every(world => world.knownnessSha256 === null),
    'synthetic scenario provenance must keep upstream knownness absent');
  assert.ok(result.evaluation.worldCells.every(cell => cell.candidateOutcomes.every(row => row.complete === true && row.terminal === true && row.completedPlies <= 8)));
  const issuedReceipts = result.evaluation.worldCells.flatMap(cell =>
    cell.candidateOutcomes.map(row => row.continuationReceipt));
  assert.equal(issuedReceipts.length, result.evaluation.worldCells.length * 2);
  assert.ok(issuedReceipts.every(receipt => receipt
    && Ensemble.isSimulatorCreatedContinuationReceipt(receipt)),
  JSON.stringify(result.evaluation.worldCells.map(cell => ({
    worldId: cell.worldId,
    outcomes: cell.candidateOutcomes.map(row => ({
      candidateHandle: row.candidateHandle,
      status: row.continuationReceiptStatus,
      reason: row.continuationReceiptUnavailableReason
    }))
  }))));
  for (const receipt of issuedReceipts) {
    const candidateIndex = Number(receipt.rootCandidate.candidateHandle.slice('candidate:'.length));
    const independentlyVerifiedCandidate = rootActions[candidateIndex];
    assert.equal(receipt.schema, Ensemble.CONTINUATION_RECEIPT_SCHEMA);
    assert.deepEqual(receipt.rootCandidate.verifiedRootAction, independentlyVerifiedCandidate);
    assert.equal(receipt.rootCandidate.verifiedRootActionSha256,
      runner.hashJson(independentlyVerifiedCandidate));
    assert.equal(receipt.rootCandidate.verifiedRootActionSha256,
      StrategicSha256.sha256Hex(independentlyVerifiedCandidate),
      'full original-candidate digest must match the browser-safe SHA implementation');
    assert.equal(receipt.terminalOutcome.schema, Ensemble.CONTINUATION_TERMINAL_OUTCOME_SCHEMA);
    assert.equal(receipt.terminalOutcome.rootActorSide, decisionPointIdentity.side);
    assert.equal(receipt.terminalOutcome.terminalStateSha256, receipt.terminalStateSha256);
    assert.equal(receipt.terminalOutcome.outcome,
      receipt.terminalOutcome.winnerSide === 'draw' ? 'draw'
        : receipt.terminalOutcome.winnerSide === decisionPointIdentity.side
          ? 'policy_side_win' : 'opponent_side_win');
    assert.ok(Object.isFrozen(receipt.terminalOutcome));
    assert.equal(receipt.syntheticOnly, true);
    assert.equal(receipt.sourceWorldIdentity.knownnessSha256, null);
    assert.equal(receipt.continuation.featureCutoff, 'pre_action_exclusive');
    assert.equal(receipt.continuation.postDecisionOutcomeIncluded, false);
    assert.equal(receipt.rootCandidate.actionSha256,
      runner.hashJson(receipt.rootCandidate.action));
    assert.equal(receipt.rootCandidate.actionSha256,
      StrategicSha256.sha256Hex(receipt.rootCandidate.action),
      'stored receipt action digest must match the browser-safe SHA implementation used by the Strategic Move consumer');
    assert.ok(Object.isFrozen(receipt));
    assert.ok(Object.isFrozen(receipt.continuation.observation));
    assert.equal(Ensemble.validateSimulatorCreatedContinuationReceipt(receipt, {
      candidateHandle: receipt.rootCandidate.candidateHandle,
      rootActionSha256: receipt.rootCandidate.actionSha256,
      verifiedRootActionSha256: runner.hashJson(independentlyVerifiedCandidate),
      rootActionExecutionKey: receipt.rootCandidate.executionKey,
      rootActionExecutionEventSha256: receipt.rootCandidate.executionEvent.eventSha256,
      rootCandidateSetIdentity: receipt.rootCandidateSetIdentity,
      sourceWorldId: receipt.sourceWorldIdentity.worldId,
      sourceWorldStateSha256: receipt.sourceWorldIdentity.worldStateSha256,
      knownnessSha256: receipt.sourceWorldIdentity.knownnessSha256,
      sourceWorldIdentity: receipt.sourceWorldIdentity,
      beliefProviderIdentity: receipt.sourceWorldIdentity.beliefProviderIdentity,
      scenarioMaterializationIdentity: receipt.sourceWorldIdentity.scenarioMaterializationIdentity,
      rootDecisionPointIdentity: receipt.rootDecisionPointIdentity,
      rootDecisionPointSha256: runner.hashJson(receipt.rootDecisionPointIdentity),
      opponentPolicyIdentity: receipt.opponentPolicyIdentity,
      simulatorIdentity: receipt.simulatorIdentity,
      rolloutConfiguration: receipt.rolloutConfiguration,
      rolloutConfigurationSha256: receipt.rolloutConfigurationSha256,
      utilityEvaluatorIdentity: receipt.utilityEvaluatorIdentity,
      trajectorySha256: receipt.trajectorySha256,
      trajectoryEventCount: receipt.trajectoryEventCount,
      terminalStateSha256: receipt.terminalStateSha256,
      terminalOutcome: receipt.terminalOutcome,
      continuationDecisionPointIdentity: receipt.continuation.decisionPointIdentity,
      continuationCursor: receipt.continuation.cursor,
      continuationStateSha256: receipt.continuation.stateSha256,
      continuationObservationSha256: receipt.continuation.observationSha256,
      continuationObservation: receipt.continuation.observation,
      continuationLegalCandidateSetSha256: receipt.continuation.legalCandidateSetSha256,
      continuationLegalCandidateCount: receipt.continuation.legalCandidateCount,
      continuationPrefixEventCount: receipt.continuation.prefixEventCount,
      continuationPrefixSha256: receipt.continuation.prefixSha256,
      featureCutoff: receipt.continuation.featureCutoff,
      postDecisionOutcomeIncluded: receipt.continuation.postDecisionOutcomeIncluded
    }), receipt);
  }
  const authenticReceipt = issuedReceipts[0];
  assert.throws(() => Ensemble.validateSimulatorCreatedContinuationReceipt({
    ...authenticReceipt
  }), error => error.code === 'R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED');
  assert.throws(() => Ensemble.validateSimulatorCreatedContinuationReceipt(authenticReceipt, {
    candidateHandle: 'candidate:forged'
  }), error => error.code === 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH');
  const authenticCandidateIndex = Number(
    authenticReceipt.rootCandidate.candidateHandle.slice('candidate:'.length)
  );
  const substitutedCandidate = structuredClone(rootActions[authenticCandidateIndex]);
  substitutedCandidate.actionId = 'substituted-action-id-with-same-execution-key';
  substitutedCandidate.legalityEvidence = {
    ...substitutedCandidate.legalityEvidence,
    sourceRef: 'substituted-legality-source'
  };
  substitutedCandidate.tokenTransitionEvidence = {
    ...substitutedCandidate.tokenTransitionEvidence,
    after: { tokens: 99 }
  };
  assert.equal(runner.counterfactualActionExecutionKey(substitutedCandidate),
    authenticReceipt.rootCandidate.executionKey,
    'negative fixture must preserve the execution key while changing omitted candidate metadata');
  assert.throws(() => Ensemble.validateSimulatorCreatedContinuationReceipt(authenticReceipt, {
    verifiedRootActionSha256: runner.hashJson(substitutedCandidate)
  }), error => error.code === 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
  'the receipt must reject an independently supplied candidate with substituted action/evidence metadata');
  assert.throws(() => Ensemble.validateSimulatorCreatedContinuationReceipt(authenticReceipt, {
    terminalOutcome: {
      ...authenticReceipt.terminalOutcome,
      outcome: authenticReceipt.terminalOutcome.outcome === 'draw' ? 'policy_side_win' : 'draw'
    }
  }), error => error.code === 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
  'authentic receipt validation must bind the supervised terminal class, not only its adjacent outcome row');
  assert.throws(() => Ensemble.validateSimulatorCreatedContinuationReceipt(authenticReceipt, {
    continuationStateSha256: DIGEST('9')
  }), error => error.code === 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
  'the consumer validator must bind the actual later pre-action state');
  assert.equal(result.evaluation.continuationReceiptCoverage.issuedReceiptCount,
    issuedReceipts.length);
  assert.equal(result.evaluation.continuationReceiptCoverage.complete, false,
    'one intentionally omitted world-policy cell keeps the full receipt grid incomplete');
  const incompleteContinuationProvider = (roster, actorId, context = {}) => {
    if (context.phase === 'r824_candidate_continuation_pre_action') {
      return {
        complete: false,
        evidence: 'synthetic incomplete continuation provider fixture',
        coverage: {
          actionSetCompleteness: 'incomplete',
          trainingEligible: false,
          winProbabilityEligible: false,
          fixtureQualification: 'synthetic_test_only'
        },
        actions: []
      };
    }
    return testLegalActionsProvider(roster, actorId, context);
  };
  omitFixtureCell = false;
  const unavailableRun = Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: incompleteContinuationProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    continuationPolicy: 'material_baseline',
    horizonPlies: 8,
    maxCandidates: 2,
    maxCells: 4
  });
  omitFixtureCell = true;
  const unavailableRows = unavailableRun.evaluation.worldCells.flatMap(cell =>
    cell.candidateOutcomes);
  assert.equal(unavailableRows.length, 8);
  assert.ok(unavailableRows.every(row => row.complete === true && row.terminal === true));
  assert.ok(unavailableRows.every(row => row.continuationReceipt === null
    && row.continuationReceiptStatus === 'unavailable'
    && row.continuationReceiptUnavailableReason.startsWith(
      'CONTINUATION_LEGAL_ACTIONS_UNAVAILABLE:'
    )), 'an incomplete pre-action legal-action envelope must not issue a continuation receipt');
  assert.deepEqual(unavailableRun.evaluation.continuationReceiptCoverage, {
    expectedReceiptCount: 8,
    scheduledReceiptCount: 8,
    completedCellReceiptCount: 8,
    issuedReceiptCount: 0,
    unavailableReceiptCount: 8,
    omittedCellReceiptCount: 0,
    notScheduledReceiptCount: 0,
    missingReceiptKeys: unavailableRun.evaluation.continuationReceiptCoverage.missingReceiptKeys,
    complete: false
  });
  assert.equal(unavailableRun.evaluation.continuationReceiptCoverage.missingReceiptKeys.length, 8,
    'all eight candidate/world/policy continuations must be explicitly represented as unavailable');
  assert.deepEqual(
    unavailableRun.diagnostics.performance.workload.continuationReceiptUnavailableReasonCounts,
    {
      'CONTINUATION_LEGAL_ACTIONS_UNAVAILABLE:COUNTERFACTUAL_LEGAL_ACTION_SET_INCOMPLETE': 8
    },
    'the workload report must expose a stable, sanitized count for the exact unavailability reason'
  );
  assert.equal(
    Object.values(unavailableRun.diagnostics.performance.workload.continuationReceiptUnavailableReasonCounts)
      .reduce((total, count) => total + count, 0),
    unavailableRun.evaluation.continuationReceiptCoverage.unavailableReceiptCount,
    'reason-code totals must reconcile to unavailable receipt coverage'
  );
  // Keep both producer-owned terminal-branch dispositions covered even when
  // the R377 scenario fixture legitimately yields 12/12 authentic receipts.
  // These modes alter only the synthetic trace presented to the maintained
  // receipt producer; they do not fabricate receipt rows or reason strings.
  function assertProducerUnavailableReason(mode, expectedReason) {
    continuationReceiptTestMode = mode;
    omitFixtureCell = false;
    let unavailableResult;
    try {
      unavailableResult = Ensemble.runOpponentPolicyEnsemble({
        worlds,
        opponentPolicies: policies,
        legalActionsProvider: testLegalActionsProvider,
        verifiedRootLegalActions: rootActions,
        verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
        legalActionProviderIdentity,
        beliefProviderIdentity,
        decisionPointIdentity,
        continuationPolicy: 'material_baseline',
        horizonPlies: 8,
        maxCandidates: 2,
        maxCells: 4
      });
    } finally {
      continuationReceiptTestMode = null;
      omitFixtureCell = true;
    }

    const rows = unavailableResult.evaluation.worldCells.flatMap(cell =>
      cell.candidateOutcomes);
    assert.equal(unavailableResult.evaluation.worldCells.length, 4,
      'both worlds and both policies must complete for an unavailable-reason probe');
    assert.equal(rows.length, 8);
    assert.ok(rows.every(row => row.complete === true && row.terminal === true));
    assert.ok(rows.every(row => row.continuationReceipt === null
      && row.continuationReceiptStatus === 'unavailable'
      && row.continuationReceiptUnavailableReason === expectedReason),
    'the maintained R824 receipt producer must emit the exact unavailable reason for every candidate');
    assert.deepEqual(unavailableResult.evaluation.continuationReceiptCoverage, {
      expectedReceiptCount: 8,
      scheduledReceiptCount: 8,
      completedCellReceiptCount: 8,
      issuedReceiptCount: 0,
      unavailableReceiptCount: 8,
      omittedCellReceiptCount: 0,
      notScheduledReceiptCount: 0,
      missingReceiptKeys: unavailableResult.evaluation.continuationReceiptCoverage.missingReceiptKeys,
      complete: false
    });
    assert.equal(unavailableResult.evaluation.continuationReceiptCoverage.missingReceiptKeys.length, 8);
    assert.deepEqual(
      unavailableResult.diagnostics.performance.workload.continuationReceiptUnavailableReasonCounts,
      { [expectedReason]: 8 },
      'workload reason totals must reconcile to the eight producer-unavailable outcomes'
    );
  }

  assertProducerUnavailableReason(
    'no_later_same_actor_decision',
    'NO_LATER_SAME_ACTOR_DECISION_WITHIN_HORIZON'
  );
  assertProducerUnavailableReason(
    'no_intervening_response',
    'NO_OPPONENT_OR_TEAMMATE_RESPONSE_BEFORE_CONTINUATION'
  );

  assert.equal(result.evaluation.worldCells[0].candidateOutcomes[0].candidateHandle,
  'candidate:0');
  assert.equal(result.evaluation.worldCells[0].candidateOutcomes[1].candidateHandle,
  'candidate:1');
  assert.equal(result.diagnostics.performance.workload.candidateOutcomeCount,
  6);
  assert.equal(result.diagnostics.performance.workload.omittedCellCount,
  1);
  assert.equal(result.diagnostics.performance.workload.horizonPlies,
  8);
  const r173ModuleRegistry = JSON.parse(fs.readFileSync(
    path.resolve(__dirname, '../build/module-registry.json'), 'utf8'));
  const r173RunnerModule = r173ModuleRegistry.modules.find(row =>
    row.id === 'src/strategy/strategic_counterfactual_runner.js');
  const expectedSimulatorIdentity = EngineSimulatorIdentity.getSimulatorIdentity();
  assert.deepEqual(result.diagnostics.simulatorIdentity, expectedSimulatorIdentity,
    'the R173 simulator identity is derived from the registered maintained source');
  assert.equal(EngineSimulatorIdentity.sameSimulatorIdentity(
    expectedSimulatorIdentity, { ...expectedSimulatorIdentity, sourceSha256: '0'.repeat(64) }
  ), false, 'a same-version source change is a simulator identity change');
  assert.equal(EngineSimulatorIdentity.sameSimulatorIdentity(
    expectedSimulatorIdentity, { ...expectedSimulatorIdentity, configSha256: '0'.repeat(64) }
  ), false, 'a same-version configuration change is a simulator identity change');
  assert.throws(() => EngineSimulatorIdentity.validateSimulatorIdentity({
    ...expectedSimulatorIdentity, rolloutConfigurationSha256: '0'.repeat(64)
  }), error => error.code === 'ENGINE_SIMULATOR_IDENTITY_INVALID',
  'per-run rollout configuration is excluded from simulator implementation identity');
  assert.equal(result.diagnostics.simulatorIdentity.sourceSha256, r173RunnerModule.sha256,
    'the R173 source identity must match the canonical source registry');
  assert.equal(result.diagnostics.rolloutConfigurationSha256,
    runner.hashJson(result.diagnostics.rolloutConfiguration));
  assert.equal(result.diagnostics.rolloutConfiguration.schema,
    'veyra.r824_opponent_policy_ensemble_rollout_configuration.v1');
  assert.equal(result.diagnostics.rolloutConfiguration.searchPlies, 4);
  assert.equal(result.diagnostics.rolloutConfiguration.horizonPlies, 8);

  const alternateRollout = Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    continuationPolicy: 'material_baseline',
    searchPlies: 2,
    horizonPlies: 8,
    maxCandidates: 2,
    maxCells: 4
  });
  assert.deepEqual(alternateRollout.diagnostics.simulatorIdentity,
    result.diagnostics.simulatorIdentity,
    'changing search depth must not change the shared R173 implementation identity');
  assert.notEqual(alternateRollout.diagnostics.rolloutConfigurationSha256,
    result.diagnostics.rolloutConfigurationSha256,
    'changing search depth must change the per-run rollout configuration digest');

  // The optional controlled-actor continuation policy is a distinct identity
  // from the opponent response policy. Bind it into the rollout digest, every
  // same-process receipt and resumable schedule identity.
  omitFixtureCell = false;
  const actorContinuationPage = Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    continuationPolicy: 'actor_observable_policy',
    actorObservableContinuationPolicy,
    horizonPlies: 8,
    maxCandidates: 2,
    maxCells: 2
  });
  omitFixtureCell = true;
  assert.equal(actorContinuationPolicyFactoryCalls, 2,
    'each scheduled world/policy cell must receive a fresh controlled-actor continuation policy instance');
  assert.equal(actorContinuationPage.evaluation.worldCells.length, 2);
  assert.ok(actorContinuationPage.diagnostics.performance.schedule.nextCursor,
    'a partially scheduled actor-continuation grid must retain a resumable cursor');
  assert.equal(
    actorContinuationPage.diagnostics.rolloutConfiguration.continuationPolicy,
    'actor_observable_policy'
  );
  assert.deepEqual(
    actorContinuationPage.diagnostics.rolloutConfiguration.continuationPolicyIdentity,
    actorContinuationPolicyIdentity
  );
  assert.equal(
    actorContinuationPage.diagnostics.rolloutConfigurationSha256,
    runner.hashJson(actorContinuationPage.diagnostics.rolloutConfiguration),
    'the rollout digest must include the exact controlled-actor continuation policy identity'
  );
  const actorContinuationReceipts = actorContinuationPage.evaluation.worldCells.flatMap(cell =>
    cell.candidateOutcomes.map(row => row.continuationReceipt)
  );
  assert.equal(actorContinuationReceipts.length, 4);
  assert.ok(actorContinuationReceipts.every(receipt =>
    receipt && Ensemble.isSimulatorCreatedContinuationReceipt(receipt)
  ));
  for (const receipt of actorContinuationReceipts) {
    assert.deepEqual(
      receipt.rolloutConfiguration.continuationPolicyIdentity,
      actorContinuationPolicyIdentity,
      'each issued continuation receipt must retain the policy identity that governed later controlled-actor turns'
    );
    assert.equal(
      receipt.rolloutConfigurationSha256,
      runner.hashJson(receipt.rolloutConfiguration)
    );
    assert.ok(policies.some(policy => policy.id === receipt.opponentPolicyIdentity.id),
      'the receipt opponent policy remains distinct from its controlled-actor continuation policy');
  }
  const changedActorContinuationPolicy = {
    ...actorObservableContinuationPolicy,
    configSha256: DIGEST('5')
  };
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    continuationPolicy: 'actor_observable_policy',
    actorObservableContinuationPolicy: changedActorContinuationPolicy,
    horizonPlies: 8,
    maxCandidates: 2,
    maxCells: 2,
    resumeCursor: actorContinuationPage.diagnostics.performance.schedule.nextCursor
  }), error => error.code === 'R824_SCHEDULE_CURSOR_INPUT_MISMATCH',
  'a resumable schedule must reject a changed controlled-actor continuation policy identity');
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxCells: 0
  }), /maxCells/);

  // Resume the same coverage-balanced world × policy schedule over bounded
  // pages. The one failed cell is retained as pending and retried, never lost.
  omitFixtureCell = true;
  const pageOne = Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    continuationPolicy: 'material_baseline',
    horizonPlies: 8,
    maxCandidates: 2,
    maxCells: 2,
    enableCellResultCache: true,
    cellResultCacheMaxEntries: 4,
    cellResultCacheMaxBytes: 1048576
  });
  assert.equal(pageOne.evaluation.worldCells.length, 2);
  assert.deepEqual(Object.keys(pageOne.diagnostics).sort(), [
    'simulatorIdentity',
    'rolloutConfiguration',
    'rolloutConfigurationSha256',
    'utilityEvaluatorIdentity',
    'legalActionProviderIdentity',
    'beliefProviderIdentity',
    'worldProvenance',
    'performance',
    'cells'
  ].sort(), 'R558 v3 scheduler diagnostics must preserve the strict #829 producer root shape');
  assert.equal(pageOne.diagnostics.performance.schedule.startIndex, 0);
  assert.equal(pageOne.diagnostics.performance.schedule.nextIndex, 2);
  assert.equal(pageOne.diagnostics.performance.schedule.scheduledCellCount, 2);
  assert.equal(pageOne.diagnostics.performance.schedule.retryCellCount, 0);
  assert.ok(pageOne.diagnostics.performance.schedule.nextCursor);
  assert.deepEqual(pageOne.evaluation.worldCells.map(cell => cell.worldId),
    ['world-a', 'world-b'],
    'the first page must cover both state worlds rather than a Cartesian prefix');
  assert.equal(new Set(pageOne.evaluation.worldCells.map(cell =>
    cell.opponentPolicyIdentity.id)).size, 2,
    'the first page must cover distinct response policies');
  assert.equal(pageOne.diagnostics.performance.schedule.schema, Ensemble.SCHEDULE_CURSOR_SCHEMA);
  assert.ok(Object.isFrozen(pageOne.diagnostics.performance.schedule.nextCursor));
  const serializedResumeCursor = JSON.parse(JSON.stringify(
    pageOne.diagnostics.performance.schedule.nextCursor
  ));

  const cursorTamper = {
    ...pageOne.diagnostics.performance.schedule.nextCursor,
    nextIndex: 3
  };
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    continuationPolicy: 'material_baseline',
    horizonPlies: 8,
    maxCandidates: 2,
    maxCells: 2,
    resumeCursor: cursorTamper,
    enableCellResultCache: true,
cellResultCacheMaxEntries: 4,
cellResultCacheMaxBytes: 1048576
  }), error => error.code === 'R824_SCHEDULE_CURSOR_INVALID',
  'modified cursor positions must fail the checkpoint digest');

  const changedPolicyConfig = policies.map((policy, index) => index === 1
    ? { ...policy, configSha256: DIGEST('8') } : policy);
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: changedPolicyConfig,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    continuationPolicy: 'material_baseline',
    horizonPlies: 8,
    maxCandidates: 2,
    maxCells: 2,
    resumeCursor: pageOne.diagnostics.performance.schedule.nextCursor,
    enableCellResultCache: true,
cellResultCacheMaxEntries: 4,
cellResultCacheMaxBytes: 1048576
  }), error => error.code === 'R824_SCHEDULE_CURSOR_INPUT_MISMATCH',
  'a checkpoint must not resume against a changed policy identity');

  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    continuationPolicy: 'material_baseline',
    perspectiveSide: 'ally',
    horizonPlies: 8,
    maxCandidates: 2,
    maxCells: 2,
    resumeCursor: serializedResumeCursor,
    enableCellResultCache: true,
cellResultCacheMaxEntries: 4,
cellResultCacheMaxBytes: 1048576
  }), error => error.code === 'R824_SCHEDULE_CURSOR_INPUT_MISMATCH',
  'a checkpoint must not resume after a perspective/rollout configuration change');

  const reseededWorlds = worlds.map((world, index) => index === 0 ? ({
    ...world,
    scenario: {
      ...world.scenario,
      randomSeed: world.scenario.randomSeed + 1
    }
  }) : world);
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds: reseededWorlds,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    continuationPolicy: 'material_baseline',
    horizonPlies: 8,
    maxCandidates: 2,
    maxCells: 2,
    resumeCursor: serializedResumeCursor,
    enableCellResultCache: true,
cellResultCacheMaxEntries: 4,
cellResultCacheMaxBytes: 1048576
  }), error => error.code === 'R824_SCHEDULE_CURSOR_INPUT_MISMATCH',
  'a checkpoint must not resume with a changed scenario RNG seed');

  // A stable worldId is not a stable world revision. The resumable cursor must
  // bind opponent-only state, equipment contribution, and source match identity.
  const assertResumeCursorRejectsWorldRevision = (changedWorlds, message) => {
    assert.equal(changedWorlds[0].worldId, worlds[0].worldId,
      'the revision fixture deliberately retains the original worldId');
    assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
      worlds: changedWorlds,
      opponentPolicies: policies,
      legalActionsProvider: testLegalActionsProvider,
      verifiedRootLegalActions: rootActions,
      verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
      legalActionProviderIdentity,
      beliefProviderIdentity,
      decisionPointIdentity,
      continuationPolicy: 'material_baseline',
      horizonPlies: 8,
      maxCandidates: 2,
      maxCells: 2,
      resumeCursor: serializedResumeCursor,
    enableCellResultCache: true,
cellResultCacheMaxEntries: 4,
cellResultCacheMaxBytes: 1048576
    }), error => error.code === 'R824_SCHEDULE_CURSOR_INPUT_MISMATCH', message);
  };

  const changedOpponentStateWorlds = worlds.map((world, index) => index === 0 ? ({
    ...world,
    scenario: {
      ...world.scenario,
      initialState: world.scenario.initialState.map(unit => unit.id === 'enemy-actor'
        ? { ...unit, hp: unit.hp - 1 }
        : unit)
    }
  }) : world);
  assertResumeCursorRejectsWorldRevision(
    changedOpponentStateWorlds,
    'a checkpoint must reject a changed opponent-only HP/state revision under the same worldId');

  const changedOpponentEquipmentWorlds = worlds.map((world, index) => index === 0 ? ({
    ...world,
    scenario: {
      ...world.scenario,
      initialState: world.scenario.initialState.map(unit => unit.id === 'enemy-actor'
        ? { ...unit, attackEquipment: Number(unit.attackEquipment || 0) + 1 }
        : unit)
    }
  }) : world);
  assertResumeCursorRejectsWorldRevision(
    changedOpponentEquipmentWorlds,
    'a checkpoint must reject a changed opponent equipment contribution under the same worldId');

  const changedMatchIdentityWorlds = worlds.map((world, index) => index === 0 ? ({
    ...world,
    scenario: {
      ...world.scenario,
      sourceMatchId: world.scenario.sourceMatchId + '-revision'
    }
  }) : world);
  assertResumeCursorRejectsWorldRevision(
    changedMatchIdentityWorlds,
    'a checkpoint must reject a changed source match identity under the same worldId');

  const pageTwo = Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    continuationPolicy: 'material_baseline',
    horizonPlies: 8,
    maxCandidates: 2,
    maxCells: 2,
    resumeCursor: serializedResumeCursor,
    enableCellResultCache: true,
    cellResultCacheMaxEntries: 4,
    cellResultCacheMaxBytes: 1048576
  });
  assert.equal(pageTwo.evaluation.worldCells.length, 1);
  const pageTwoLatency = pageTwo.diagnostics.performance.latencyMs;
  const pageTwoOmittedCell = pageTwo.diagnostics.cells.find(row => row.status === 'omitted');
  const pageTwoCompletedCell = pageTwo.diagnostics.cells.find(row => row.status === 'complete');
  assert.ok(pageTwoOmittedCell && Number.isSafeInteger(pageTwoOmittedCell.durationMs),
    'an omitted world-policy cell must retain its measured attempt duration');
  assert.ok(pageTwoCompletedCell && Number.isSafeInteger(pageTwoCompletedCell.durationMs),
    'a completed world-policy cell must retain its measured duration');
  assert.equal(pageTwoLatency.attemptedSampleCount, 2,
    'headline latency samples must include both completed and omitted attempts');
  assert.equal(pageTwoLatency.completedSampleCount, 1);
  assert.equal(pageTwoLatency.omittedSampleCount, 1);
  assert.equal(pageTwoLatency.completedP50, pageTwoCompletedCell.durationMs);
  assert.equal(pageTwoLatency.omittedP50, pageTwoOmittedCell.durationMs);
  assert.equal(pageTwoLatency.p50,
    Math.min(pageTwoCompletedCell.durationMs, pageTwoOmittedCell.durationMs));
  assert.equal(pageTwoLatency.p95,
    Math.max(pageTwoCompletedCell.durationMs, pageTwoOmittedCell.durationMs));
  assert.equal(pageTwoLatency.p99, pageTwoLatency.p95);
  assert.equal(pageTwo.diagnostics.performance.schedule.startIndex, 2);
  assert.equal(pageTwo.diagnostics.performance.schedule.nextIndex, 4);
  assert.equal(pageTwo.diagnostics.performance.schedule.retryCellCount, 0);
  assert.equal(pageTwo.diagnostics.performance.schedule.pendingCellKeys.length, 1);
  assert.ok(pageTwo.diagnostics.performance.schedule.pendingCellKeys[0].includes('policy-aggressive'));
  assert.ok(pageTwo.diagnostics.performance.schedule.nextCursor);
  assert.equal(pageTwo.diagnostics.performance.cellResultCache.hits, 0);
  assert.equal(pageTwo.diagnostics.performance.cellResultCache.misses, 2);
  assert.equal(pageTwo.diagnostics.performance.cellResultCache.stored, 1,
    'only the completed world-policy cell may enter the reusable result cache');

  // Repeating the same paged attempt must reuse its successful cell but retry
  // the omitted cell; a failed attempt is never converted into a cache hit.
  const pageTwoReplay = Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    continuationPolicy: 'material_baseline',
    horizonPlies: 8,
    maxCandidates: 2,
    maxCells: 2,
    resumeCursor: serializedResumeCursor,
    enableCellResultCache: true,
    cellResultCacheMaxEntries: 4,
    cellResultCacheMaxBytes: 1048576
  });
  assert.equal(pageTwoReplay.diagnostics.performance.cellResultCache.hits, 1);
  assert.equal(pageTwoReplay.diagnostics.performance.cellResultCache.misses, 1);
  assert.equal(pageTwoReplay.diagnostics.performance.cellResultCache.stored, 0);
  assert.equal(pageTwoReplay.diagnostics.cells.filter(row => row.cacheStatus === 'hit').length, 1);
  assert.equal(pageTwoReplay.diagnostics.cells.filter(row => row.status === 'omitted').length, 1);
  assert.equal(pageTwoReplay.diagnostics.performance.schedule.pendingCellKeys.length, 1);
  assert.ok(pageTwoReplay.diagnostics.performance.schedule.nextCursor);
  assert.strictEqual(pageTwoReplay.evaluation.worldCells[0], pageTwo.evaluation.worldCells[0]);

  omitFixtureCell = false;
  const pageThree = Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    continuationPolicy: 'material_baseline',
    horizonPlies: 8,
    maxCandidates: 2,
    maxCells: 2,
    resumeCursor: pageTwoReplay.diagnostics.performance.schedule.nextCursor,
    enableCellResultCache: true,
    cellResultCacheMaxEntries: 4,
    cellResultCacheMaxBytes: 1048576
  });
  assert.equal(pageThree.evaluation.worldCells.length, 1);
  assert.equal(pageThree.diagnostics.performance.schedule.retryCellCount, 1);
  assert.equal(pageThree.diagnostics.performance.schedule.newCellCount, 0);
  assert.equal(pageThree.diagnostics.performance.schedule.nextCursor, null);
  assert.equal(pageThree.diagnostics.performance.schedule.exhausted, true);


  // Utility implementation identity is part of the schedule/resume/cache
  // key. A changed evaluator must never reuse cells or simulator receipts
  // computed under the prior implementation, even when worlds, policies,
  // simulator and rollout configuration are identical.
  const utilityIdentityWorlds = worlds.map((world, index) => ({
    ...world,
    worldId: 'utility-source-cache-world-' + index,
    evidenceRef: 'fixture://utility-source-cache-world-' + index
  }));
  const originalUtilitySourceSha256 = runner.terminalUtilityEvaluatorSourceSha256;
  const alternateUtilitySourceSha256 = DIGEST('f');
  const utilityCacheOptions = {
    worlds: utilityIdentityWorlds,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    continuationPolicy: 'material_baseline',
    horizonPlies: 8,
    maxCandidates: 2,
    maxCells: 2,
    enableCellResultCache: true,
    cellResultCacheMaxEntries: 8,
    cellResultCacheMaxBytes: 4194304
  };
  try {
    const utilityCacheOriginal = Ensemble.runOpponentPolicyEnsemble(utilityCacheOptions);
    assert.equal(utilityCacheOriginal.diagnostics.performance.cellResultCache.hits, 0);
    assert.equal(utilityCacheOriginal.diagnostics.performance.cellResultCache.misses, 2);
    assert.ok(utilityCacheOriginal.diagnostics.performance.schedule.nextCursor,
      'the original utility schedule must retain a resumable cursor');
    assert.ok(utilityCacheOriginal.evaluation.worldCells.every(cell =>
      cell.utilityEvaluatorIdentity.sourceSha256 === originalUtilitySourceSha256));
    const originalUtilityReceipts = utilityCacheOriginal.evaluation.worldCells.flatMap(cell =>
      cell.candidateOutcomes.map(row => row.continuationReceipt).filter(Boolean));
    assert.ok(originalUtilityReceipts.length > 0);
    assert.ok(originalUtilityReceipts.every(receipt =>
      receipt.utilityEvaluatorIdentity.sourceSha256 === originalUtilitySourceSha256));

    runner.terminalUtilityEvaluatorSourceSha256 = alternateUtilitySourceSha256;
    const utilityCacheChanged = Ensemble.runOpponentPolicyEnsemble(utilityCacheOptions);
    assert.equal(utilityCacheChanged.diagnostics.performance.cellResultCache.hits, 0,
      'a changed terminal-utility source identity must invalidate every previously cached cell');
    assert.equal(utilityCacheChanged.diagnostics.performance.cellResultCache.misses, 2);
    assert.ok(utilityCacheChanged.diagnostics.performance.schedule.nextCursor);
    assert.ok(utilityCacheChanged.evaluation.worldCells.every(cell =>
      cell.utilityEvaluatorIdentity.sourceSha256 === alternateUtilitySourceSha256));
    const changedUtilityReceipts = utilityCacheChanged.evaluation.worldCells.flatMap(cell =>
      cell.candidateOutcomes.map(row => row.continuationReceipt).filter(Boolean));
    assert.equal(changedUtilityReceipts.length, originalUtilityReceipts.length);
    assert.ok(changedUtilityReceipts.every(receipt =>
      receipt.utilityEvaluatorIdentity.sourceSha256 === alternateUtilitySourceSha256),
    'every newly issued continuation receipt must carry the changed utility implementation identity');

    assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
      ...utilityCacheOptions,
      resumeCursor: utilityCacheOriginal.diagnostics.performance.schedule.nextCursor
    }), error => error?.code === 'R824_SCHEDULE_CURSOR_INPUT_MISMATCH',
    'a resume cursor from a prior terminal-utility implementation must not resume the changed schedule');
  } finally {
    runner.terminalUtilityEvaluatorSourceSha256 = originalUtilitySourceSha256;
  }

  const pagedCells = [...pageOne.evaluation.worldCells,
    ...pageTwoReplay.evaluation.worldCells, ...pageThree.evaluation.worldCells];
  const pagedKeys = pagedCells.map(cell => JSON.stringify([
    cell.worldId,
    cell.opponentPolicyIdentity.id,
    cell.opponentPolicyIdentity.version,
    cell.opponentPolicyIdentity.configSha256
  ]));
  assert.equal(new Set(pagedKeys).size, 4,
    'all four world-policy cells must be delivered exactly once after retry');
  assert.equal(new Set(pagedCells.flatMap(cell => cell.candidateOutcomes.map(row =>
    row.candidateHandle))).size, 2,
    'the exact same own candidate handles must be present across every page');
  assert.ok(pagedCells.every(cell => cell.candidateOutcomes.length === rootActions.length));
  assert.equal(pageThree.evaluation.coverage.gridComplete, false,
    'a retry page remains explicitly partial; consumers must aggregate the pages before whole-grid use');
  const wrongIdentity = descriptor('policy-wrong',
  DIGEST('4'),
  'candidate:0');
  wrongIdentity.createPolicy = () => makePolicy('different-id',
  '1',
  DIGEST('4'),
  'candidate:0');
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: DIGEST('9'),
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxCells: 2
  }),
  error => error && error.code === 'R824_DECISION_POINT_CANDIDATE_DIGEST_MISMATCH');
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions.slice().reverse(),
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxCells: 2
  }),
  error => error?.code === 'R824_DECISION_POINT_CANDIDATE_DIGEST_MISMATCH',
  'reordering the independently verified root candidate set must not preserve the decision-point binding');
  const substitutedTargetRootActions = rootActions.map((action, index) => index === 0
    ? { ...action, targetId: 'enemy-substituted-target' } : action);
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: substitutedTargetRootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxCells: 2
  }),
  error => error?.code === 'R824_DECISION_POINT_CANDIDATE_DIGEST_MISMATCH',
  'substituting a candidate action must invalidate the exact decision-point candidate-set digest');
  const duplicateRootActions = [rootActions[0], structuredClone(rootActions[0])];
  const duplicateCandidateSetSha256 = runner.hashJson(duplicateRootActions);
  const duplicateDecisionPointIdentity = {
    ...decisionPointIdentity,
    candidateSetSha256: duplicateCandidateSetSha256
  };
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: duplicateRootActions,
    verifiedRootCandidateSetSha256: duplicateCandidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity: duplicateDecisionPointIdentity,
    maxCells: 2
  }),
  error => error?.code === 'R824_ROOT_CANDIDATE_SET_DUPLICATE',
  'execution-equivalent duplicate candidate identities must be rejected even when the raw action-array digest matches');
  const changedOwnSide = worlds.map((world,
  index) => index === 0 ? world: ({
    ...world,
    scenario: {
      ...world.scenario,
      initialState: world.scenario.initialState.map(unit => unit.side === 'ally' ? {
        ...unit,
        hp: 99
      }
      : unit)
    }
  }));
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds: changedOwnSide,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxCells: 2
  }),
  error => error && error.code === 'R824_CONTROLLED_SIDE_STATE_MISMATCH');
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: [wrongIdentity,
    policies[1]],
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxCells: 2
  }),
  error => error && error.code === 'R824_POLICY_IDENTITY_MISMATCH');
  const r376 = Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-r376-test',
    version: 'r376-fixture',
    seed: 824,
    defaultProfile: {
      rotationSlots: ['Slash']
    }
  });
  const r376a = r376.createPolicy();
  const r376b = r376.createPolicy();
  assert.equal(r376a.id,
  r376.id);
  assert.equal(r376b.configSha256,
  r376.configSha256);
  assert.notEqual(r376a,
  r376b);

  const observedRows = ['Judgment Bash', 'Slash', 'Judgment Bash', 'Slash'].map((skillName, index) => {
    const timeoutLogId = 1000 + index * 2;
    const turnNo = 10 + index;
    return {
      actionAutoFlag: index % 2 === 0 ? false : true,
      explicitTimeoutMessage: true,
      controllerEvidence: 'explicit_same_actor_same_turn_timeout_message',
      matchId: 'fixture-match-r378-private',
      actorId: 'fixture-actor-r378-private',
      timeoutActorId: 'fixture-actor-r378-private',
      turnNo,
      timeoutTurnNo: turnNo,
      timeoutLogId,
      logId: timeoutLogId + 1,
      timestamp: 1500 + index,
      actorClass: 'Warrior',
      mode: 'team',
      skillName,
      tokensBefore: 50,
      resourceBefore: 0,
      resourceMax: 100,
      kind: 'atk'
    };
  });
  const observedPolicySet = Ensemble.createR378ObservedGameAiPolicyDescriptors({
    idPrefix: 'r824-r378-observed-fixture',
    actorRef: 'self:1',
    traceRows: observedRows,
    sourceEvidenceRef: 'fixture://r378-explicit-timeout-rotation',
    sourceEvidenceSha256: DIGEST('7'),
    sourceEvidenceClass: 'simulator_assumption',
    sourceTraceCutoff: {
      exclusiveLogId: 1100,
      turnNo: 20,
      timestamp: 2000
    },
    side: 'foe',
    defaultProfile: { rotationSlots: ['Slash'] }
  });
  assert.equal(observedPolicySet.schema,
    'veyra.r378.observed_timeout_ai_behavior_policy_set.v3');
  assert.equal(observedPolicySet.admission.status, 'explicit_timeout_ai_action_candidate');
  assert.equal(observedPolicySet.admission.explicitTimeoutRows, observedRows.length);
  assert.equal(observedPolicySet.admission.actionAutoFlagIsNonAuthoritative, true);
  assert.equal(observedPolicySet.inference.enumerationComplete, true);
  assert.equal(observedPolicySet.inference.candidatesTested, 6);
  assert.equal(observedPolicySet.inference.skipVariantsTested, 6);

  // R378 also carries observed target-choice context into explicit R376
  // target-rule alternatives. Candidate inventories are decision-time
  // observations bound to the same selected target on each source action.
  const observedTargetCandidates = [
    { key: 'source-target-a', hp: 25, slot: 1, role: 'Warrior' },
    { key: 'source-target-b', hp: 100, slot: 2, role: 'Mage' },
    { key: 'source-target-c', hp: 65, slot: 3, role: 'Cleric' }
  ];
  const observedTargetCandidateSetSha256 = runner.hashJson(observedTargetCandidates);
  const targetObservedRows = observedRows.map((row, index) => {
    const targetKey = index % 2 === 0 ? 'source-target-a' : 'source-target-b';
    return {
      ...row,
      targetId: targetKey,
      targetObservation: {
        schema: 'veyra.r378.observed_target_decision.v1',
        candidateSetSha256: observedTargetCandidateSetSha256,
        candidates: observedTargetCandidates,
        targetKey
      }
    };
  });
  const targetPolicySet = Ensemble.createR378ObservedGameAiPolicyDescriptors({
    idPrefix: 'r824-r378-target-alternatives-fixture',
    actorRef: 'self:1',
    traceRows: targetObservedRows,
    sourceEvidenceRef: 'fixture://r378-observed-target-decisions',
    sourceEvidenceSha256: DIGEST('c'),
    sourceEvidenceClass: 'simulator_assumption',
    sourceTraceCutoff: {
      exclusiveLogId: 1100,
      turnNo: 20,
      timestamp: 2000
    },
    side: 'foe',
    defaultProfile: { rotationSlots: ['Slash'] }
  });
  assert.equal(targetPolicySet.targetBehavior.status, 'observed_target_rule_alternatives');
  assert.equal(targetPolicySet.targetBehavior.targetedAttackCount, targetObservedRows.length);
  assert.equal(targetPolicySet.targetBehavior.observedDecisionCount, targetObservedRows.length);
  assert.equal(targetPolicySet.targetBehavior.informativeDecisionCount, targetObservedRows.length);
  assert.equal(targetPolicySet.targetBehavior.decisionCoverageComplete, true);
  assert.equal(targetPolicySet.targetBehavior.posteriorWeightsExposed, false);
  assert.equal(targetPolicySet.targetBehavior.worldProbabilitiesAssigned, false);
  assert.equal(targetPolicySet.targetBehavior.alternatives.length, 7);
  assert.deepEqual(
    targetPolicySet.targetBehavior.alternatives.map(row => row.rank),
    [1, 2, 3, 4, 5, 6, 7]
  );
  assert.equal(
    targetPolicySet.inference.hypothesisCount,
    targetPolicySet.inference.rotationHypothesisCount * 7
  );
  assert.equal(targetPolicySet.policies.length, targetPolicySet.inference.hypothesisCount);
  assert.equal(targetPolicySet.worldProbabilitiesAssigned, false);

  const incompleteTargetRows = targetObservedRows.map((row, index) => {
    if (index !== 1) return row;
    const copy = { ...row };
    delete copy.targetObservation;
    return copy;
  });
  const incompleteTargetPolicySet = Ensemble.createR378ObservedGameAiPolicyDescriptors({
    idPrefix: 'r824-r378-target-incomplete-fixture',
    actorRef: 'self:1',
    traceRows: incompleteTargetRows,
    sourceEvidenceRef: 'fixture://r378-target-incomplete',
    sourceEvidenceSha256: DIGEST('9'),
    sourceEvidenceClass: 'simulator_assumption',
    sourceTraceCutoff: { exclusiveLogId: 1100, turnNo: 20, timestamp: 2000 },
    side: 'foe',
    defaultProfile: { rotationSlots: ['Slash'] }
  });
  assert.equal(incompleteTargetPolicySet.targetBehavior.status,
    'incomplete_decision_observations');
  assert.equal(incompleteTargetPolicySet.targetBehavior.observedDecisionCount,
    targetObservedRows.length - 1);
  assert.equal(incompleteTargetPolicySet.targetBehavior.targetedAttackCount,
    targetObservedRows.length);
  assert.equal(incompleteTargetPolicySet.targetBehavior.decisionCoverageComplete, false);
  assert.equal(incompleteTargetPolicySet.inference.targetPolicyAlternativeCount, 0);
  assert.equal(incompleteTargetPolicySet.policies.length,
    incompleteTargetPolicySet.inference.rotationHypothesisCount,
    'partial target traces must not create target-policy alternatives');

  const singletonTargetRows = targetObservedRows.map(row => ({
    ...row,
    targetObservation: {
      ...row.targetObservation,
      candidates: [row.targetObservation.candidates.find(candidate =>
        candidate.key === row.targetObservation.targetKey)],
      candidateSetSha256: runner.hashJson([
        row.targetObservation.candidates.find(candidate =>
          candidate.key === row.targetObservation.targetKey)
      ])
    }
  }));
  const singletonTargetPolicySet = Ensemble.createR378ObservedGameAiPolicyDescriptors({
    idPrefix: 'r824-r378-singleton-target-fixture',
    actorRef: 'self:1',
    traceRows: singletonTargetRows,
    sourceEvidenceRef: 'fixture://r378-singleton-target',
    sourceEvidenceSha256: DIGEST('a'),
    sourceEvidenceClass: 'simulator_assumption',
    sourceTraceCutoff: { exclusiveLogId: 1100, turnNo: 20, timestamp: 2000 },
    side: 'foe',
    defaultProfile: { rotationSlots: ['Slash'] }
  });
  assert.equal(singletonTargetPolicySet.targetBehavior.status,
    'insufficient_informative_observations');
  assert.equal(singletonTargetPolicySet.targetBehavior.informativeDecisionCount, 0);
  assert.equal(singletonTargetPolicySet.inference.targetPolicyAlternativeCount, 0);

  const serializedTargetPolicySet = JSON.stringify(targetPolicySet);
  assert.ok(!serializedTargetPolicySet.includes('source-target-a'));
  assert.ok(!serializedTargetPolicySet.includes('source-target-b'));
  assert.ok(!serializedTargetPolicySet.includes('source-target-c'));

  const targetPolicyInput = {
    observation: {
      perspective: { actorRef: 'self:1' },
      units: [
        { ref: 'self:1', side: 'self', public: {} },
        { ref: 'opponent:1', side: 'opponent', public: {
          alive: true, hp: 25, maxHP: 100, role: 'Warrior'
        } },
        { ref: 'opponent:2', side: 'opponent', public: {
          alive: true, hp: 100, maxHP: 100, role: 'Mage'
        } },
        { ref: 'opponent:3', side: 'opponent', public: {
          alive: true, hp: 65, maxHP: 100, role: 'Cleric'
        } }
      ]
    },
    candidates: [
      { handle: 'candidate:jb-target-1', skill: 'Judgment Bash', kind: 'atk', target: 'opponent:1' },
      { handle: 'candidate:jb-target-2', skill: 'Judgment Bash', kind: 'atk', target: 'opponent:2' },
      { handle: 'candidate:jb-target-3', skill: 'Judgment Bash', kind: 'atk', target: 'opponent:3' }
    ],
    ply: 0
  };
  const lowestTargetHypothesis = targetPolicySet.hypotheses.find(hypothesis =>
    hypothesis.targetType === 'st_low'
      && JSON.stringify(hypothesis.rotationSlots)
        === JSON.stringify(['Judgment Bash', 'Slash'])
  );
  const highestTargetHypothesis = targetPolicySet.hypotheses.find(hypothesis =>
    hypothesis.targetType === 'st_high'
      && JSON.stringify(hypothesis.rotationSlots)
        === JSON.stringify(['Judgment Bash', 'Slash'])
  );
  assert.ok(lowestTargetHypothesis);
  assert.ok(highestTargetHypothesis);
  assert.equal(targetPolicySet.inference.targetPolicyAlternativeCount, 7);
  const lowestTargetPolicy = targetPolicySet.policies[
    lowestTargetHypothesis.hypothesisIndex
  ].createPolicy();
  const highestTargetPolicy = targetPolicySet.policies[
    highestTargetHypothesis.hypothesisIndex
  ].createPolicy();
  const lowestTargetHandle = lowestTargetPolicy.selectAction(targetPolicyInput);
  const highestTargetHandle = highestTargetPolicy.selectAction(targetPolicyInput);
  assert.equal(lowestTargetHandle, 'candidate:jb-target-1');
  assert.equal(highestTargetHandle, 'candidate:jb-target-2',
    'different R376 target-rule hypotheses must produce different target selections');
  assert.equal(
    lowestTargetPolicy.snapshotState().actors['self:1'].rotationInference.schema,
    'veyra.r378.observed_timeout_ai_behavior_hypothesis.v3'
  );
  assert.equal(
    lowestTargetPolicy.snapshotState().actors['self:1'].targetType,
    'st_low'
  );
  assert.equal(
    highestTargetPolicy.snapshotState().actors['self:1'].targetType,
    'st_high'
  );

  const badTargetDigestRows = targetObservedRows.map((row, index) => index === 0
    ? { ...row, targetObservation: {
      ...row.targetObservation,
      candidateSetSha256: DIGEST('d')
    } }
    : row);
  assert.throws(() => Ensemble.createR378ObservedGameAiPolicyDescriptors({
    idPrefix: 'r824-r378-target-bad-digest',
    actorRef: 'self:1',
    traceRows: badTargetDigestRows,
    sourceEvidenceRef: 'fixture://r378-observed-target-bad-digest',
    sourceEvidenceSha256: DIGEST('e'),
    sourceEvidenceClass: 'simulator_assumption',
    sourceTraceCutoff: { exclusiveLogId: 1100, turnNo: 20, timestamp: 2000 },
    side: 'foe',
    defaultProfile: { rotationSlots: ['Slash'] }
  }), error => error.code === 'R378_OBSERVED_TARGET_CANDIDATE_SET_DIGEST_MISMATCH');
  const badTargetBindingRows = targetObservedRows.map((row, index) => index === 0
    ? { ...row, targetId: 'source-target-not-selected' }
    : row);
  assert.throws(() => Ensemble.createR378ObservedGameAiPolicyDescriptors({
    idPrefix: 'r824-r378-target-bad-binding',
    actorRef: 'self:1',
    traceRows: badTargetBindingRows,
    sourceEvidenceRef: 'fixture://r378-observed-target-bad-binding',
    sourceEvidenceSha256: DIGEST('f'),
    sourceEvidenceClass: 'simulator_assumption',
    sourceTraceCutoff: { exclusiveLogId: 1100, turnNo: 20, timestamp: 2000 },
    side: 'foe',
    defaultProfile: { rotationSlots: ['Slash'] }
  }), error => error.code === 'R378_OBSERVED_TARGET_ACTION_BINDING_MISMATCH');

  // R376 supports repeated skills in its saved rotation slots. R378 must
  // recover a repeated-slot pattern rather than only permutations.
  const repeatedObservedSkills = [
    'Judgment Bash', 'Judgment Bash', 'Slash',
    'Judgment Bash', 'Judgment Bash', 'Slash'
  ];
  const repeatedObservedRows = repeatedObservedSkills.map((skillName, index) => {
    const timeoutLogId = 2000 + index * 2;
    const turnNo = 30 + index;
    return {
      ...observedRows[0],
      timeoutLogId,
      logId: timeoutLogId + 1,
      turnNo,
      timeoutTurnNo: turnNo,
      timestamp: 2500 + index,
      skillName
    };
  });
  const repeatedPolicySet = Ensemble.createR378ObservedGameAiPolicyDescriptors({
    idPrefix: 'r824-r378-repeated-slot-fixture',
    actorRef: 'self:1',
    traceRows: repeatedObservedRows,
    sourceEvidenceRef: 'fixture://r378-repeated-slot-rotation',
    sourceEvidenceSha256: DIGEST('b'),
    sourceEvidenceClass: 'simulator_assumption',
    sourceTraceCutoff: {
      exclusiveLogId: 2200,
      turnNo: 40,
      timestamp: 3000
    },
    side: 'foe',
    defaultProfile: { rotationSlots: ['Slash'] }
  });
  assert.equal(repeatedPolicySet.schema,
    'veyra.r378.observed_timeout_ai_behavior_policy_set.v3');
  assert.equal(repeatedPolicySet.inference.enumerationComplete, true);
  assert.equal(repeatedPolicySet.inference.minimalSlotCount, 3);
  const repeatedHypothesis = repeatedPolicySet.hypotheses.find(hypothesis =>
    JSON.stringify(hypothesis.rotationSlots)
      === JSON.stringify(['Judgment Bash', 'Judgment Bash', 'Slash'])
  );
  assert.ok(repeatedHypothesis,
    'R378 must infer a valid R376 rotation with duplicate skill slots');
  assert.equal(repeatedPolicySet.inference.candidatesTested, 14);
  assert.equal(repeatedPolicySet.inference.skipVariantsTested, 14);

  const repeatedPolicyDescriptor = repeatedPolicySet.policies[
    repeatedHypothesis.hypothesisIndex
  ];
  const repeatedPolicyInstance = repeatedPolicyDescriptor.createPolicy();
  const repeatedPolicyInput = {
    observation: {
      perspective: { actorRef: 'self:1' },
      units: [{ ref: 'self:1', side: 'self', public: {} }]
    },
    candidates: [
      { handle: 'candidate:slash', skill: 'Slash', kind: 'atk' },
      { handle: 'candidate:judgment-bash', skill: 'Judgment Bash', kind: 'atk' }
    ],
    ply: 0
  };
  const repeatedPolicySelections = repeatedObservedSkills.map((_skillName, ply) =>
    repeatedPolicyInstance.selectAction({ ...repeatedPolicyInput, ply })
  );
  assert.deepEqual(repeatedPolicySelections, [
    'candidate:judgment-bash', 'candidate:judgment-bash', 'candidate:slash',
    'candidate:judgment-bash', 'candidate:judgment-bash', 'candidate:slash'
  ], 'a policy built from the inferred duplicate-slot rotation must retain its six-action cycle');
  assert.ok(repeatedPolicySet.policies.every(policy =>
    policy.version === 'r378-observed-timeout-ai-behavior-hypotheses-v5'
  ));
  assert.equal(repeatedPolicySet.worldProbabilitiesAssigned, false);
  assert.ok(observedPolicySet.inference.hypothesisCount > 0);
  assert.equal(observedPolicySet.policies.length, observedPolicySet.inference.hypothesisCount);
  assert.equal(observedPolicySet.worldProbabilitiesAssigned, false);
  assert.equal(observedPolicySet.inference.hypothesisWeightsExposed, false);
  assert.equal(observedPolicySet.actorMapping.otherActorsUseExplicitDefaultProfile, true);
  const serializedObservedPolicySet = JSON.stringify(observedPolicySet);
  assert.ok(!serializedObservedPolicySet.includes('fixture-match-r378-private'));
  assert.ok(!serializedObservedPolicySet.includes('fixture-actor-r378-private'));
  const observedPolicyInput = {
    observation: {
      perspective: { actorRef: 'self:1' },
      units: [{ ref: 'self:1', side: 'self', public: {} }]
    },
    candidates: [
      { handle: 'candidate:slash', skill: 'Slash', kind: 'atk' },
      { handle: 'candidate:judgment-bash', skill: 'Judgment Bash', kind: 'atk' }
    ],
    ply: 0
  };
  for (const hypothesis of observedPolicySet.hypotheses) {
    const descriptor = observedPolicySet.policies[hypothesis.hypothesisIndex];
    assert.equal(descriptor.id, hypothesis.policyId);
    const policyInstance = descriptor.createPolicy();
    const baseline = policyInstance.snapshotState();
    const selectedHandle = policyInstance.selectAction(observedPolicyInput);
    const expectedSkill = hypothesis.rotationSlots[0];
    assert.equal(selectedHandle, expectedSkill === 'Slash'
      ? 'candidate:slash' : 'candidate:judgment-bash');
    policyInstance.restoreState(baseline);
    assert.equal(policyInstance.selectAction(observedPolicyInput), selectedHandle,
      'R378-derived R376 policy state must restore exactly for common-root branches');
    const otherActorInput = {
      ...observedPolicyInput,
      observation: {
        ...observedPolicyInput.observation,
        perspective: { actorRef: 'self:2' },
        units: [{ ref: 'self:2', side: 'self', public: {} }]
      }
    };
    assert.equal(policyInstance.selectAction(otherActorInput), 'candidate:slash',
      'an inferred actor-specific pattern must not leak to another simulator actor');
  }
  const flagOnlyRows = observedRows.map(row => ({
    ...row,
    explicitTimeoutMessage: false,
    controllerEvidence: 'action_auto_flag_only'
  }));
  assert.throws(() => Ensemble.createR378ObservedGameAiPolicyDescriptors({
    idPrefix: 'r824-r378-flag-only',
    actorRef: 'self:1',
    traceRows: flagOnlyRows,
    sourceEvidenceRef: 'fixture://r378-flag-only',
    sourceEvidenceSha256: DIGEST('8'),
    sourceEvidenceClass: 'simulator_assumption',
    sourceTraceCutoff: { exclusiveLogId: 1100, turnNo: 20, timestamp: 2000 },
    defaultProfile: { rotationSlots: ['Slash'] }
  }), error => error.code === 'R378_OBSERVED_POLICY_TRACE_NOT_QUALIFIED',
  'actionAutoFlag alone must never establish a timeout-to-Battle-AI trace');
  const afterCutoffRows = observedRows.map((row, index) => index === observedRows.length - 1
    ? { ...row, timeoutLogId: 1200, logId: 1201, timestamp: 2100 }
    : row);
  assert.throws(() => Ensemble.createR378ObservedGameAiPolicyDescriptors({
    idPrefix: 'r824-r378-after-cutoff',
    actorRef: 'self:1',
    traceRows: afterCutoffRows,
    sourceEvidenceRef: 'fixture://r378-after-cutoff',
    sourceEvidenceSha256: DIGEST('9'),
    sourceEvidenceClass: 'simulator_assumption',
    sourceTraceCutoff: { exclusiveLogId: 1100, turnNo: 20, timestamp: 2000 },
    defaultProfile: { rotationSlots: ['Slash'] }
  }), error => error.code === 'R378_OBSERVED_POLICY_TRACE_AFTER_CUTOFF',
  'post-cutoff actions must not leak into decision-time behavior inference');
  let r378GetterCalls = 0;
  const accessorRow = { ...observedRows[0] };
  Object.defineProperty(accessorRow, 'skillName', {
    enumerable: true,
    get() { r378GetterCalls += 1; return 'Judgment Bash'; }
  });
  assert.throws(() => Ensemble.createR378ObservedGameAiPolicyDescriptors({
    idPrefix: 'r824-r378-accessor',
    actorRef: 'self:1',
    traceRows: [accessorRow, ...observedRows.slice(1)],
    sourceEvidenceRef: 'fixture://r378-accessor',
    sourceEvidenceSha256: DIGEST('a'),
    sourceEvidenceClass: 'simulator_assumption',
    sourceTraceCutoff: { exclusiveLogId: 1100, turnNo: 20, timestamp: 2000 },
    defaultProfile: { rotationSlots: ['Slash'] }
  }), error => error.code === 'R378_OBSERVED_POLICY_TRACE_INVALID',
  'accessor-backed source rows must fail before the getter is invoked');
  assert.equal(r378GetterCalls, 0);
  assert.throws(() => Ensemble.createR378ObservedGameAiPolicyDescriptors({
    idPrefix: 'r824-r378-unmapped',
    actorRef: 'source-actor-r378-private',
    traceRows: observedRows,
    sourceEvidenceRef: 'fixture://r378-unmapped',
    sourceEvidenceSha256: DIGEST('b'),
    sourceEvidenceClass: 'simulator_assumption',
    sourceTraceCutoff: { exclusiveLogId: 1100, turnNo: 20, timestamp: 2000 },
    defaultProfile: { rotationSlots: ['Slash'] }
  }), error => error.code === 'R378_OBSERVED_POLICY_ACTOR_MAPPING_INVALID',
  'historical source actor identities require an explicit structural simulator actor mapping');

  const component = (id,
  digest) => () => ({
    id,
    version: '1',
    configSha256: digest,
    selectAction: () => 'candidate:0',
    snapshotState: () => ({
      cursor: 0
    }),
    restoreState: state => assert.equal(state.cursor,
    0)
  });
  const r377 = Ensemble.createR377OpponentPolicyDescriptor({
    id: 'r824-r377-test',
    version: 'r377-fixture',
    engineActorRef: 'self:1',
    rosterSize: 1,
    enginePolicyFactory: component('engine-component',
    DIGEST('5')),
    gameManagedPolicyFactory: component('game-managed-component',
    DIGEST('6'))
  });
  const r377Instance = r377.createPolicy();
  assert.equal(r377Instance.id,
  r377.id);
  assert.equal(r377Instance.configSha256,
  r377.configSha256);
  // The current #823 v1.6 shape is deliberately not simulatable: actor
  // Engine fields are missing, and the source exposes no exclusive action/event
  // cursor. Reject it before a scenario or policy branch is constructed.
  const current823NotReadyWorld = {
    id: 'opponent-world:test-not-ready',
    matchId: '7001',
    decisionCursor: { turnNo: 7, actionIndex: null, eventOrder: null },
    decisionPointIdentity: null,
    simulatable: false,
    controlledActorProfile: {
      missingEngineFields: ['attackCore', 'attackEquipment', 'petAttackContribution',
        'defenseCore', 'defenseEquipment', 'petDefenseContribution', 'petDefenseRaw']
    }
  };
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds: [current823NotReadyWorld, current823NotReadyWorld],
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxCells: 2
  }), error => error.code === 'R824_WORLD_NOT_SIMULATABLE'
    && error.missingEngineFields.includes('attackCore')
    && error.missingEngineFields.includes('defenseCore'));

  const syntheticWorldWithRealIdentity = {
    ...worlds[0],
    worldIdentity: { worldId: worlds[0].worldId }
  };
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds: [syntheticWorldWithRealIdentity, worlds[1]],
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxCells: 2
  }), error => error.code === 'R824_SYNTHETIC_WORLD_IDENTITY_FORBIDDEN');

  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    maxTotalBranches: rootActions.length - 1,
    maxCells: 4
  }), error => error.code === 'R824_BRANCH_BUDGET_TOO_SMALL'
    && error.requiredBranches === rootActions.length,
  'the aggregate branch budget must be large enough for one complete fixed candidate cell');

  const aggregateBudgetPages = [];
  let aggregateBudgetCursor = null;
  for (let pageIndex = 0; pageIndex < worlds.length * policies.length; pageIndex += 1) {
    const page = Ensemble.runOpponentPolicyEnsemble({
      worlds,
      opponentPolicies: policies,
      legalActionsProvider: testLegalActionsProvider,
      verifiedRootLegalActions: rootActions,
      verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
      legalActionProviderIdentity,
      beliefProviderIdentity,
      decisionPointIdentity,
      continuationPolicy: 'material_baseline',
      horizonPlies: 8,
      maxCandidates: 2,
      maxCells: 4,
      maxTotalBranches: rootActions.length,
      resumeCursor: aggregateBudgetCursor
    });
    assert.ok(page.diagnostics.performance.workload.branchBudgetUsed <= rootActions.length,
      'the aggregate number of candidate branches must never exceed the per-call budget');
    assert.equal(page.diagnostics.performance.workload.branchBudgetLimit, rootActions.length);
    assert.equal(page.diagnostics.performance.workload.branchBudgetUsed,
      (page.diagnostics.performance.workload.completedCellCount
        + page.diagnostics.performance.workload.omittedCellCount) * rootActions.length,
      'completed and failed whole cells must account for the reserved branch budget');
    assert.equal(page.diagnostics.performance.schedule.branchBudgetUsed,
      page.diagnostics.performance.workload.branchBudgetUsed);
    aggregateBudgetPages.push(page);
    aggregateBudgetCursor = page.diagnostics.performance.schedule.nextCursor;
    if (aggregateBudgetCursor === null) break;
  }
  const aggregateBudgetCells = aggregateBudgetPages.flatMap(page => page.evaluation.worldCells);
  const aggregateBudgetCellKeys = aggregateBudgetCells.map(cell => JSON.stringify([
    cell.worldId,
    cell.opponentPolicyIdentity.id,
    cell.opponentPolicyIdentity.version,
    cell.opponentPolicyIdentity.configSha256
  ]));
  assert.equal(aggregateBudgetCellKeys.length, worlds.length * policies.length,
    'every world/policy cell must complete across budget-limited pages');
  assert.equal(new Set(aggregateBudgetCellKeys).size, aggregateBudgetCellKeys.length,
    'budget-deferred cells must be retried exactly once, without duplicate results');
  assert.ok(aggregateBudgetPages[0].diagnostics.performance.schedule.branchBudgetDeferredCellCount > 0,
    'cells that do not fit the aggregate budget remain pending rather than running over budget');
  assert.equal(aggregateBudgetPages[0].diagnostics.performance.schedule.nextCursor.pendingCellKeys.length,
    worlds.length * policies.length - 1,
    'the first budget-limited page must retain every unexecuted cell in its resume cursor');
  assert.equal(aggregateBudgetPages[aggregateBudgetPages.length - 1]
    .diagnostics.performance.schedule.nextCursor, null,
  'the final page exhausts the deferred schedule after every cell is delivered');
  assert.ok(aggregateBudgetPages.every(page =>
    page.evaluation.worldCells.every(cell => cell.candidateOutcomes.length === rootActions.length)
  ), 'no cell may be partially emitted to fit the branch budget');

  // R173 ranked rows and trace indexes are a second identity boundary:
  // a correct rootLegalActions array alone is not enough if a returned ranked
  // utility row can be relabelled or pointed at another branch trace.
  const validTestRunComparison = runner.runCounterfactualActionComparison;
  const adversarialEnsembleOptions = {
    worlds,
    opponentPolicies: policies,
    legalActionsProvider: testLegalActionsProvider,
    verifiedRootLegalActions: rootActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    continuationPolicy: 'material_baseline',
    horizonPlies: 8,
    maxCandidates: 2,
    maxCells: 1
  };
  for (const [label, corruptRankedRow] of [
    ['ranked actionKey', row => ({ ...row, actionKey: DIGEST('9') })],
    ['nested rootAction.actionKey', row => ({
      ...row, rootAction: { actionKey: DIGEST('8') }
    })],
    ['ranked traceIndex', row => ({ ...row, traceIndex: 1 })]
  ]) {
    runner.runCounterfactualActionComparison = args => {
      const comparison = validTestRunComparison(args);
      const decision = comparison.decisions[0];
      const rankedActions = decision.rankedActions.slice();
      rankedActions[0] = corruptRankedRow(rankedActions[0]);
      return {
        ...comparison,
        decisions: comparison.decisions.map((value, index) => index === 0
          ? { ...value, rankedActions } : value)
      };
    };
    assert.throws(
      () => Ensemble.runOpponentPolicyEnsemble(adversarialEnsembleOptions),
      error => error?.code === 'R824_ROOT_CANDIDATE_SET_MISMATCH',
      'the producer must reject a corrupted R173 ' + label + ' before publishing/caching its cell'
    );
  }
  runner.runCounterfactualActionComparison = validTestRunComparison;

  process.stdout.write('R824 opponent policy ensemble contract passed (synthetic orchestration fixtures and fail-closed #823 readiness boundary; no source legality, WPR, or production qualification).\n');
} finally {
  runner.validateScenario = realValidateScenario;
  runner.runCounterfactualActionComparison = realRunComparison;
  runner.hashJson = realHashJson;
}
