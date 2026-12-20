'use strict';

const GameAI = __require('training/opponents/game_ai_behavior_policy_r376.js');
const Runner = __require('src/strategy/strategic_counterfactual_runner.js');

const POLICY_SCHEMA = 'veyra.opponent.r396_aegis_recipient_vulnerability_policy.v1';
const POLICY_VERSION = 'r396-aegis-recipient-vulnerability-priority-v1';
const BASE_POLICY_VERSION = 'r376-r396-aegis-recipient-baseline-v1';
const MAX_OBSERVATION_UNITS = 128;
const MAX_LEGAL_CANDIDATES = 256;

function fail(code, message) {
  const error = new TypeError(message);
  error.code = code;
  throw error;
}

function readOwnData(record, key) {
  if (!record || typeof record !== 'object') return { valid: false, value: undefined };
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(record, key);
  } catch (_error) {
    return { valid: false, value: undefined };
  }
  if (!descriptor || descriptor.enumerable !== true
      || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    return { valid: false, value: undefined };
  }
  return { valid: true, value: descriptor.value };
}

function denseOwnDataArray(value, label, maximumLength) {
  if (!Array.isArray(value)) return null;
  let prototype;
  let lengthDescriptor;
  let keys;
  try {
    prototype = Object.getPrototypeOf(value);
    lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
    keys = Reflect.ownKeys(value);
  } catch (_error) {
    return null;
  }
  if (prototype !== Array.prototype || !lengthDescriptor
      || !Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
      || !Number.isSafeInteger(lengthDescriptor.value)
      || lengthDescriptor.value < 0 || lengthDescriptor.value > maximumLength
      || keys.length !== lengthDescriptor.value + 1) return null;
  const length = lengthDescriptor.value;
  const result = [];
  for (let index = 0; index < length; index += 1) {
    const descriptor = readOwnData(value, String(index));
    if (!descriptor.valid) return null;
    result.push(descriptor.value);
  }
  return result;
}

function snapshotOptions(options) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    fail('R396_POLICY_OPTIONS_INVALID', 'R396 options must be a plain own-data record');
  }
  let prototype;
  let keys;
  try {
    prototype = Object.getPrototypeOf(options);
    keys = Reflect.ownKeys(options);
  } catch (_error) {
    fail('R396_POLICY_OPTIONS_INVALID', 'R396 options could not be inspected');
  }
  if (prototype !== Object.prototype && prototype !== null) {
    fail('R396_POLICY_OPTIONS_INVALID', 'R396 options must be a plain own-data record');
  }
  const allowed = new Set(['id', 'seed']);
  const snapshot = {};
  for (const key of keys) {
    if (typeof key !== 'string' || !allowed.has(key)) {
      fail('R396_POLICY_OPTIONS_INVALID', 'R396 options contain an unsupported field');
    }
    const descriptor = readOwnData(options, key);
    if (!descriptor.valid) {
      fail('R396_POLICY_OPTIONS_INVALID', 'R396 option ' + key + ' must be an enumerable own-data property');
    }
    snapshot[key] = descriptor.value;
  }
  const id = snapshot.id === undefined ? 'veyra-r396-aegis-recipient-vulnerability-policy' : snapshot.id;
  const seed = snapshot.seed === undefined ? 39601 : snapshot.seed;
  if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/.test(id)) {
    fail('R396_POLICY_OPTIONS_INVALID', 'R396 id must be a stable short identifier');
  }
  if (!['number', 'string', 'boolean'].includes(typeof seed)
      || (typeof seed === 'number' && !Number.isFinite(seed))) {
    fail('R396_POLICY_OPTIONS_INVALID', 'R396 seed must be a finite primitive');
  }
  return { id, seed };
}

