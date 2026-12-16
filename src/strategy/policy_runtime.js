'use strict';
const strategicPolicy = __require("src/strategy/strategic_policy.js");
const model = __require("training/models/r455/model.json");
const MODEL_ID = 'R455';
const MODEL_SHA256 = 'ea79917ba91fd1bbecfb6921f70308d716b4b776c29d1bec251cace00a8790e9';
if (!model || model.modelSha256 !== MODEL_SHA256 || model.featureNames?.length !== 66) {
  const error = new Error('R455 compact model artifact identity mismatch');
  error.code = 'VEYRA_RUNTIME_MODEL_IDENTITY_MISMATCH';
  throw error;
}
const slug = value => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const actorClassFeatures = model.featureNames.filter(name => name.startsWith('actorClass_'));
const skillFeatures = model.featureNames.filter(name => name.startsWith('skill_'));
const REQUIRED_ACTOR_FEATURE_FIELDS = Object.freeze([
  'hp', 'maxHP', 'shield', 'resource', 'resourceMax', 'tokens', 'tokensMax'
]);
const POSITIVE_ACTOR_FEATURE_MAXIMA = new Set(['maxHP', 'resourceMax', 'tokensMax']);

function collectUnknownActorFeatureInputs(actor) {
  const unknownInputs = [];
  if (!actor || typeof actor !== 'object' || Array.isArray(actor)) {
    return [{ field: 'actor', state: 'missing_actor_profile' }];
  }
  for (const field of REQUIRED_ACTOR_FEATURE_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(actor, field)) {
      unknownInputs.push({ field, state: 'missing' });
      continue;
    }
    const value = actor[field];
    if (value === null) {
      unknownInputs.push({ field, state: 'explicit_null' });
      continue;
    }
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      unknownInputs.push({ field, state: 'malformed' });
      continue;
    }
    if (POSITIVE_ACTOR_FEATURE_MAXIMA.has(field) && value <= 0) {
      unknownInputs.push({ field, state: 'nonpositive_maximum' });
    }
  }
  if (typeof actor.tokens === 'number' && Number.isFinite(actor.tokens)
      && typeof actor.tokensMax === 'number' && Number.isFinite(actor.tokensMax)
      && actor.tokens > actor.tokensMax) {
    unknownInputs.push({ field: 'tokens', state: 'exceeds_maximum' });
  }
  if (typeof actor.class !== 'string' || !actor.class.trim()) {
    unknownInputs.push({ field: 'class', state: 'missing_or_malformed' });
  } else if (!actorClassFeatures.includes('actorClass_' + slug(actor.class))) {
    unknownInputs.push({ field: 'class', state: 'not_in_model_vocabulary' });
  }
  return unknownInputs;
}

function throwActorFeatureKnownnessError(unknownInputs) {
  if (!unknownInputs.length) return;
  const error = new TypeError('R455 action-value features require complete, supported actor inputs and model vocabulary');
  error.code = 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE';
  error.unknownInputs = unknownInputs;
  throw error;
}

