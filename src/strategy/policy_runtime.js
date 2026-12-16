'use strict';
const strategicPolicy = __require("src/strategy/strategic_policy.js");
const LiveHypothesisDecision = __require('src/strategy/live_hypothesis_decision.js');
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
    ? [...new Set(error.missingFields.filter(field => typeof field === 'string'))]
    : [typeof error.field === 'string' ? error.field : 'unknown'];
  const mechanicBlockers = fields.map(field => ({
    field,
    code: error.code,
    reason: typeof error.reason === 'string' ? error.reason : 'input_unavailable'
  }));
  // Keep the pre-existing action-outcome blockers primary, but never discard
  // the independent missing/malformed mechanic-state blockers that prevented
  // the sibling candidate from being scored.
  const blockers = [...unresolvedOutcomes, ...mechanicBlockers];
  const unresolvedOutcomeKeys = new Set(unresolvedOutcomes.map(row =>
    row.skillName + '::' + row.reasonCode));
  const rankedActions = actions.map((action, index) => {
    const skill = ownDataValue(action, 'skill');
    const skillName = ownDataValue(skill, 'name');
    const outcomeReasonCode = ownDataValue(action, 'outcomeReasonCode');
    const isUnresolvedOutcome = ownDataValue(action, 'outcomeStatus') === 'unresolved'
      && unresolvedOutcomeKeys.has(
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

function chooseMechanicsMoveAcrossHypotheses(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('mechanics hypothesis aggregation input must be an object');
  }
  const {
    hypothesisSet,
    actorId,
    legalActions,
    worldLegalActionsProvider,
    candidateSetProvider: suppliedCandidateSetProvider,
    state: rootState = {},
    ...policyInput
  } = input;
  if (typeof actorId !== 'string' || !actorId.trim()) {
    throw new TypeError('mechanics hypothesis aggregation requires the exact current actor ID');
  }
  if (!Array.isArray(legalActions) || legalActions.length === 0) {
    throw new TypeError('mechanics hypothesis aggregation requires the caller-verified root candidate set');
  }
  if (suppliedCandidateSetProvider != null
      && typeof suppliedCandidateSetProvider !== 'function') {
    throw new TypeError('candidateSetProvider must be a synchronous maintained Engine provider');
  }
  if (typeof worldLegalActionsProvider === 'function' && suppliedCandidateSetProvider != null) {
    throw new TypeError('supply either candidateSetProvider or worldLegalActionsProvider, not both');
  }
  if (typeof worldLegalActionsProvider !== 'function' && suppliedCandidateSetProvider == null) {
    throw new TypeError('mechanics hypothesis aggregation requires a per-world maintained Engine candidate provider');
  }
  if (!rootState || typeof rootState !== 'object' || Array.isArray(rootState)
      || (rootState.combatants != null && !Array.isArray(rootState.combatants))) {
    throw new TypeError('root state must be an object with an optional combatants array');
  }
  if (policyInput.multiWorldEvaluation != null || policyInput.stateWprEvaluation != null
      || policyInput.replyActorIds != null && policyInput.replyActorIds.length
      || policyInput.turnProvider != null || policyInput.advanceState != null) {
    throw new TypeError('mechanics candidate-union scoring is one root action per declared mechanics world; nested WPR grids and continuation searches must be evaluated separately');
  }

  let providerIdentityKey = null;
  const candidateSetProvider = suppliedCandidateSetProvider || (({
    initialState, scenario, worldIndex, baselineLegalActions
  }) => {
    const beforeProviderState = JSON.stringify(initialState);
    const provided = worldLegalActionsProvider({
      initialState,
      actorId,
      scenario,
      worldIndex,
      baselineLegalActions
    });
    if (provided && typeof provided.then === 'function') {
      throw new TypeError('worldLegalActionsProvider must be synchronous');
    }
    if (JSON.stringify(initialState) !== beforeProviderState) {
      const error = new Error('world candidate enumeration must be read-only; mechanics changes belong in the hypothesis clone');
      error.code = 'LIVE_HYPOTHESIS_WORLD_PROVIDER_MUTATED_STATE';
      throw error;
    }
    if (!provided || typeof provided !== 'object' || Array.isArray(provided)
        || provided.schema !== 'veyra.live_mechanics_world_candidate_set.r267.v1'
        || provided.candidateDomain !== 'maintained_engine_supported_subset'
        || typeof provided.complete !== 'boolean'
        || typeof provided.evidence !== 'string' || !provided.evidence.trim()
        || !['observed_context', 'cross_source_inference', 'simulator_assumption'].includes(provided.evidenceClass)
        || !Array.isArray(provided.evidenceRefs) || provided.evidenceRefs.length === 0
        || provided.evidenceRefs.some(ref => typeof ref !== 'string' || !ref.trim())
        || new Set(provided.evidenceRefs).size !== provided.evidenceRefs.length
        || !Array.isArray(provided.actions) || provided.actions.length > 256) {
      throw new TypeError('worldLegalActionsProvider must return an explicit, bounded maintained-Engine subset with evidence');
    }
    const identity = provided.providerIdentity;
    if (!identity || typeof identity !== 'object' || Array.isArray(identity)
        || identity.schema !== 'veyra.live_mechanics_world_candidate_provider_identity.r267.v1'
        || typeof identity.id !== 'string' || !identity.id.trim()
        || typeof identity.version !== 'string' || !identity.version.trim()
        || typeof identity.configSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(identity.configSha256)) {
      throw new TypeError('world candidate provider must bind an exact maintained Engine provider identity');
    }
    const normalizedIdentity = {
      schema: identity.schema,
      id: identity.id,
      version: identity.version,
      configSha256: identity.configSha256.toLowerCase()
    };
    const identityKey = JSON.stringify(normalizedIdentity);
    if (providerIdentityKey != null && providerIdentityKey !== identityKey) {
      const error = new Error('every mechanics world must use the same exact candidate-provider identity');
      error.code = 'LIVE_HYPOTHESIS_WORLD_CANDIDATE_PROVIDER_MISMATCH';
      throw error;
    }
    providerIdentityKey = identityKey;
    const expectedEnumerationStatus = provided.complete ? 'complete' : 'incomplete';
    if (!provided.coverage || typeof provided.coverage !== 'object'
        || Array.isArray(provided.coverage)
        || provided.coverage.completenessScope !== 'maintained_engine_supported_subset'
        || provided.coverage.enumerationStatus !== expectedEnumerationStatus) {
      throw new TypeError('world candidate coverage must state completeness only for the maintained supported subset');
    }
    if (!Array.isArray(initialState)) {
      throw new TypeError('world candidate provider requires a materialized mechanics roster');
    }
    const rosterIds = new Set(initialState.map(unit => String(unit.id)));
    for (const [index, action] of provided.actions.entries()) {
      if (!action || typeof action !== 'object' || Array.isArray(action)) {
        throw new TypeError('world candidate ' + index + ' must be an object');
      }
      if (String(action.actorId ?? '') !== actorId) {
        const error = new Error('a mechanics-world candidate must remain bound to the original decision actor');
        error.code = 'LIVE_HYPOTHESIS_WORLD_CANDIDATE_ACTOR_MISMATCH';
        throw error;
      }
      const targetIds = action.targetIds == null
        ? (action.targetId == null ? [] : [action.targetId])
        : action.targetIds;
      if (!Array.isArray(targetIds)
          || targetIds.some(id => !rosterIds.has(String(id)))
          || new Set(targetIds.map(String)).size !== targetIds.length) {
        throw new TypeError('world candidate target references must be unique members of the unchanged roster');
      }
    }
    const nativeMetadata = Object.getOwnPropertyDescriptor(
      provided.actions, '_nativeDecisionMetadata'
    )?.value;
    const skillDispositionReport = Array.isArray(provided.skillDispositionReport)
      ? provided.skillDispositionReport
      : Array.isArray(nativeMetadata?.skillDispositionReport)
        ? nativeMetadata.skillDispositionReport : null;
    const metadata = {
      candidateProviderIdentity: normalizedIdentity,
      candidateCoverage: {
        completenessScope: provided.coverage.completenessScope,
        enumerationStatus: provided.coverage.enumerationStatus,
        unresolvedMechanics: Array.isArray(provided.coverage.unresolvedMechanics)
          ? provided.coverage.unresolvedMechanics.map(String) : []
      },
      candidateEvidence: provided.evidence,
      candidateEvidenceClass: provided.evidenceClass,
      candidateEvidenceRefs: provided.evidenceRefs.slice()
    };
    if (skillDispositionReport) metadata.skillDispositionReport = skillDispositionReport;
    return {
      legalActions: provided.actions,
      complete: provided.complete,
      reasonCode: typeof provided.reasonCode === 'string' ? provided.reasonCode : null,
      metadata
    };
  });

  return LiveHypothesisDecision.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet,
    actorId,
    legalActions,
    candidateSetProvider,
    scoreScenario: ({ initialState, legalActions: worldActions }) => chooseMechanicsMove({
      ...policyInput,
      state: { ...rootState, combatants: initialState },
      actorId,
      legalActions: worldActions,
      luckSamples: Number.isSafeInteger(policyInput.luckSamples) ? policyInput.luckSamples : 0
    })
  });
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
  chooseMechanicsMoveAcrossHypotheses,
  withPolicySelector,
  getCompactPolicyInfo
});