function observationRecipientHealth(input) {
  const observationField = readOwnData(input, 'observation');
  if (!observationField.valid) return null;
  const observation = observationField.value;
  const perspectiveField = readOwnData(observation, 'perspective');
  const unitsField = readOwnData(observation, 'units');
  if (!perspectiveField.valid || !unitsField.valid) return null;
  const actorRefField = readOwnData(perspectiveField.value, 'actorRef');
  if (!actorRefField.valid || typeof actorRefField.value !== 'string') return null;
  const units = denseOwnDataArray(unitsField.value, 'observation.units', MAX_OBSERVATION_UNITS);
  if (!units || units.length < 2) return null;
  const byRef = new Map();
  for (const unit of units) {
    const refField = readOwnData(unit, 'ref');
    const sideField = readOwnData(unit, 'side');
    if (!refField.valid || typeof refField.value !== 'string'
        || !sideField.valid || typeof sideField.value !== 'string'
        || byRef.has(refField.value)) return null;
    byRef.set(refField.value, unit);
  }
  const actor = byRef.get(actorRefField.value);
  const actorSideField = readOwnData(actor, 'side');
  if (!actor || !actorSideField.valid) return null;
  return { byRef, actorRef: actorRefField.value, actorSide: actorSideField.value };
}

function recipientFraction(unit, actorSide) {
  const sideField = readOwnData(unit, 'side');
  const publicField = readOwnData(unit, 'public');
  if (!sideField.valid || sideField.value !== actorSide || !publicField.valid) return null;
  const aliveField = readOwnData(publicField.value, 'alive');
  const hpField = readOwnData(publicField.value, 'hp');
  const maxHpField = readOwnData(publicField.value, 'maxHP');
  if (!aliveField.valid || aliveField.value !== true
      || !hpField.valid || !maxHpField.valid
      || typeof hpField.value !== 'number' || !Number.isFinite(hpField.value)
      || typeof maxHpField.value !== 'number' || !Number.isFinite(maxHpField.value)
      || hpField.value <= 0 || maxHpField.value <= 0 || hpField.value > maxHpField.value) {
    return null;
  }
  return hpField.value / maxHpField.value;
}

function compareRecipientCandidates(left, right) {
  if (left.fractions.length !== right.fractions.length) {
    return right.fractions.length - left.fractions.length;
  }
  for (let index = 0; index < left.fractions.length; index += 1) {
    if (left.fractions[index] !== right.fractions[index]) {
      return left.fractions[index] - right.fractions[index];
    }
  }
  if (left.refsKey < right.refsKey) return -1;
  if (left.refsKey > right.refsKey) return 1;
  return left.handle < right.handle ? -1 : left.handle > right.handle ? 1 : 0;
}

function selectAegisRecipientCandidate(input, baselineHandle) {
  const candidateField = readOwnData(input, 'candidates');
  const candidates = candidateField.valid
    ? denseOwnDataArray(candidateField.value, 'input.candidates', MAX_LEGAL_CANDIDATES) : null;
  if (!candidates || candidates.length < 2) return baselineHandle;
  const selected = candidates.find(candidate => readOwnData(candidate, 'handle').value === baselineHandle);
  if (!selected) return baselineHandle;
  const skillField = readOwnData(selected, 'skill');
  const targetField = readOwnData(selected, 'target');
  if (!skillField.valid || skillField.value !== 'Aegis Intervention'
      || !targetField.valid || typeof targetField.value !== 'string') return baselineHandle;

  const context = observationRecipientHealth(input);
  if (!context) return baselineHandle;
  const siblings = [];
  for (const candidate of candidates) {
    const skill = readOwnData(candidate, 'skill');
    const target = readOwnData(candidate, 'target');
    if (!skill.valid || skill.value !== 'Aegis Intervention'
        || !target.valid || target.value !== targetField.value) continue;
    const handleField = readOwnData(candidate, 'handle');
    const refsField = readOwnData(candidate, 'aegisRecipientRefs');
    const recipientRefs = refsField.valid
      ? denseOwnDataArray(refsField.value, 'candidate.aegisRecipientRefs', 2) : null;
    if (!handleField.valid || typeof handleField.value !== 'string'
        || !recipientRefs || recipientRefs.length < 1 || recipientRefs.length > 2
        || recipientRefs.includes(context.actorRef)
        || new Set(recipientRefs).size !== recipientRefs.length) return baselineHandle;
    const fractions = [];
    for (const ref of recipientRefs) {
      if (typeof ref !== 'string') return baselineHandle;
      const unit = context.byRef.get(ref);
      if (!unit) return baselineHandle;
      const fraction = recipientFraction(unit, context.actorSide);
      if (fraction === null) return baselineHandle;
      fractions.push(fraction);
    }
    fractions.sort((left, right) => left - right);
    siblings.push({
      handle: handleField.value,
      refsKey: recipientRefs.slice().sort().join('|'),
      fractions
    });
  }
  if (siblings.length < 2) return baselineHandle;
  siblings.sort(compareRecipientCandidates);
  return siblings[0].handle;
}