function buildActionValueFeatures(observation, candidate) {
  const units = Array.isArray(observation?.units) ? observation.units : [];
  const actorRef = observation?.perspective?.actorRef;
  const hasActorRef = typeof actorRef === 'string' && actorRef.trim().length > 0;
  const actorMatches = hasActorRef
    ? units.filter(unit => unit && typeof unit.ref === 'string' && unit.ref === actorRef)
    : [];
  const actor = actorMatches.length === 1 ? actorMatches[0] : null;
  const actorPublic = actor?.public;
  const unknownInputs = collectUnknownActorFeatureInputs(actorPublic);
  if (actorMatches.length !== 1) {
    unknownInputs.push({ field: 'actorRef', state: actorMatches.length ? 'ambiguous_actor_reference' : 'missing_actor_reference' });
  }
  // Living fractions are learned features, so unknown life state must not be
  // collapsed into "dead". Every observed unit needs an explicit boolean;
  // false is a known defeated state and true is a known living state.
  for (const unit of units) {
    if (!unit || typeof unit !== 'object' || Array.isArray(unit)) {
      unknownInputs.push({ field: 'alive', state: 'malformed_unit' });
      continue;
    }
    const publicState = unit.public;
    if (!publicState || typeof publicState !== 'object' || Array.isArray(publicState)) {
      unknownInputs.push({ field: 'alive', state: 'missing' });
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(publicState, 'alive')) {
      unknownInputs.push({ field: 'alive', state: 'missing' });
    } else if (publicState.alive === null) {
      unknownInputs.push({ field: 'alive', state: 'explicit_null' });
    } else if (typeof publicState.alive !== 'boolean') {
      unknownInputs.push({ field: 'alive', state: 'malformed' });
    }
  }
  const opponents = units.filter(unit => unit?.side === 'opponent' && unit.public?.alive === true);
  const own = units.filter(unit => unit?.side === 'self' && unit.public?.alive === true);
  const skill = typeof candidate?.skill === 'string' ? candidate.skill : (candidate?.skill?.name || candidate?.skillName || '');
  const skillFeature = 'skill_' + slug(skill);
  if (typeof skill !== 'string' || !skill.trim()) {
    unknownInputs.push({ field: 'skill', state: 'missing_or_malformed' });
  } else if (!skillFeatures.includes(skillFeature)) {
    unknownInputs.push({ field: 'skill', state: 'not_in_model_vocabulary' });
  }
  throwActorFeatureKnownnessError(unknownInputs);

  const target = String(candidate?.target || '');
  const targetCount = Array.isArray(candidate?.targets) && candidate.targets.length > 0
    ? candidate.targets.length
    : Number.isSafeInteger(candidate?.targetCount) && candidate.targetCount >= 0
      ? candidate.targetCount
      : typeof candidate?.target === 'string' && candidate.target.length > 0 ? 1 : 0;
  const features = {
    // The canonical native action catalog encodes attack skills as "atk".
    // Keep the R455 feature vocabulary's attack/native distinction aligned
    // with both the strategic observation projection and public catalog.
    isAttack: candidate?.kind === 'attack' || candidate?.kind === 'atk' ? 1 : 0,
    isNative: candidate?.kind === 'attack' || candidate?.kind === 'atk' ? 0 : 1,
    actorHpFraction: actorPublic.hp / actorPublic.maxHP,
    actorShieldFraction: actorPublic.shield / actorPublic.maxHP,
    actorResourceFraction: actorPublic.resource / actorPublic.resourceMax,
    actorTokenFraction: actorPublic.tokens / actorPublic.tokensMax,
    ownLivingFraction: own.length / Math.max(1, units.filter(unit => unit.side === 'self').length),
    opponentLivingFraction: opponents.length / Math.max(1, units.filter(unit => unit.side === 'opponent').length),
    targetIndex: Number((target.match(/:(\d+)$/) || [])[1] || 0),
    targetCount,
    is5v5: units.length === 10 ? 1 : 0
  };
  for (const feature of actorClassFeatures) features[feature] = feature === 'actorClass_' + slug(actorPublic.class) ? 1 : 0;
  for (const feature of skillFeatures) features[feature] = feature === skillFeature ? 1 : 0;
  return features;
}
function assertActorFeatureKnownness(input) {
  const roster = input.state?.combatants;
  const actorId = input.actorId == null ? '' : String(input.actorId);
  const matches = Array.isArray(roster) ? roster.filter(unit => unit && String(unit.id) === actorId) : [];
  const actor = matches.length === 1 ? matches[0] : null;
  const unknownInputs = collectUnknownActorFeatureInputs(actor);
  if (matches.length !== 1) {
    unknownInputs.push({ field: 'actor', state: matches.length ? 'ambiguous_actor_id' : 'missing_actor' });
  }
  throwActorFeatureKnownnessError(unknownInputs);
}
function chooseStrategicMove(input = {}) {
  assertActorFeatureKnownness(input);
  return strategicPolicy.chooseStrategicMove({
    ...input,
    actionValueModel: model,
    actionFeatureProvider: ({ observation, candidate } = {}) =>
      buildActionValueFeatures(observation, candidate)
  });
}
// Hypothesis worlds need to be ranked by mechanics that actually consume
// their changed combat state. R455's frozen action-value inputs intentionally
// omit opponent status details, so reusing its learned score here would make
// Poison/Aegis alternatives score identically. Keep the baseline policy
// unchanged and expose the deterministic Engine utility as a separate,
// explicitly heuristic hypothesis scorer.

