'use strict';
const strategicPolicy = __require("src/strategy/strategic_policy.js");
const model = __require("training/models/r455/model.json");
const POLICY_RUNTIME_SET = Set;
const POLICY_RUNTIME_SET_ADD = POLICY_RUNTIME_SET.prototype.add;
const POLICY_RUNTIME_SET_HAS = POLICY_RUNTIME_SET.prototype.has;
const POLICY_RUNTIME_REFLECT_APPLY = Reflect.apply;
const POLICY_RUNTIME_DEFINE_PROPERTY = Object.defineProperty;
const POLICY_RUNTIME_STRING = String;

function policyRuntimeSetAdd(set, value) {
  POLICY_RUNTIME_REFLECT_APPLY(POLICY_RUNTIME_SET_ADD, set, [value]);
}

function policyRuntimeSetHas(set, value) {
  return POLICY_RUNTIME_REFLECT_APPLY(POLICY_RUNTIME_SET_HAS, set, [value]);
}

function policyRuntimeSetFromArray(values) {
  const result = new POLICY_RUNTIME_SET();
  for (let index = 0; index < values.length; index += 1) policyRuntimeSetAdd(result, values[index]);
  return result;
}

function copyPolicyFeatureNames() {
  const source = model.featureNames;
  const copied = [];
  for (let index = 0; index < source.length; index += 1) {
    POLICY_RUNTIME_DEFINE_PROPERTY(copied, POLICY_RUNTIME_STRING(index), {
      configurable: true, enumerable: true, writable: true, value: source[index]
    });
  }
  return copied;
}

function policyRuntimeUniqueArray(values) {
  const seen = new POLICY_RUNTIME_SET();
  const unique = [];
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (policyRuntimeSetHas(seen, value)) continue;
    policyRuntimeSetAdd(seen, value);
    unique[unique.length] = value;
  }
  return unique;
}

function policyRuntimeConcat(left, right) {
  const result = new Array(left.length + right.length);
  for (let index = 0; index < left.length; index += 1) result[index] = left[index];
  for (let index = 0; index < right.length; index += 1) result[left.length + index] = right[index];
  return result;
}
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
const POSITIVE_ACTOR_FEATURE_MAXIMA = policyRuntimeSetFromArray(['maxHP', 'resourceMax', 'tokensMax']);