function selectR396Action(basePolicy, input) {
  const baselineHandle = basePolicy.selectAction(input);
  return selectAegisRecipientCandidate(input, baselineHandle);
}

function createR396Policy(basePolicy, identity) {
  const policy = {
    id: identity.id,
    version: POLICY_VERSION,
    configSha256: identity.configSha256,
    selectAction(input) {
      return selectR396Action(basePolicy, input);
    },
    describe() {
      return Object.freeze({
        schema: POLICY_SCHEMA,
        policyFamily: 'r396_aegis_recipient_vulnerability_priority',
        selectionRule: identity.identityPayload.selectionRule,
        evidenceClass: 'simulator_assumption',
        probabilitiesAssigned: false,
        liveSubmissionAuthorized: false,
        qualification: 'simulator_assumption_only_not_observed_opponent_strategy_or_action_authority'
      });
    }
  };
  if (typeof basePolicy.snapshotState === 'function'
      && typeof basePolicy.restoreState === 'function') {
    policy.snapshotState = () => basePolicy.snapshotState();
    policy.restoreState = snapshot => basePolicy.restoreState(snapshot);
  }
  return Object.freeze(policy);
}

// Include every helper and policy-composition boundary that can change the
// accepted observation or selected candidate. Returning this frozen payload
// also lets the registered R824 test independently recompute configSha256.
function r396PolicyImplementationIdentity() {
  return Object.freeze({
    maxObservationUnits: MAX_OBSERVATION_UNITS,
    maxLegalCandidates: MAX_LEGAL_CANDIDATES,
    fail: String(fail),
    readOwnData: String(readOwnData),
    denseOwnDataArray: String(denseOwnDataArray),
    snapshotOptions: String(snapshotOptions),
    observationRecipientHealth: String(observationRecipientHealth),
    recipientFraction: String(recipientFraction),
    compareRecipientCandidates: String(compareRecipientCandidates),
    selectAegisRecipientCandidate: String(selectAegisRecipientCandidate),
    selectR396Action: String(selectR396Action),
    createR396Policy: String(createR396Policy),
    descriptorFactory: String(createR396AegisRecipientVulnerabilityPolicyDescriptor)
  });
}

function createR396AegisRecipientVulnerabilityPolicyDescriptor(options = {}) {
  const { id, seed } = snapshotOptions(options);
  const baseOptions = Object.freeze({
    id: id + '-r376-base',
    version: BASE_POLICY_VERSION,
    seed,
    defaultProfile: Object.freeze({
      rotationSlots: Object.freeze(['Aegis Intervention']),
      targetType: 'st_low'
    })
  });
  const firstBase = GameAI.createGameAiBehaviorPolicy(baseOptions);
  const identityPayload = {
    schema: POLICY_SCHEMA,
    id,
    version: POLICY_VERSION,
    seed,
    basePolicyConfigSha256: firstBase.configSha256,
    selectionRule: 'keep_r376_skill_and_enemy_target_choice_then_maximize_legal_aegis_recipient_count_and_minimize_sorted_current_hp_fractions',
    unknownStateRule: 'preserve_r376_baseline_choice_when_any_same_target_recipient_or_hp_tuple_is_unavailable'
  };
  const frozenIdentityPayload = Object.freeze({ ...identityPayload });
  const implementationIdentity = r396PolicyImplementationIdentity();
  const configSha256 = Runner.hashJson({
    ...frozenIdentityPayload,
    implementation: implementationIdentity
  });

  function createPolicy() {
    const base = GameAI.createGameAiBehaviorPolicy(baseOptions);
    return createR396Policy(base, {
      id,
      configSha256,
      identityPayload: frozenIdentityPayload
    });
  }

  return Object.freeze({
    id,
    version: POLICY_VERSION,
    configSha256,
    identityPayload: frozenIdentityPayload,
    implementationIdentity,
    createPolicy
  });
}

module.exports = Object.freeze({
  POLICY_SCHEMA,
  POLICY_VERSION,
  createR396AegisRecipientVulnerabilityPolicyDescriptor
});