const ALLOWED_AEGIS_OVERKILL_POLICIES = new Set([
  'cap_at_each_participant_hp',
  'redistribute_overflow_to_other_participant'
]);

function readHypothesisAegisOverkillPolicy(input) {
  const reject = message => {
    const error = new TypeError(message || 'hypothesis simulation policy is invalid');
    error.code = 'LIVE_HYPOTHESIS_SIMULATION_POLICY_INVALID';
    throw error;
  };
  let scenarioDescriptor;
  try {
    scenarioDescriptor = Object.getOwnPropertyDescriptor(input, 'hypothesisScenario');
  } catch (_) {
    reject('hypothesis scenario must be safely inspectable');
  }
  if (!scenarioDescriptor) return null;
  if (!Object.prototype.hasOwnProperty.call(scenarioDescriptor, 'value')
      || scenarioDescriptor.enumerable !== true) {
    reject('hypothesisScenario must be an enumerable own data property');
  }
  const scenario = scenarioDescriptor.value;
  if (scenario == null) return null;
  if (typeof scenario !== 'object' || Array.isArray(scenario)) {
    reject('hypothesisScenario must be a record');
  }

  let prototype, policyDescriptor, hypothesisOnlyDescriptor, inheritedPolicyDescriptor;
  try {
    prototype = Object.getPrototypeOf(scenario);
    policyDescriptor = Object.getOwnPropertyDescriptor(scenario, 'simulationPolicies');
    hypothesisOnlyDescriptor = Object.getOwnPropertyDescriptor(scenario, 'hypothesisOnly');
    inheritedPolicyDescriptor = prototype === Object.prototype
      ? Object.getOwnPropertyDescriptor(Object.prototype, 'simulationPolicies')
      : null;
  } catch (_) {
    reject('hypothesis scenario policy fields must be safely inspectable');
  }
  if ((prototype !== Object.prototype && prototype !== null) || inheritedPolicyDescriptor) {
    reject('hypothesisScenario must be a plain own-data record');
  }
  if (!policyDescriptor) return null;
  if (!Object.prototype.hasOwnProperty.call(hypothesisOnlyDescriptor || {}, 'value')
      || hypothesisOnlyDescriptor.value !== true) {
    reject('simulationPolicies are accepted only on a hypothesisOnly scenario');
  }
  if (!Object.prototype.hasOwnProperty.call(policyDescriptor, 'value')
      || policyDescriptor.enumerable !== true) {
    reject('simulationPolicies must be an enumerable own data property');
  }
  const policies = policyDescriptor.value;
  if (!policies || typeof policies !== 'object' || Array.isArray(policies)) {
    reject('simulationPolicies must be a plain object');
  }

  let policyPrototype, keys, aegisDescriptor;
  try {
    policyPrototype = Object.getPrototypeOf(policies);
    keys = Reflect.ownKeys(policies);
    aegisDescriptor = Object.getOwnPropertyDescriptor(policies, 'aegisOverkillPolicy');
  } catch (_) {
    reject('simulationPolicies fields must be safely inspectable');
  }
  if ((policyPrototype !== Object.prototype && policyPrototype !== null)
      || keys.length !== 1 || keys[0] !== 'aegisOverkillPolicy'
      || !aegisDescriptor
      || !Object.prototype.hasOwnProperty.call(aegisDescriptor, 'value')
      || aegisDescriptor.enumerable !== true
      || !ALLOWED_AEGIS_OVERKILL_POLICIES.has(aegisDescriptor.value)) {
    reject('simulationPolicies may contain only a supported own-data aegisOverkillPolicy');
  }
  return aegisDescriptor.value;
}