function collectUnknownActorFeatureInputs(actor) {
  const unknownInputs = [];
  if (!actor || typeof actor !== 'object' || Array.isArray(actor)) {
    return [{ field: 'actor', state: 'missing_actor_profile' }];
  }
  for (let fieldIndex = 0; fieldIndex < REQUIRED_ACTOR_FEATURE_FIELDS.length; fieldIndex += 1) {
    const field = REQUIRED_ACTOR_FEATURE_FIELDS[fieldIndex];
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
    if (policyRuntimeSetHas(POSITIVE_ACTOR_FEATURE_MAXIMA, field) && value <= 0) {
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
  for (let unitIndex = 0; unitIndex < units.length; unitIndex += 1) {
    const unit = units[unitIndex];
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
  for (let featureIndex = 0; featureIndex < actorClassFeatures.length; featureIndex += 1) {
    const feature = actorClassFeatures[featureIndex];
    features[feature] = feature === 'actorClass_' + slug(actorPublic.class) ? 1 : 0;
  }
  for (let featureIndex = 0; featureIndex < skillFeatures.length; featureIndex += 1) {
    const feature = skillFeatures[featureIndex];
    features[feature] = feature === skillFeature ? 1 : 0;
  }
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
function ownDataValue(object, field) {
  if (object == null || (typeof object !== 'object' && typeof object !== 'function')) return undefined;
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(object, field);
  } catch (_reflectionError) {
    return undefined;
  }
  return descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value')
    ? descriptor.value : undefined;
}

function unresolvedActionOutcomeBlockers(actions) {
  return actions.flatMap(action => {
    if (ownDataValue(action, 'outcomeStatus') !== 'unresolved') return [];
    const skill = ownDataValue(action, 'skill');
    const skillName = ownDataValue(skill, 'name');
    const reasonCode = ownDataValue(action, 'outcomeReasonCode');
    const unresolvedInputs = ownDataValue(action, 'outcomeUnresolvedInputs');
    return [{
      skillName: typeof skillName === 'string' ? skillName : 'unknown',
      reasonCode: typeof reasonCode === 'string' ? reasonCode : 'action_outcome_unresolved',
      unresolvedInputs: Array.isArray(unresolvedInputs)
        ? unresolvedInputs.filter(value => typeof value === 'string') : []
    }];
  });
}

function incompleteEngineStateDecision(input, error) {
  const mechanicStateFailure = error.code === 'STRATEGY_CHAOS_MARK_STATE_INVALID'
    || error.code === 'STRATEGY_MECHANIC_STATE_INVALID';
  const actions = Array.isArray(input.legalActions) ? input.legalActions : [];
  const unresolvedOutcomes = unresolvedActionOutcomeBlockers(actions);
  const selectionStatus = unresolvedOutcomes.length > 0
    ? 'abstain_unresolved_action_outcomes'
    : mechanicStateFailure ? 'abstain_incomplete_mechanic_state' : 'abstain_incomplete_engine_input';
  const decisionBasis = unresolvedOutcomes.length > 0
    ? 'unresolved_action_outcome'
    : mechanicStateFailure ? 'incomplete_mechanic_state_abstention' : 'incomplete_engine_input_abstention';
  const fields = Array.isArray(error.missingFields) && error.missingFields.length
    ? policyRuntimeUniqueArray(error.missingFields.filter(field => typeof field === 'string'))
    : [typeof error.field === 'string' ? error.field : 'unknown'];
  const mechanicBlockers = fields.map(field => ({
    field,
    code: error.code,
    reason: typeof error.reason === 'string' ? error.reason : 'input_unavailable'
  }));
  // Keep the pre-existing action-outcome blockers primary, but never discard
  // the independent missing/malformed mechanic-state blockers that prevented
  // the sibling candidate from being scored.
  const blockers = policyRuntimeConcat(unresolvedOutcomes, mechanicBlockers);
  const unresolvedOutcomeKeys = policyRuntimeSetFromArray(unresolvedOutcomes.map(row =>
    row.skillName + '::' + row.reasonCode));
  const rankedActions = actions.map((action, index) => {
    const skill = ownDataValue(action, 'skill');
    const skillName = ownDataValue(skill, 'name');
    const outcomeReasonCode = ownDataValue(action, 'outcomeReasonCode');
    const isUnresolvedOutcome = ownDataValue(action, 'outcomeStatus') === 'unresolved'
      && policyRuntimeSetHas(unresolvedOutcomeKeys, 
        (typeof skillName === 'string' ? skillName : 'unknown') + '::'
        + (typeof outcomeReasonCode === 'string' ? outcomeReasonCode : 'action_outcome_unresolved'));
    const rowBasis = isUnresolvedOutcome ? 'unresolved_action_outcome'
      : mechanicStateFailure ? 'incomplete_mechanic_state_abstention'
        : 'incomplete_engine_input_abstention';
    const rowCode = isUnresolvedOutcome ? outcomeReasonCode : error.code;
    const row = {
      action,
      deterministic: {
        status: isUnresolvedOutcome ? 'unresolved_action_outcome' : 'inputs_unavailable',
        rankingEligible: false,
        utilityBefore: null,
        utilityAfter: null,
        utilityDelta: null,
        reasonCode: rowCode,
        unresolvedInputs: isUnresolvedOutcome
          ? (Array.isArray(ownDataValue(action, 'outcomeUnresolvedInputs'))
            ? ownDataValue(action, 'outcomeUnresolvedInputs').slice() : [])
          : mechanicBlockers.map(item => ({ ...item }))
      },
      luck: {
        inputs: null,
        matchup: null,
        sampling: {
          status: 'not_sampled_incomplete_engine_state',
          samples: 0,
          rankingEligible: false
        },
        separatedFromDeterministicUtility: true
      },
      inputValidation: {
        status: isUnresolvedOutcome ? 'unresolved_action_outcome' : 'rejected',
        code: rowCode,
        fields: isUnresolvedOutcome ? [] : fields.slice(),
        reasons: isUnresolvedOutcome ? [] : mechanicBlockers.map(item => ({ ...item }))
      },
      search: null,
      learnedActionValue: null,
      rankingEligible: false,
      decisionScore: null,
      decisionBasis: rowBasis
    };
    Object.defineProperty(row, '_sourceCandidateIndex', {
      value: index, enumerable: false, configurable: false, writable: false
    });
    return row;
  });
  return {
    task: 'strategic_move_selection',
    modelVersion: 'strategic_move_policy_v4_public_value_boundary',
    scope: 'one_ply_move_policy',
    perspective: {
      actorId: input.actorId == null ? null : String(input.actorId),
      side: null
    },
    initialUtility: null,
    evaluator: null,
    evaluatorQualification: null,
    evaluatorDetails: null,
    evaluatorModel: null,
    actionValueModel: null,
    valueContext: 'not_evaluated_incomplete_engine_state',
    search: { status: 'not_run_incomplete_engine_state' },
    rankedActions,
    selectionStatus,
    selectionBlockers: blockers,
    chosenAction: null,
    chosenScore: null,
    chosenDecisionBasis: decisionBasis
  };
}

function isIncompleteEngineStateError(error) {
  return error?.code === 'STRATEGY_CHAOS_MARK_STATE_INVALID'
    || error?.code === 'STRATEGY_MECHANIC_STATE_INVALID'
    || error?.code === 'DETERMINISTIC_INPUT_INCOMPLETE';
}

function chooseStrategicMove(input = {}) {
  assertActorFeatureKnownness(input);
  try {
    return strategicPolicy.chooseStrategicMove({
      ...input,
      actionValueModel: model,
      actionFeatureProvider: ({ observation, candidate } = {}) =>
        buildActionValueFeatures(observation, candidate)
    });
  } catch (error) {
    if (!isIncompleteEngineStateError(error)) throw error;
    return incompleteEngineStateDecision(input, error);
  }
}
// Hypothesis worlds need to be ranked by mechanics that actually consume
// their changed combat state. R455's frozen action-value inputs intentionally
// omit opponent status details, so reusing its learned score here would make
// Poison/Aegis alternatives score identically. Keep the baseline policy
// unchanged and expose the deterministic Engine utility as a separate,
// explicitly heuristic hypothesis scorer.
function chooseMechanicsMove(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('mechanics hypothesis move input must be an object');
  }
  if (!Array.isArray(input.legalActions) || input.legalActions.length === 0) {
    throw new TypeError('mechanics hypothesis chooser requires the caller-verified legal candidate array');
  }
  let result;
  try {
    result = strategicPolicy.chooseStrategicMove({
      ...input,
      actionValueModel: null,
      actionFeatureProvider: null
    });
  } catch (error) {
    if (!isIncompleteEngineStateError(error)) throw error;
    result = incompleteEngineStateDecision(input, error);
  }
  if (!Array.isArray(result.rankedActions) || result.rankedActions.length !== input.legalActions.length) {
    throw new TypeError('mechanics hypothesis chooser must score the complete caller-verified candidate array');
  }
  const seen = new Set();
  const rankedActions = result.rankedActions.map(row => {
    const index = row?._sourceCandidateIndex;
    if (!Number.isSafeInteger(index) || index < 0 || index >= input.legalActions.length || policyRuntimeSetHas(seen, index)) {
      throw new TypeError('mechanics hypothesis chooser returned an invalid source candidate index');
    }
    policyRuntimeSetAdd(seen, index);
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
    featureCount: model.featureNames.length, featureNames: copyPolicyFeatureNames(), status: 'frozen_synthetic_research_policy',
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