function chooseMechanicsMove(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('mechanics hypothesis move input must be an object');
  }
  if (!Array.isArray(input.legalActions) || input.legalActions.length === 0) {
    throw new TypeError('mechanics hypothesis chooser requires the caller-verified legal candidate array');
  }
  const aegisOverkillPolicy = readHypothesisAegisOverkillPolicy(input);
  const result = strategicPolicy.chooseStrategicMove({
    ...input,
    aegisOverkillPolicy,
    actionValueModel: null,
    actionFeatureProvider: null
  });
  if (!Array.isArray(result.rankedActions) || result.rankedActions.length !== input.legalActions.length) {
    throw new TypeError('mechanics hypothesis chooser must score the complete caller-verified candidate array');
  }
  const seen = new Set();
  const rankedActions = result.rankedActions.map(row => {
    const index = row?._sourceCandidateIndex;
    if (!Number.isSafeInteger(index) || index < 0 || index >= input.legalActions.length || seen.has(index)) {
      throw new TypeError('mechanics hypothesis chooser returned an invalid source candidate index');
    }
    seen.add(index);
    // The policy evaluates its normalized copy, but hypothesis aggregation
    // must see the exact object from the independent current-viewer provider.
    return { ...row, action: input.legalActions[index] };
  });
  if (seen.size !== input.legalActions.length) {
    throw new TypeError('mechanics hypothesis chooser omitted a caller-verified candidate');
  }
  return {
    ...result,
    rankedActions,
    // A candidate with unknown effect magnitude remains in the legal set but
    // prevents a globally sound recommendation until its outcome is modeled.
    chosenAction: result.chosenAction == null ? null : rankedActions[0].action
  };
}
function withPolicySelector(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('runtime factory options must be an object');
  }
  const configured = { ...options };
  if (Object.hasOwn(configured, 'hypothesisChooseMove')
      && typeof configured.hypothesisChooseMove !== 'function') {
    throw new TypeError('hypothesisChooseMove must be a function when supplied');
  }
  if (Object.hasOwn(configured, 'hypothesisScoreBasis')
      && (typeof configured.hypothesisScoreBasis !== 'string' || !configured.hypothesisScoreBasis.trim())) {
    throw new TypeError('hypothesisScoreBasis must be a nonempty string when supplied');
  }
  if (typeof configured.chooseMove !== 'function') configured.chooseMove = chooseStrategicMove;
  if (typeof configured.hypothesisChooseMove !== 'function') {
    configured.hypothesisChooseMove = chooseMechanicsMove;
    configured.hypothesisScoreBasis = 'deterministic_engine_state_utility_reference';
  } else if (typeof configured.hypothesisScoreBasis !== 'string') {
    configured.hypothesisScoreBasis = 'caller_supplied_hypothesis_chooser';
  }
  return configured;
}
function getCompactPolicyInfo() {
  return Object.freeze({ id: model.policyVersion, version: MODEL_ID, modelSha256: MODEL_SHA256,
    featureCount: model.featureNames.length, featureNames: [...model.featureNames], status: 'frozen_synthetic_research_policy',
    sourceDomainAuthenticated: false, productionSubmissionEligible: false, productionSubmissionEnabled: false, activationAuthorized: false });
}
module.exports = Object.freeze({
  MODEL_ID,
  MODEL_SHA256,
  model,
  buildActionValueFeatures,
  assertActorFeatureKnownness,
  chooseStrategicMove,
  chooseMechanicsMove,
  withPolicySelector,
  getCompactPolicyInfo
});
