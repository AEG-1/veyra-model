'use strict';

// Connects the maintained deterministic StrategicPolicy scorer to the
// already-maintained per-mechanics-world candidate union. The caller supplies
// current-viewer candidates (and, when needed, its trusted per-world provider);
// this adapter never invents legality, hidden-state probabilities or a live
// submission authorization.
const LiveHypothesis = __require("src/strategy/live_hypothesis_decision.js");
const StrategicPolicy = __require("src/strategy/strategic_policy.js");
const PolicyRuntime = __require("src/strategy/policy_runtime.js");
const NativeActionCatalog = __require("src/actions/native_action_catalog.js");
const NativeTransition = __require("src/core/native_transition.js");


const RESULT_SCHEMA = 'veyra.strategic_mechanics_hypothesis_policy_decision.v1';
const POLICY_QUALIFICATION = 'heuristic_reference_only_not_win_probability';
const FIXED_RANDOM_SEED = 20261105;

// This public adapter accepts caller-owned Proxy option records. Capture all
// mutable same-realm intrinsics before descriptor traps can poison the realm.
const SAFE_APPLY = Reflect.apply;
const SAFE_ARRAY_IS_ARRAY = Array.isArray;
const SAFE_ARRAY_MAP = Array.prototype.map;
const SAFE_ARRAY_FILTER = Array.prototype.filter;
const SAFE_ARRAY_FIND = Array.prototype.find;
const SAFE_ARRAY_FLAT_MAP = Array.prototype.flatMap;
const SAFE_ARRAY_SLICE = Array.prototype.slice;
const SAFE_ARRAY_PUSH = Array.prototype.push;
const SAFE_OBJECT_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const SAFE_OBJECT_GET_OWN_PROPERTY_DESCRIPTORS = Object.getOwnPropertyDescriptors;
const SAFE_OBJECT_IS_FROZEN = Object.isFrozen;
const SAFE_ARRAY_CONSTRUCTOR = Array;
const SAFE_ARRAY_PROTOTYPE = Array.prototype;
const SAFE_STRING_CONSTRUCTOR = String;
const SAFE_REFLECT_OWN_KEYS = Reflect.ownKeys;
const SAFE_OBJECT_CREATE = Object.create;
const SAFE_OBJECT_DEFINE_PROPERTY = Object.defineProperty;
const SAFE_OBJECT_FREEZE = Object.freeze;
const SAFE_OBJECT_HAS_OWN = Object.hasOwn;
const SAFE_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const SAFE_OBJECT_KEYS = Object.keys;
const SAFE_OBJECT_ENTRIES = Object.entries;
const SAFE_NUMBER_IS_FINITE = Number.isFinite;
const SAFE_SET_CONSTRUCTOR = Set;
const SAFE_SET_HAS = Set.prototype.has;
const SAFE_SET_ADD = Set.prototype.add;
const SAFE_MAP_CONSTRUCTOR = Map;
const SAFE_MAP_HAS = Map.prototype.has;
const SAFE_MAP_SET = Map.prototype.set;
const SAFE_MAP_GET = Map.prototype.get;
const SAFE_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const SAFE_STRING_TRIM = String.prototype.trim;
const SAFE_STRING_STARTS_WITH = String.prototype.startsWith;
const SAFE_OBJECT_PROTOTYPE = Object.prototype;

// Resolve and freeze maintained defaults only after capturing the adapter's
// own intrinsics, before any caller-controlled policy input can run.
const DEFAULT_CAPTURE_BACKED_ACTION_RESOLVERS =
  SAFE_OBJECT_FREEZE(NativeTransition.createCaptureBackedActionResolvers());

function safeArrayMap(value, callback) { return SAFE_APPLY(SAFE_ARRAY_MAP, value, [callback]); }
function safeArrayFilter(value, callback) { return SAFE_APPLY(SAFE_ARRAY_FILTER, value, [callback]); }
function safeArrayFind(value, callback) { return SAFE_APPLY(SAFE_ARRAY_FIND, value, [callback]); }
function safeArrayFlatMap(value, callback) { return SAFE_APPLY(SAFE_ARRAY_FLAT_MAP, value, [callback]); }
function safeArraySlice(value, start, end) {
  return SAFE_APPLY(SAFE_ARRAY_SLICE, value, end === undefined ? [start] : [start, end]);
}
function safeArrayPush(value, item) { return SAFE_APPLY(SAFE_ARRAY_PUSH, value, [item]); }
function safeSetHas(value, item) { return SAFE_APPLY(SAFE_SET_HAS, value, [item]); }
function safeSetAdd(value, item) { return SAFE_APPLY(SAFE_SET_ADD, value, [item]); }
function safeMapHas(value, item) { return SAFE_APPLY(SAFE_MAP_HAS, value, [item]); }
function safeMapSet(value, key, item) { return SAFE_APPLY(SAFE_MAP_SET, value, [key, item]); }
function safeMapGet(value, key) { return SAFE_APPLY(SAFE_MAP_GET, value, [key]); }
function safeObjectHasOwn(value, key) { return SAFE_APPLY(SAFE_HAS_OWN_PROPERTY, value, [key]); }
function safeStringTrim(value) { return SAFE_APPLY(SAFE_STRING_TRIM, value, []); }
function safeStringStartsWith(value, prefix) { return SAFE_APPLY(SAFE_STRING_STARTS_WITH, value, [prefix]); }
function safeArrayConcat(left, right) {
  const output = [];
  for (let index = 0; index < left.length; index += 1) safeArrayPush(output, left[index]);
  for (let index = 0; index < right.length; index += 1) safeArrayPush(output, right[index]);
  return output;
}
function safeObjectEntries(value) {
  const keys = SAFE_OBJECT_KEYS(value);
  const entries = [];
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    safeArrayPush(entries, [key, value[key]]);
  }
  return entries;
}

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function ownDataRecord(value, label, allowedKeys = null) {
  if (!value || typeof value !== 'object' || SAFE_ARRAY_IS_ARRAY(value)) {
    throw new TypeError(label + ' must be a plain own-data object');
  }
  let prototype;
  let descriptors;
  try {
    prototype = SAFE_OBJECT_GET_PROTOTYPE_OF(value);
    descriptors = SAFE_OBJECT_GET_OWN_PROPERTY_DESCRIPTORS(value);
  } catch (_reflectionError) {
    throw new TypeError(label + ' descriptors must be safely readable');
  }
  if (prototype !== SAFE_OBJECT_PROTOTYPE && prototype !== null) {
    throw new TypeError(label + ' must not inherit configuration values');
  }
  const keys = SAFE_REFLECT_OWN_KEYS(descriptors);
  const output = SAFE_OBJECT_CREATE(null);
  for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
    const key = keys[keyIndex];
    if (typeof key !== 'string') {
      throw new TypeError(label + ' cannot contain symbol keys');
    }
    const descriptor = descriptors[key];
    if (!safeObjectHasOwn(descriptor, 'value')
        || descriptor.enumerable !== true) {
      throw new TypeError(label + ' must contain enumerable own data properties only');
    }
    if (allowedKeys && !safeSetHas(allowedKeys, key)) {
      fail('STRATEGIC_HYPOTHESIS_POLICY_OPTION_UNSUPPORTED',
        label + ' contains unsupported option: ' + key);
    }
    SAFE_OBJECT_DEFINE_PROPERTY(output, key, {
      value: descriptor.value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  return output;
}


function conditionalCandidateIdentityFromOwnData(action, label) {
  if (!action || typeof action !== 'object' || SAFE_ARRAY_IS_ARRAY(action)) {
    fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
      label + ' must be an own-data action record');
  }
  let prototype;
  let descriptors;
  try {
    prototype = SAFE_OBJECT_GET_PROTOTYPE_OF(action);
    descriptors = SAFE_OBJECT_GET_OWN_PROPERTY_DESCRIPTORS(action);
  } catch (_reflectionError) {
    fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
      label + ' descriptors must be safely readable');
  }
  if (prototype !== SAFE_OBJECT_PROTOTYPE && prototype !== null) {
    fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
      label + ' must not inherit candidate identity fields');
  }
  const read = (record, key, required = false) => {
    const descriptor = record[key];
    if (!descriptor) {
      if (required) fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
        label + ' is missing own ' + key);
      return undefined;
    }
    if (!safeObjectHasOwn(descriptor, 'value') || descriptor.enumerable !== true) {
      fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
        label + '.' + key + ' must be an enumerable own data property');
    }
    return descriptor.value;
  };
  const actorId = read(descriptors, 'actorId');
  const skillValue = read(descriptors, 'skill', true);
  let skill;
  if (typeof skillValue === 'string') {
    skill = skillValue;
  } else {
    if (!skillValue || typeof skillValue !== 'object' || SAFE_ARRAY_IS_ARRAY(skillValue)) {
      fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
        label + '.skill must be a string or own-data skill record');
    }
    let skillPrototype;
    let skillDescriptors;
    try {
      skillPrototype = SAFE_OBJECT_GET_PROTOTYPE_OF(skillValue);
      skillDescriptors = SAFE_OBJECT_GET_OWN_PROPERTY_DESCRIPTORS(skillValue);
    } catch (_reflectionError) {
      fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
        label + '.skill descriptors must be safely readable');
    }
    if (skillPrototype !== SAFE_OBJECT_PROTOTYPE && skillPrototype !== null) {
      fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
        label + '.skill must not inherit its name');
    }
    const nameDescriptor = skillDescriptors.name;
    if (!nameDescriptor || !safeObjectHasOwn(nameDescriptor, 'value')
        || nameDescriptor.enumerable !== true || typeof nameDescriptor.value !== 'string') {
      fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
        label + '.skill.name must be an enumerable own string');
    }
    skill = SAFE_OBJECT_CREATE(null);
    SAFE_OBJECT_DEFINE_PROPERTY(skill, 'name', {
      value: nameDescriptor.value, enumerable: true, configurable: true, writable: true
    });
  }
  const targetId = read(descriptors, 'targetId');
  const rawTargetIds = read(descriptors, 'targetIds');
  let targetIds;
  if (SAFE_ARRAY_IS_ARRAY(rawTargetIds)) {
    let targetIdsPrototype;
    let targetIdsDescriptors;
    try {
      targetIdsPrototype = SAFE_OBJECT_GET_PROTOTYPE_OF(rawTargetIds);
      targetIdsDescriptors = SAFE_OBJECT_GET_OWN_PROPERTY_DESCRIPTORS(rawTargetIds);
    } catch (_reflectionError) {
      fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
        label + '.targetIds descriptors must be safely readable');
    }
    const lengthDescriptor = targetIdsDescriptors.length;
    const length = lengthDescriptor && safeObjectHasOwn(lengthDescriptor, 'value')
      ? lengthDescriptor.value : -1;
    if ((targetIdsPrototype !== SAFE_ARRAY_PROTOTYPE && targetIdsPrototype !== null)
        || !SAFE_NUMBER_IS_SAFE_INTEGER(length) || length < 0 || length > 512
        || SAFE_REFLECT_OWN_KEYS(targetIdsDescriptors).length !== length + 1) {
      fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
        label + '.targetIds must be a dense, bounded own-data array');
    }
    targetIds = new SAFE_ARRAY_CONSTRUCTOR(length);
    for (let index = 0; index < length; index += 1) {
      const descriptor = targetIdsDescriptors[SAFE_STRING_CONSTRUCTOR(index)];
      if (!descriptor || !safeObjectHasOwn(descriptor, 'value')
          || descriptor.enumerable !== true
          || !(typeof descriptor.value === 'string' || typeof descriptor.value === 'number'
            || typeof descriptor.value === 'bigint' || typeof descriptor.value === 'boolean')) {
        fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
          label + '.targetIds must contain primitive own-data identities');
      }
      SAFE_OBJECT_DEFINE_PROPERTY(targetIds, SAFE_STRING_CONSTRUCTOR(index), {
        value: SAFE_STRING_CONSTRUCTOR(descriptor.value),
        enumerable: true, configurable: true, writable: true
      });
    }
  } else {
    targetIds = [];
  }
  const mode = read(descriptors, 'mode');
  const variant = read(descriptors, 'variant');
  const validateIdentityValue = (key, value) => {
    if (value !== undefined && value !== null
        && !(typeof value === 'string' || typeof value === 'number'
          || typeof value === 'bigint' || typeof value === 'boolean')) {
      fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
        label + '.' + key + ' must be a primitive identity value');
    }
  };
  validateIdentityValue('actorId', actorId);
  validateIdentityValue('targetId', targetId);
  validateIdentityValue('mode', mode);
  validateIdentityValue('variant', variant);
  const safeAction = SAFE_OBJECT_CREATE(null);
  const fields = {
    actorId: actorId == null ? '' : SAFE_STRING_CONSTRUCTOR(actorId),
    skill,
    targetId: targetId == null ? null : SAFE_STRING_CONSTRUCTOR(targetId),
    targetIds,
    mode: mode ?? null,
    variant: variant ?? null
  };
  const fieldKeys = SAFE_OBJECT_KEYS(fields);
  for (let index = 0; index < fieldKeys.length; index += 1) {
    const key = fieldKeys[index];
    SAFE_OBJECT_DEFINE_PROPERTY(safeAction, key, {
      value: fields[key], enumerable: true, configurable: true, writable: true
    });
  }
  return LiveHypothesis.candidateExecutionIdentity(safeAction);
}

function matchesNativeHypothesisOnlyTokenBinding(candidate, tokenTransitionPolicy) {
  if (!NativeActionCatalog.isNativeHypothesisOnlyTokenCandidate(
    candidate, tokenTransitionPolicy.actorId, undefined, undefined,
    tokenTransitionPolicy.canonicalCost, tokenTransitionPolicy.nativeDecisionKey,
    tokenTransitionPolicy.candidateKind)) return false;

  if (tokenTransitionPolicy.candidateKind === 'token_lifecycle_unresolved') {
    const issuerBinding = NativeActionCatalog.getNativeHypothesisOnlyTokenCandidateBinding(candidate);
    const policyFields = tokenTransitionPolicy.lifecycleFieldNames;
    const issuedFields = issuerBinding && issuerBinding.lifecycleFieldNames;
    if (!SAFE_ARRAY_IS_ARRAY(policyFields) || !SAFE_ARRAY_IS_ARRAY(issuedFields)
        || policyFields.length < 1 || policyFields.length > 6
        || issuedFields.length !== policyFields.length) return false;
    for (let index = 0; index < policyFields.length; index += 1) {
      if (issuedFields[index] !== policyFields[index]) return false;
    }
  } else if (tokenTransitionPolicy.candidateKind === 'token_affordability_blocked') {
    const issuerBinding = NativeActionCatalog.getNativeHypothesisOnlyTokenCandidateBinding(candidate);
    const issuedFields = issuerBinding && issuerBinding.lifecycleFieldNames;
    if (issuedFields !== undefined
        && (!SAFE_ARRAY_IS_ARRAY(issuedFields) || issuedFields.length !== 0)) return false;
  } else {
    return false;
  }
  return true;
}

function validateConditionalNativeCandidateProviderResult(providerResult, issuedCandidate, tokenTransitionPolicy) {
  let result;
  try {
    result = ownDataRecord(providerResult, 'conditional candidateSetProvider result');
  } catch (_reflectionError) {
    fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
      'conditional candidateSetProvider must return a safely readable own-data result record');
  }
  if (!SAFE_OBJECT_HAS_OWN(result, 'legalActions')
      || !SAFE_ARRAY_IS_ARRAY(result.legalActions)) {
    fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
      'conditional candidateSetProvider must return an action array containing the exact Native-issued candidate');
  }
  let arrayPrototype;
  let arrayDescriptors;
  try {
    arrayPrototype = SAFE_OBJECT_GET_PROTOTYPE_OF(result.legalActions);
    arrayDescriptors = SAFE_OBJECT_GET_OWN_PROPERTY_DESCRIPTORS(result.legalActions);
  } catch (_reflectionError) {
    fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
      'conditional candidate action-array descriptors must be safely readable');
  }
  const lengthDescriptor = arrayDescriptors.length;
  const length = lengthDescriptor && safeObjectHasOwn(lengthDescriptor, 'value')
    ? lengthDescriptor.value : -1;
  if ((arrayPrototype !== SAFE_ARRAY_PROTOTYPE && arrayPrototype !== null)
      || !SAFE_NUMBER_IS_SAFE_INTEGER(length) || length < 1 || length > 10000
      || SAFE_REFLECT_OWN_KEYS(arrayDescriptors).length !== length + 1) {
    fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
      'conditional candidate action array must be dense, bounded and own-data only');
  }
  const expectedIdentity = conditionalCandidateIdentityFromOwnData(
    issuedCandidate, 'Native-issued conditional candidate'
  );
  let exactIssuedCandidateCount = 0;
  for (let index = 0; index < length; index += 1) {
    const descriptor = arrayDescriptors[SAFE_STRING_CONSTRUCTOR(index)];
    if (!descriptor || !safeObjectHasOwn(descriptor, 'value') || descriptor.enumerable !== true) {
      fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
        'conditional candidate action array cannot contain holes or accessors');
    }
    const row = descriptor.value;
    if (row === issuedCandidate) {
      exactIssuedCandidateCount += 1;
      continue;
    }
    if (conditionalCandidateIdentityFromOwnData(row,
        'conditional candidateSetProvider action[' + index + ']') === expectedIdentity) {
      fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
        'conditional candidateSetProvider substituted a clone for the exact Native-issued candidate');
    }
  }
  if (exactIssuedCandidateCount !== 1
      || !SAFE_OBJECT_IS_FROZEN(issuedCandidate)
      || !matchesNativeHypothesisOnlyTokenBinding(issuedCandidate, tokenTransitionPolicy)
      || conditionalCandidateIdentityFromOwnData(
        issuedCandidate, 'Native-issued conditional candidate'
      ) !== expectedIdentity) {
    fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
      'conditional candidate provider must preserve the exact frozen Native-issued candidate exactly once');
  }
  const detachedActions = new SAFE_ARRAY_CONSTRUCTOR(length);
  for (let index = 0; index < length; index += 1) {
    SAFE_OBJECT_DEFINE_PROPERTY(detachedActions, SAFE_STRING_CONSTRUCTOR(index), {
      value: arrayDescriptors[SAFE_STRING_CONSTRUCTOR(index)].value,
      enumerable: true, configurable: true, writable: true
    });
  }
  SAFE_OBJECT_DEFINE_PROPERTY(result, 'legalActions', {
    value: detachedActions, enumerable: true, configurable: true, writable: true
  });
  return result;
}

function normalizePolicyOptions(policyOptions) {
  const allowed = new SAFE_SET_CONSTRUCTOR();
  safeSetAdd(allowed, 'actionResolvers');
  safeSetAdd(allowed, 'weights');
  const supplied = policyOptions === undefined
    ? SAFE_OBJECT_CREATE(null)
    : ownDataRecord(policyOptions, 'policyOptions', allowed);

  const callerActionResolvers = SAFE_OBJECT_HAS_OWN(supplied, 'actionResolvers')
    ? ownDataRecord(supplied.actionResolvers, 'policyOptions.actionResolvers')
    : SAFE_OBJECT_CREATE(null);
  const resolverEntries = safeObjectEntries(callerActionResolvers);
  for (let index = 0; index < resolverEntries.length; index += 1) {
    const name = resolverEntries[index][0];
    const resolver = resolverEntries[index][1];
    if (!safeStringTrim(name) || name === '__proto__' || name === 'constructor'
        || typeof resolver !== 'function') {
      throw new TypeError('policyOptions.actionResolvers must map safe nonempty names to resolver functions');
    }
  }

  // Every mechanics-world decision gets the maintained Native support-action
  // resolvers by default. Caller entries are explicit overrides. Compose here
  // with intrinsics captured by this public adapter: the NativeTransition
  // helper is intended for trusted setup and reads String.prototype.trim at
  // call time, which is unsafe after a caller-owned Proxy has poisoned it.
  const actionResolvers = SAFE_OBJECT_CREATE(null);
  const defaultResolverNames = SAFE_OBJECT_KEYS(DEFAULT_CAPTURE_BACKED_ACTION_RESOLVERS);
  for (let index = 0; index < defaultResolverNames.length; index += 1) {
    const name = defaultResolverNames[index];
    const resolver = DEFAULT_CAPTURE_BACKED_ACTION_RESOLVERS[name];
    if (typeof resolver !== 'function') {
      throw new TypeError('maintained capture-backed action resolver must be a function: ' + name);
    }
    SAFE_OBJECT_DEFINE_PROPERTY(actionResolvers, name, {
      value: resolver, enumerable: true, writable: true, configurable: true
    });
  }
  for (let index = 0; index < resolverEntries.length; index += 1) {
    const name = resolverEntries[index][0];
    const resolver = resolverEntries[index][1];
    SAFE_OBJECT_DEFINE_PROPERTY(actionResolvers, name, {
      value: resolver, enumerable: true, writable: true, configurable: true
    });
  }
  SAFE_OBJECT_FREEZE(actionResolvers);

  const weights = { ...StrategicPolicy.DEFAULT_WEIGHTS };
  if (SAFE_OBJECT_HAS_OWN(supplied, 'weights')) {
    const overrides = ownDataRecord(supplied.weights, 'policyOptions.weights');
    const weightEntries = safeObjectEntries(overrides);
    for (let index = 0; index < weightEntries.length; index += 1) {
      const name = weightEntries[index][0];
      const value = weightEntries[index][1];
      if (!SAFE_OBJECT_HAS_OWN(StrategicPolicy.DEFAULT_WEIGHTS, name)) {
        fail('STRATEGIC_HYPOTHESIS_POLICY_WEIGHT_UNSUPPORTED',
          'policyOptions.weights contains an unsupported material weight: ' + name);
      }
      if (typeof value !== 'number' || !SAFE_NUMBER_IS_FINITE(value) || value < 0) {
        throw new TypeError('policyOptions.weights values must be finite nonnegative numbers');
      }
      weights[name] = value;
    }
  }

  return {
    actionResolvers,
    callerActionResolverCount: SAFE_OBJECT_KEYS(callerActionResolvers).length,
    weights
  };
}

function scorePolicyWorld({
  initialState, actorId, legalActions, actionResolvers, weights, hypothesisScenario
}) {
  const decision = PolicyRuntime.chooseMechanicsMove({
    state: { combatants: initialState },
    actorId,
    legalActions,
    actionResolvers,
    weights,
    // This exact sanitized scenario carries the private Engine-assumption
    // capability issued by LiveHypothesis. Do not clone or reconstruct it:
    // StrategicPolicy validates its identity before applying Aegis allocation.
    hypothesisScenario,
    // The runtime owns the mechanic-state knownness gate and preserves the
    // original source candidate after deterministic scoring.
    luckSamples: 0,
    randomSeed: FIXED_RANDOM_SEED
  });
  if (!decision || decision.task !== 'strategic_move_selection'
      || !SAFE_ARRAY_IS_ARRAY(decision.rankedActions)
      || decision.rankedActions.length !== legalActions.length) {
    fail('STRATEGIC_HYPOTHESIS_POLICY_SCORE_COVERAGE_INCOMPLETE',
      'PolicyRuntime did not return one row for every current-world candidate');
  }
  const hasQualifiedHeuristic = decision.evaluatorQualification === POLICY_QUALIFICATION;
  const isExplicitAbstention = decision.evaluatorQualification == null
    && typeof decision.selectionStatus === 'string'
    && safeStringStartsWith(decision.selectionStatus, 'abstain_');
  if (!hasQualifiedHeuristic && !isExplicitAbstention) {
    fail('STRATEGIC_HYPOTHESIS_POLICY_EVALUATOR_UNQUALIFIED',
      'mechanics-world adapter accepts only the maintained reference heuristic or an explicit typed input abstention');
  }

  const actionByExecutionKey = new SAFE_MAP_CONSTRUCTOR();
  for (let actionIndex = 0; actionIndex < legalActions.length; actionIndex += 1) {
    const action = legalActions[actionIndex];
    const executionKey = LiveHypothesis.candidateExecutionIdentity(action);
    if (safeMapHas(actionByExecutionKey, executionKey)) {
      fail('STRATEGIC_HYPOTHESIS_POLICY_CANDIDATE_IDENTITY_LOST',
        'the world candidate set contains duplicate execution identities');
    }
    safeMapSet(actionByExecutionKey, executionKey, action);
  }
  const seenExecutionKeys = new SAFE_SET_CONSTRUCTOR();
  let seenExecutionKeyCount = 0;
  const rankedActions = [];
  const candidateScores = [];
  let nextEligibleRank = 1;
  for (let rowIndex = 0; rowIndex < decision.rankedActions.length; rowIndex += 1) {
    const row = decision.rankedActions[rowIndex];
    if (!row || typeof row !== 'object' || SAFE_ARRAY_IS_ARRAY(row)
        || (row.rankingEligible !== true && row.rankingEligible !== false)) {
      fail('STRATEGIC_HYPOTHESIS_POLICY_SCORE_ROW_INVALID',
        'PolicyRuntime returned a malformed ranked action row');
    }
    const action = row.action;
    const executionKey = action && LiveHypothesis.candidateExecutionIdentity(action);
    const originalAction = executionKey == null ? null : safeMapGet(actionByExecutionKey, executionKey);
    if (!originalAction || action !== originalAction
        || LiveHypothesis.candidateContractIdentity(action)
          !== LiveHypothesis.candidateContractIdentity(originalAction)
        || safeSetHas(seenExecutionKeys, executionKey)) {
      fail('STRATEGIC_HYPOTHESIS_POLICY_CANDIDATE_IDENTITY_LOST',
        'PolicyRuntime did not preserve a unique exact source candidate object');
    }
    safeSetAdd(seenExecutionKeys, executionKey);
    seenExecutionKeyCount += 1;
    const decisionScore = row.decisionScore;
    if (hasQualifiedHeuristic && row.rankingEligible
        && (typeof decisionScore !== 'number' || !SAFE_NUMBER_IS_FINITE(decisionScore))) {
      fail('STRATEGIC_HYPOTHESIS_POLICY_SCORE_VALUE_INVALID',
        'a rankable StrategicPolicy candidate must have a finite deterministic score');
    }
    if ((!hasQualifiedHeuristic || !row.rankingEligible) && decisionScore != null) {
      fail('STRATEGIC_HYPOTHESIS_POLICY_SCORE_VALUE_INVALID',
        'an abstained or unrankable candidate must not retain a decision score');
    }
    if (isExplicitAbstention && row.rankingEligible) {
      fail('STRATEGIC_HYPOTHESIS_POLICY_ABSTENTION_INVALID',
        'a policy input abstention must preserve every candidate without assigning a score');
    }
    const decisionBasis = typeof row.decisionBasis === 'string' && safeStringTrim(row.decisionBasis)
      ? row.decisionBasis : null;
    const uncertainty = SAFE_ARRAY_IS_ARRAY(row.procResolutionUncertainty)
      ? safeArrayFilter(row.procResolutionUncertainty, value => typeof value === 'string' && safeStringTrim(value))
      : [];
    const validation = row.inputValidation && typeof row.inputValidation === 'object'
      && !SAFE_ARRAY_IS_ARRAY(row.inputValidation)
      ? {
        status: typeof row.inputValidation.status === 'string' ? row.inputValidation.status : null,
        code: typeof row.inputValidation.code === 'string' ? row.inputValidation.code : null,
        field: typeof row.inputValidation.field === 'string' ? row.inputValidation.field : null,
        fields: SAFE_ARRAY_IS_ARRAY(row.inputValidation.fields)
          ? safeArrayFilter(row.inputValidation.fields, value => typeof value === 'string') : [],
        reasons: SAFE_ARRAY_IS_ARRAY(row.inputValidation.reasons)
          ? safeArrayMap(safeArrayFilter(row.inputValidation.reasons, value => value && typeof value === 'object'), value => ({
            field: typeof value.field === 'string' ? value.field : null,
            code: typeof value.code === 'string' ? value.code : null,
            reason: typeof value.reason === 'string' ? value.reason : null
          })) : []
      } : null;
    const deterministic = row.deterministic && typeof row.deterministic === 'object'
      && !SAFE_ARRAY_IS_ARRAY(row.deterministic)
      ? {
        reasonCode: typeof row.deterministic.reasonCode === 'string'
          ? row.deterministic.reasonCode : null,
        unresolvedInputs: SAFE_ARRAY_IS_ARRAY(row.deterministic.unresolvedInputs)
          ? safeArrayFilter(safeArrayMap(row.deterministic.unresolvedInputs, value => typeof value === 'string'
            ? value : value && typeof value.field === 'string' ? value.field : null),
            value => typeof value === 'string' && safeStringTrim(value))
          : []
      } : null;

    safeArrayPush(rankedActions, {
      action: originalAction,
      rankingEligible: row.rankingEligible,
      decisionScore: row.rankingEligible ? decisionScore : null,
      decisionBasis,
      procResolutionUncertainty: uncertainty,
      ...(validation ? { inputValidation: validation } : {}),
      ...(deterministic ? { deterministic } : {})
    });
    safeArrayPush(candidateScores, {
      executionKey,
      rankingEligible: row.rankingEligible,
      decisionScore: row.rankingEligible ? decisionScore : null,
      decisionBasis,
      rank: row.rankingEligible ? nextEligibleRank++ : null
    });
  }
  if (seenExecutionKeyCount !== legalActions.length) {
    fail('STRATEGIC_HYPOTHESIS_POLICY_SCORE_COVERAGE_INCOMPLETE',
      'PolicyRuntime omitted or duplicated one or more source candidate rows');
  }
  return {
    rankedActions,
    candidateScores,
    decision: {
      modelVersion: decision.modelVersion,
      scope: decision.scope,
      evaluator: decision.evaluator,
      evaluatorModel: decision.evaluatorModel,
      evaluatorQualification: decision.evaluatorQualification,
      selectionStatus: decision.selectionStatus,
      chosenDecisionBasis: decision.chosenDecisionBasis
    }
  };
}

function scoreStrategicMovesAcrossMechanicsHypotheses({
  hypothesisSet,
  actorId,
  legalActions,
  candidateSetProvider = null,
  policyOptions
} = {}) {
  if (typeof actorId !== 'string' || !safeStringTrim(actorId)) {
    throw new TypeError('actorId must be a nonempty current-viewer actor identity');
  }
  if (!SAFE_ARRAY_IS_ARRAY(legalActions)) {
    throw new TypeError('legalActions must be the baseline current-viewer candidate array');
  }
  if (candidateSetProvider != null && typeof candidateSetProvider !== 'function') {
    throw new TypeError('candidateSetProvider must be the maintained synchronous per-world candidate provider');
  }
  if (!hypothesisSet || !SAFE_ARRAY_IS_ARRAY(hypothesisSet.scenarios)
      || hypothesisSet.scenarios.length === 0) {
    throw new TypeError('hypothesisSet must contain at least one mechanics world');
  }
  const normalized = normalizePolicyOptions(policyOptions);
  const outcomeExpansion = LiveHypothesis.extendLiveHypothesisSetWithCandidateOutcomeAlternatives(
    hypothesisSet, legalActions, actorId);
  const effectiveHypothesisSet = outcomeExpansion.hypothesisSet;
  const worldDiagnostics = safeArrayMap(effectiveHypothesisSet.scenarios, (scenario, worldIndex) => ({
    worldIndex,
    scenarioId: String(scenario.scenarioId),
    status: 'not_scored_no_outcome_resolvable_candidates',
    modelVersion: null,
    scope: null,
    evaluator: null,
    evaluatorQualification: null,
    selectionStatus: null,
    candidateCount: 0,
    scoreableCandidateCount: 0,
    rankingEligibleCandidateCount: 0
  }));
  const scoreRowsByWorld = safeArrayMap(effectiveHypothesisSet.scenarios, () => []);
  const nativeDecisionMetadata =
    NativeActionCatalog.getNativeDecisionMetadataForIssuedActionSet(legalActions);
  const hypothesisOnlyTokenCandidates =
    NativeActionCatalog.getNativeHypothesisOnlyTokenCandidatesForIssuedActionSet(legalActions);
  const hypothesisNativeDecisionKeys =
    LiveHypothesis.getTrustedHypothesisSetNativeDecisionKeys(hypothesisSet);
  if (hypothesisNativeDecisionKeys.length > 0) {
    if (hypothesisNativeDecisionKeys.length !== 1
        || !nativeDecisionMetadata
        || nativeDecisionMetadata.decisionKey !== hypothesisNativeDecisionKeys[0]
        || hypothesisOnlyTokenCandidates.length === 0) {
      fail('STRATEGIC_HYPOTHESIS_NATIVE_DECISION_MISMATCH',
        'the conditional hypothesis set and supplied Native action set must share one exact decision before scoring begins');
    }
  }
  const perWorldCandidateSetProvider = candidateSetProvider == null ? null : worldInput => {
    const tokenTransitionPolicy =
      LiveHypothesis.resolveTrustedHypothesisScenarioTokenTransitionPolicy(worldInput.scenario);
    let candidateMatches = [];
    if (tokenTransitionPolicy?.hypothesisOnlyCandidate === true) {
      if (!nativeDecisionMetadata
          || typeof nativeDecisionMetadata.decisionKey !== 'string'
          || !safeStringTrim(nativeDecisionMetadata.decisionKey)
          || tokenTransitionPolicy.nativeDecisionKey !== nativeDecisionMetadata.decisionKey) {
        fail('STRATEGIC_HYPOTHESIS_NATIVE_DECISION_MISMATCH',
          'conditional token hypothesis and Native candidate set must come from the exact same decision');
      }
      candidateMatches = safeArrayFilter(hypothesisOnlyTokenCandidates, candidate =>
        matchesNativeHypothesisOnlyTokenBinding(candidate, tokenTransitionPolicy)
        && LiveHypothesis.candidateExecutionIdentity(candidate)
          === tokenTransitionPolicy.candidateExecutionIdentity);
      if (candidateMatches.length !== 1) {
        fail('STRATEGIC_HYPOTHESIS_NATIVE_CANDIDATE_MISMATCH',
          'conditional token hypothesis must resolve to exactly one candidate from its issuing Native decision');
      }
    }
    const providerResult = candidateSetProvider({
      ...worldInput,
      hypothesisOnlyTokenCandidates: candidateMatches,
      tokenTransitionPolicy
    });
    if (tokenTransitionPolicy?.hypothesisOnlyCandidate === true) {
      return validateConditionalNativeCandidateProviderResult(
        providerResult, candidateMatches[0], tokenTransitionPolicy
      );
    }
    return providerResult;
  };

  const ranking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: effectiveHypothesisSet,
    actorId,
    legalActions,
    candidateSetProvider: perWorldCandidateSetProvider,
    scoreScenario({ initialState, legalActions: worldActions, scenario, worldIndex }) {
      if (!SAFE_NUMBER_IS_SAFE_INTEGER(worldIndex) || worldIndex < 0
          || worldIndex >= worldDiagnostics.length
          || worldDiagnostics[worldIndex].status !== 'not_scored_no_outcome_resolvable_candidates'
          || worldDiagnostics[worldIndex].scenarioId !== String(scenario.scenarioId)) {
        fail('STRATEGIC_HYPOTHESIS_POLICY_WORLD_IDENTITY_INVALID',
          'the world scorer received a duplicate or mismatched mechanics-world identity');
      }
      const scored = scorePolicyWorld({
        initialState,
        actorId,
        legalActions: worldActions,
        actionResolvers: normalized.actionResolvers,
        weights: normalized.weights,
        hypothesisScenario: scenario
      });
      const diagnostic = worldDiagnostics[worldIndex];
      const eligibleCount = safeArrayFilter(scored.candidateScores, row => row.rankingEligible).length;
      const selectionStatus = scored.decision.selectionStatus;
      diagnostic.status = scored.decision.evaluatorQualification === POLICY_QUALIFICATION
        ? (eligibleCount > 0 ? 'scored'
          : selectionStatus === 'abstain_unresolved_action_outcomes'
            ? 'abstained_unresolved_action_outcome'
            : 'abstained_unresolved_proc_outcome')
        : selectionStatus === 'abstain_incomplete_mechanic_state'
          ? 'abstained_incomplete_mechanic_state'
          : selectionStatus === 'abstain_incomplete_engine_input'
            ? 'abstained_incomplete_engine_input'
            : 'abstained_unresolved_action_outcome';
      diagnostic.modelVersion = scored.decision.modelVersion;
      diagnostic.scope = scored.decision.scope;
      diagnostic.evaluator = scored.decision.evaluator;
      diagnostic.evaluatorQualification = scored.decision.evaluatorQualification;
      diagnostic.selectionStatus = scored.decision.selectionStatus;
      diagnostic.candidateCount = worldActions.length;
      diagnostic.scoreableCandidateCount = scored.rankedActions.length;
      diagnostic.rankingEligibleCandidateCount =
        safeArrayFilter(scored.candidateScores, row => row.rankingEligible).length;
      scoreRowsByWorld[worldIndex] = scored.candidateScores;
      return { rankedActions: scored.rankedActions };
    }
  });

  const handleByExecutionKey = new SAFE_MAP_CONSTRUCTOR();
  for (let index = 0; index < ranking.rankedCandidates.length; index += 1) {
    const row = ranking.rankedCandidates[index];
    safeMapSet(handleByExecutionKey, row.executionKey, row.candidateHandle);
  }
  const worldPolicyEvaluations = safeArrayMap(worldDiagnostics, (diagnostic, worldIndex) => {
    const coverage = ranking.candidateSetCoverage.allWorlds[worldIndex];
    const candidateScores = safeArrayMap(scoreRowsByWorld[worldIndex], row => ({
      candidateHandle: safeMapGet(handleByExecutionKey, row.executionKey) || null,
      rankingEligible: row.rankingEligible,
      decisionScore: row.decisionScore,
      decisionBasis: row.decisionBasis,
      rank: row.rank
    }));
    // LiveHypothesis does not call PolicyRuntime for an unresolved candidate.
    // Preserve that exact candidate as an unscored row from its world-bound
    // availability receipt; do not submit it to the scorer or synthesize a score.
    const unresolvedCandidateScores = safeArrayFlatMap(ranking.rankedCandidates, candidate => {
      // Legacy availabilityByWorld.status intentionally groups action-outcome
      // and Engine-input failures. Use the richer disposition: PolicyRuntime's
      // engine_unscorable row is already in candidateScores and must not be
      // duplicated or relabelled as an action-outcome blocker.
      const unresolvedWorld = candidate.availability
        && SAFE_ARRAY_IS_ARRAY(candidate.availability.unresolvedOutcomeWorlds)
        ? safeArrayFind(candidate.availability.unresolvedOutcomeWorlds,
          row => row.worldIndex === worldIndex)
        : null;
      if (!unresolvedWorld || unresolvedWorld.disposition !== 'action_outcome_unresolved') {
        return [];
      }
      return [{
        candidateHandle: candidate.candidateHandle,
        disposition: 'action_outcome_unresolved',
        rankingEligible: false,
        decisionScore: null,
        decisionBasis: 'unresolved_action_outcome',
        rank: null,
        reasonCode: unresolvedWorld.reasonCode || 'ACTION_ORACLE_TERMINAL_OUTCOME_UNKNOWN',
        unresolvedInputs: SAFE_ARRAY_IS_ARRAY(unresolvedWorld.unresolvedInputs)
          ? safeArraySlice(unresolvedWorld.unresolvedInputs, 0) : []
      }];
    });
    const allCandidatesActionUnresolved = (coverage?.candidateCount || 0) > 0
      && coverage?.scoreableCandidateCount === 0
      && unresolvedCandidateScores.length === coverage.candidateCount;
    const hasActionOutcomeUnresolved = unresolvedCandidateScores.length > 0;
    const unresolvedWorldStatus = allCandidatesActionUnresolved
      ? 'abstained_unresolved_action_outcome'
      : hasActionOutcomeUnresolved
        ? 'abstained_unresolved_action_outcome_with_partial_scores'
        : diagnostic.status;
    const unresolvedSelectionStatus = hasActionOutcomeUnresolved
      ? 'abstain_unresolved_action_outcomes' : diagnostic.selectionStatus;
    return {
      ...diagnostic,
      status: unresolvedWorldStatus,
      selectionStatus: unresolvedSelectionStatus,
      candidateCount: coverage?.candidateCount ?? diagnostic.candidateCount,
      scoreableCandidateCount: coverage?.scoreableCandidateCount ?? diagnostic.scoreableCandidateCount,
      rankingEligibleCandidateCount: diagnostic.rankingEligibleCandidateCount,
      candidateScores: safeArrayConcat(candidateScores, unresolvedCandidateScores)
    };
  });
  const firstPolicyWorld = safeArrayFind(worldPolicyEvaluations, row => row.modelVersion) || null;
  const firstQualifiedWorld = safeArrayFind(worldPolicyEvaluations, row =>
    row.evaluatorQualification === POLICY_QUALIFICATION) || null;
  return {
    schema: RESULT_SCHEMA,
    status: 'conditional_mechanics_hypothesis_analysis',
    policy: {
      modelVersion: firstPolicyWorld?.modelVersion || null,
      scope: firstPolicyWorld?.scope || 'not_scored',
      evaluator: firstQualifiedWorld?.evaluator || null,
      evaluatorQualification: firstQualifiedWorld?.evaluatorQualification || null,
      requiredEvaluatorQualification: POLICY_QUALIFICATION,
      // A reference evaluator may have produced partial sibling scores,
      // but a world with any unresolved legal outcome is not a qualified
      // world-level decision. Keep evaluatorQualification for diagnostics;
      // count only fully scored worlds here.
      qualifiedWorldCount: safeArrayFilter(worldPolicyEvaluations, row =>
        row.status === 'scored'
          && row.evaluatorQualification === POLICY_QUALIFICATION).length,
      abstainedWorldCount: safeArrayFilter(worldPolicyEvaluations, row =>
        safeStringStartsWith(row.status, 'abstained_')).length,
      // Preserve the historical fields as caller-override diagnostics;
      // effective* reports the maintained defaults plus those overrides.
      actionResolverCount: normalized.callerActionResolverCount,
      actionResolverProvenance: normalized.callerActionResolverCount
        ? 'caller_supplied_not_authenticated_by_adapter' : 'none',
      effectiveActionResolverCount: SAFE_OBJECT_KEYS(normalized.actionResolvers).length,
      effectiveActionResolverProvenance: normalized.callerActionResolverCount
        ? 'maintained_capture_backed_defaults_with_caller_overrides_not_authenticated_by_adapter'
        : 'maintained_capture_backed_defaults',
      weights: { ...normalized.weights },
      luckSampling: { status: 'disabled_for_world_comparison', samples: 0 }
    },
    ranking,
    candidateOutcomeExpansion: {
      status: ranking.providerOutcomeExpansion?.status
          === 'provider_produced_spellbreaker_candidate_not_expanded'
        ? ranking.providerOutcomeExpansion.status : outcomeExpansion.status,
      addedGroupCount: outcomeExpansion.addedGroupCount,
      candidateCount: outcomeExpansion.candidateCount,
      baseScenarioCount: outcomeExpansion.baseScenarioCount,
      generatedScenarioCount: outcomeExpansion.generatedScenarioCount,
      maximumScenarioCount: outcomeExpansion.maximumScenarioCount ?? 256,
      providerUnsupportedCandidateCount:
        ranking.providerOutcomeExpansion?.unsupportedCandidateCount ?? 0,
      providerAffectedWorldIndexes:
        ranking.providerOutcomeExpansion?.affectedWorldIndexes ?? [],
      probabilitiesAssigned: false
    },
    candidateProvider: {
      mode: candidateSetProvider
        ? 'caller_supplied_per_mechanics_world_provider'
        : 'caller_verified_baseline_action_set',
      nativeHypothesisOnlyTokenCandidateCount: hypothesisOnlyTokenCandidates.length,
      conditionalTokenCandidateAdmission: candidateSetProvider
        ? 'caller_revalidates_each_candidate_in_each_world; only exact native candidate and free-proc hypothesis are exposed'
        : 'not_admitted_without_a_per_world_candidate_provider',
      provenanceAuthenticatedByAdapter: false,
      worldsWithDispositionMetadata: safeArrayFilter(ranking.candidateSetCoverage.allWorlds,
        world => world.dispositionsAvailable).length,
      totalWorlds: ranking.worldCount
    },
    worldPolicyEvaluations,
    probabilitiesAssigned: false,
    liveSubmissionAuthorized: false,
    qualification: 'conditional_mechanics_world_ranking_only_not_source_quality_or_match_win_probability'
  };
}


const READINESS_RESULT_SCHEMA = 'veyra.strategic_current_viewer_readiness_hypothesis_decision.v2';
const CURRENT_VIEWER_READINESS_SOURCE = 'same-response pvp_battle_state.php me.skills; viewer-private current actor only';
const CURRENT_VIEWER_READINESS_AUTHORITY = 'observational_only_not_legality';

function currentViewerReadinessObservation(candidate) {
  const worlds = candidate && SAFE_ARRAY_IS_ARRAY(candidate.availabilityByWorld)
    ? candidate.availabilityByWorld : [];
  if (worlds.length === 0) return null;
  let first = null;
  for (let index = 0; index < worlds.length; index += 1) {
    const world = worlds[index];
    if (!world || world.status !== 'available') return null;
    const presentation = world.candidatePresentation;
    const actorProfileObservation = presentation && presentation.actorCombatProfileObservation;
    if (actorProfileObservation
        && actorProfileObservation.status !== 'complete'
        && actorProfileObservation.status !== 'incomplete') return null;
    const observation = presentation && presentation.currentViewerDescriptorObservation;
    if (!observation
        || observation.source !== 'same_response_current_viewer_me_skills'
        || observation.authority !== CURRENT_VIEWER_READINESS_AUTHORITY) return null;
    if (first === null) {
      first = observation;
      continue;
    }
    const readinessFields = ['cooldownRemaining', 'chargesRemaining', 'available'];
    for (let fieldIndex = 0; fieldIndex < readinessFields.length; fieldIndex += 1) {
      const field = readinessFields[fieldIndex];
      const left = first[field];
      const right = observation[field];
      if (!left || !right || left.status !== right.status
          || left.value !== right.value || left.sourceState !== right.sourceState) return null;
    }
  }
  return first;
}

function currentViewerMechanicsWorldCoverageComplete(candidateSetCoverage, worldCount) {
  const worlds = candidateSetCoverage && candidateSetCoverage.allWorlds;
  if (!SAFE_ARRAY_IS_ARRAY(worlds) || worlds.length !== worldCount || worldCount < 1) {
    return false;
  }
  for (let worldIndex = 0; worldIndex < worldCount; worldIndex += 1) {
    const row = worlds[worldIndex];
    if (!row || row.complete !== true || row.worldIndex !== worldIndex
        || typeof row.scenarioId !== 'string' || !safeStringTrim(row.scenarioId)) {
      return false;
    }
    for (let priorIndex = 0; priorIndex < worldIndex; priorIndex += 1) {
      if (worlds[priorIndex].scenarioId === row.scenarioId) return false;
    }
  }
  return true;
}

function currentViewerMechanicsPresence(candidate, worldCount, expectedWorlds) {
  const availability = candidate && candidate.availability;
  const worlds = candidate && candidate.availabilityByWorld;
  if (!availability
      || !SAFE_ARRAY_IS_ARRAY(worlds)
      || worlds.length !== worldCount
      || !SAFE_ARRAY_IS_ARRAY(expectedWorlds)
      || expectedWorlds.length !== worldCount
      || availability.totalWorldCount !== worldCount
      || !SAFE_NUMBER_IS_SAFE_INTEGER(availability.presentWorldCount)
      || availability.presentWorldCount < 1
      || availability.presentWorldCount > worldCount
      || !SAFE_ARRAY_IS_ARRAY(availability.presentWorldIndexes)
      || !SAFE_ARRAY_IS_ARRAY(availability.absentWorldIndexes)
      || !SAFE_ARRAY_IS_ARRAY(availability.unresolvedOutcomeWorlds)) {
    return { complete: false, common: false, hasUnresolved: false };
  }

  const presentWorldIndexes = [];
  const absentWorldIndexes = [];
  const unresolvedWorldIndexes = [];
  let presentIndexCount = 0;
  let absentIndexCount = 0;
  let unresolvedIndexCount = 0;
  const appendOwnIndex = (array, index, value) => {
    // Do not use Array.prototype.push here. The current-viewer page can
    // install inherited numeric setters; these private read-set arrays must
    // publish only own data slots even in that hostile same realm.
    SAFE_OBJECT_DEFINE_PROPERTY(array, SAFE_STRING_CONSTRUCTOR(index), {
      value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  };
  for (let worldIndex = 0; worldIndex < worldCount; worldIndex += 1) {
    const row = worlds[worldIndex];
    const expectedWorld = expectedWorlds[worldIndex];
    if (!row || row.worldIndex !== worldIndex || typeof row.scenarioId !== 'string'
        || !expectedWorld || expectedWorld.worldIndex !== worldIndex
        || typeof expectedWorld.scenarioId !== 'string'
        || row.scenarioId !== expectedWorld.scenarioId
        || expectedWorld.complete !== true) {
      return { complete: false, common: false, hasUnresolved: false };
    }
    if (row.status === 'available') {
      appendOwnIndex(presentWorldIndexes, presentIndexCount++, worldIndex);
    } else if (row.status === 'outcome_unresolved') {
      appendOwnIndex(presentWorldIndexes, presentIndexCount++, worldIndex);
      appendOwnIndex(unresolvedWorldIndexes, unresolvedIndexCount++, worldIndex);
    } else if (row.status === 'not_available') {
      appendOwnIndex(absentWorldIndexes, absentIndexCount++, worldIndex);
    } else {
      // Missing/unknown provider disposition is not proof that the action
      // was absent from this world.
      return { complete: false, common: false, hasUnresolved: false };
    }
  }

  const sameIndexes = (left, right) => {
    if (left.length !== right.length) return false;
    for (let index = 0; index < left.length; index += 1) {
      if (left[index] !== right[index]) return false;
    }
    return true;
  };
  const reportedUnresolvedIndexes = [];
  for (let index = 0; index < availability.unresolvedOutcomeWorlds.length; index += 1) {
    const row = availability.unresolvedOutcomeWorlds[index];
    if (!row || !SAFE_NUMBER_IS_SAFE_INTEGER(row.worldIndex)
        || row.worldIndex < 0 || row.worldIndex >= worldCount
        || row.disposition !== 'action_outcome_unresolved'
        || typeof row.reasonCode !== 'string' || !safeStringTrim(row.reasonCode)) {
      return { complete: false, common: false, hasUnresolved: false };
    }
    appendOwnIndex(reportedUnresolvedIndexes, reportedUnresolvedIndexes.length, row.worldIndex);
  }
  if (availability.presentWorldCount !== presentWorldIndexes.length
      || !sameIndexes(availability.presentWorldIndexes, presentWorldIndexes)
      || !sameIndexes(availability.absentWorldIndexes, absentWorldIndexes)
      || !sameIndexes(reportedUnresolvedIndexes, unresolvedWorldIndexes)) {
    return { complete: false, common: false, hasUnresolved: false };
  }
  return {
    complete: true,
    common: presentWorldIndexes.length === worldCount,
    hasUnresolved: unresolvedWorldIndexes.length > 0,
    presentWorldCount: presentWorldIndexes.length,
    presentWorldIndexes,
    absentWorldIndexes
  };
}

function currentViewerReadinessFieldKnown(observation, field) {
  const row = observation && observation[field];
  if (!row || row.status !== 'observed') return false;
  if (field === 'available') {
    return typeof row.value === 'boolean'
      && ((row.value === true && row.sourceState === 'boolean_true')
        || (row.value === false && row.sourceState === 'boolean_false'));
  }
  return typeof row.value === 'number' && SAFE_NUMBER_IS_FINITE(row.value) && row.value >= 0
    && (row.sourceState === 'number_zero' || row.sourceState === 'number_positive')
    && ((row.value === 0 && row.sourceState === 'number_zero')
      || (row.value > 0 && row.sourceState === 'number_positive'));
}

function currentViewerReadinessBlocks(observation, hypothesisId) {
  const cooldown = observation && observation.cooldownRemaining;
  const charges = observation && observation.chargesRemaining;
  const available = observation && observation.available;
  const cooldownBlocks = currentViewerReadinessFieldKnown(observation, 'cooldownRemaining')
    && cooldown.value > 0;
  const chargesBlock = currentViewerReadinessFieldKnown(observation, 'chargesRemaining')
    && charges.value === 0;
  const availableBlocks = currentViewerReadinessFieldKnown(observation, 'available')
    && available.value === false;
  if (hypothesisId === 'positive_cooldown_blocks') return cooldownBlocks;
  if (hypothesisId === 'zero_charges_blocks') return chargesBlock;
  if (hypothesisId === 'explicit_unavailable_blocks') return availableBlocks;
  if (hypothesisId === 'any_observed_block') return cooldownBlocks || chargesBlock || availableBlocks;
  return false;
}

function readinessUnknownFields(candidateHandle, observation) {
  const fields = [];
  const readinessFields = ['cooldownRemaining', 'chargesRemaining', 'available'];
  for (let fieldIndex = 0; fieldIndex < readinessFields.length; fieldIndex += 1) {
    const field = readinessFields[fieldIndex];
    const row = observation && observation[field];
    if (!currentViewerReadinessFieldKnown(observation, field)) {
      safeArrayPush(fields, {
        candidateHandle,
        field,
        status: row && typeof row.status === 'string' ? row.status : 'unbound',
        sourceState: row && typeof row.sourceState === 'string' ? row.sourceState : 'not_reported'
      });
    }
  }
  return fields;
}

/**
 * Score the maintained Native candidate set once, then compare that score
 * under five explicit, unweighted interpretations of the same-response
 * current-viewer readiness observations. These overlays only suppress
 * candidates; they never create candidates, alter Native legality, or submit
 * an action. Missing or unbound descriptor fields make the cross-interpretation
 * result incomplete instead of being treated as ready.
 */
function scoreStrategicMovesAcrossReadinessHypotheses(options = {}) {
  return projectStrategicMovesAcrossReadinessHypothesesFromBaselineAnalysis(
    scoreStrategicMovesAcrossMechanicsHypotheses(options));
}

// Project readiness sensitivity from an already-computed mechanics ranking.
// This permits the browser transport to reuse the exact same current-response
// ranking rather than enumerate candidates or score every mechanics world twice.
function projectStrategicMovesAcrossReadinessHypothesesFromBaselineAnalysis(baselineAnalysis) {
  if (!baselineAnalysis || typeof baselineAnalysis !== 'object'
      || !baselineAnalysis.ranking || typeof baselineAnalysis.ranking !== 'object') {
    throw new TypeError('baselineAnalysis must contain the maintained mechanics ranking');
  }
  const ranking = baselineAnalysis.ranking;
  const candidateRows = ranking && SAFE_ARRAY_IS_ARRAY(ranking.rankedCandidates)
    ? ranking.rankedCandidates : [];
  const worldCount = ranking && SAFE_NUMBER_IS_SAFE_INTEGER(ranking.worldCount)
    ? ranking.worldCount : 0;
  const sourceCoverage = {
    totalCandidateCount: candidateRows.length,
    boundCandidateCount: 0,
    fullyObservedCandidateCount: 0,
    mechanicsExcludedCandidateCount: 0,
    mechanicsExcludedCandidateHandles: [],
    unknownFields: []
  };
  const projectedCandidates = [];
  const candidateSetCoverage = ranking && ranking.candidateSetCoverage;
  const expectedWorlds = candidateSetCoverage?.allWorlds;
  let allCommonCandidateScoresRobust = candidateRows.length > 0;
  for (let index = 0; index < candidateRows.length; index += 1) {
    const candidate = candidateRows[index];
    const mechanicsPresence = currentViewerMechanicsPresence(candidate, worldCount, expectedWorlds);
    const mechanicsExcluded = mechanicsPresence.complete
      && !mechanicsPresence.common
      && !mechanicsPresence.hasUnresolved
      && mechanicsPresence.presentWorldCount > 0
      && candidate.status === 'conditionally_available_or_unscored'
      && candidate.contractStable === true;
    const robust = mechanicsPresence.complete
      && mechanicsPresence.common
      && !mechanicsPresence.hasUnresolved
      && candidate.status === 'ranked'
      && candidate.contractStable === true
      && SAFE_NUMBER_IS_FINITE(candidate.worstCaseScore);
    if (!robust && !mechanicsExcluded) allCommonCandidateScoresRobust = false;
    const observation = robust ? currentViewerReadinessObservation(candidate) : null;
    if (mechanicsExcluded) {
      sourceCoverage.mechanicsExcludedCandidateCount += 1;
      safeArrayPush(sourceCoverage.mechanicsExcludedCandidateHandles, candidate.candidateHandle);
    } else {
      if (observation) sourceCoverage.boundCandidateCount += 1;
      const unknown = readinessUnknownFields(candidate.candidateHandle, observation);
      if (unknown.length === 0 && observation) sourceCoverage.fullyObservedCandidateCount += 1;
      for (let unknownIndex = 0; unknownIndex < unknown.length; unknownIndex += 1) {
        safeArrayPush(sourceCoverage.unknownFields, unknown[unknownIndex]);
      }
    }
    safeArrayPush(projectedCandidates, {
      candidateHandle: candidate.candidateHandle,
      executionKey: candidate.executionKey,
      worstCaseScore: robust ? candidate.worstCaseScore : null,
      robust,
      mechanicsExcluded,
      mechanicsPresence,
      observation
    });
  }
  const worldCandidateCoverageComplete = !!candidateSetCoverage
    && candidateSetCoverage.complete === true
    && currentViewerMechanicsWorldCoverageComplete(candidateSetCoverage, worldCount);
  const commonCandidateCount = candidateRows.length - sourceCoverage.mechanicsExcludedCandidateCount;
  const coverageComplete = candidateRows.length > 0
    && worldCandidateCoverageComplete
    && allCommonCandidateScoresRobust
    && sourceCoverage.boundCandidateCount === commonCandidateCount
    && sourceCoverage.fullyObservedCandidateCount === commonCandidateCount
    && sourceCoverage.unknownFields.length === 0;

  const profileDefinitions = [
    {
      id: 'descriptor_ignored',
      assumption: 'Keep the Native candidate set unchanged; descriptor observations do not affect this interpretation.'
    },
    {
      id: 'positive_cooldown_blocks',
      assumption: 'Treat an explicitly observed positive cooldown as a possible candidate block.'
    },
    {
      id: 'zero_charges_blocks',
      assumption: 'Treat an explicitly observed zero remaining charges as a possible candidate block.'
    },
    {
      id: 'explicit_unavailable_blocks',
      assumption: 'Treat an explicitly observed available=false descriptor as a possible candidate block.'
    },
    {
      id: 'any_observed_block',
      assumption: 'Treat any one of the three explicit block observations as sufficient in this counterfactual.'
    }
  ];
  const readinessHypotheses = [];
  for (let profileIndex = 0; profileIndex < profileDefinitions.length; profileIndex += 1) {
    const profile = profileDefinitions[profileIndex];
    const requiredReadinessFields = profile.id === 'positive_cooldown_blocks'
      ? ['cooldownRemaining']
      : profile.id === 'zero_charges_blocks' ? ['chargesRemaining']
        : profile.id === 'explicit_unavailable_blocks' ? ['available']
          : profile.id === 'any_observed_block'
            ? ['cooldownRemaining', 'chargesRemaining', 'available'] : [];
    const eligible = [];
    const blockedCandidateHandles = [];
    const unknownCandidateHandles = [];
    const unscoredCandidateHandles = [];
    const mechanicsExcludedCandidateHandles = [];
    const unknownFields = [];
    for (let candidateIndex = 0; candidateIndex < projectedCandidates.length; candidateIndex += 1) {
      const candidate = projectedCandidates[candidateIndex];
      if (candidate.mechanicsExcluded) {
        // The candidate remains in the union and in per-world diagnostics, but
        // cannot enter the all-mechanics-world readiness intersection.
        safeArrayPush(mechanicsExcludedCandidateHandles, candidate.candidateHandle);
        continue;
      }
      if (!candidate.robust) {
        safeArrayPush(unscoredCandidateHandles, candidate.candidateHandle);
        continue;
      }
      let candidateReadinessUnknown = false;
      for (let fieldIndex = 0; fieldIndex < requiredReadinessFields.length; fieldIndex += 1) {
        const field = requiredReadinessFields[fieldIndex];
        if (!currentViewerReadinessFieldKnown(candidate.observation, field)) {
          candidateReadinessUnknown = true;
          const row = candidate.observation && candidate.observation[field];
          safeArrayPush(unknownFields, {
            candidateHandle: candidate.candidateHandle,
            field,
            status: row && typeof row.status === 'string' ? row.status : 'unbound',
            sourceState: row && typeof row.sourceState === 'string' ? row.sourceState : 'not_reported'
          });
        }
      }
      const hasObservedBlock = currentViewerReadinessBlocks(candidate.observation, profile.id);
      // The combined profile is disjunctive: one explicitly observed blocker
      // is sufficient even if sibling fields are unknown. Keep those unknown
      // fields visible in the receipt/source coverage, but do not let them
      // cancel a known blocking value. With no observed blocker, unknownness
      // still withholds the candidate instead of treating it as ready.
      if (profile.id === 'any_observed_block' && hasObservedBlock) {
        safeArrayPush(blockedCandidateHandles, candidate.candidateHandle);
      } else if (candidateReadinessUnknown) {
        safeArrayPush(unknownCandidateHandles, candidate.candidateHandle);
      } else if (hasObservedBlock) {
        safeArrayPush(blockedCandidateHandles, candidate.candidateHandle);
      } else {
        safeArrayPush(eligible, candidate);
      }
    }
    let bestScore = null;
    let bestRows = [];
    for (let candidateIndex = 0; candidateIndex < eligible.length; candidateIndex += 1) {
      const candidate = eligible[candidateIndex];
      if (bestScore === null || candidate.worstCaseScore > bestScore) {
        bestScore = candidate.worstCaseScore;
        bestRows = [candidate];
      } else if (candidate.worstCaseScore === bestScore) {
        safeArrayPush(bestRows, candidate);
      }
    }
    const profileIncomplete = unknownCandidateHandles.length > 0 || unscoredCandidateHandles.length > 0;
    const uniqueBest = bestRows.length === 1 && !profileIncomplete;
    const status = profileIncomplete
      ? (unknownCandidateHandles.length > 0
        ? 'withheld_incomplete_readiness_evidence' : 'withheld_incomplete_candidate_coverage')
      : eligible.length === 0
        ? (blockedCandidateHandles.length > 0
          ? 'withheld_all_candidates_blocked' : 'withheld_no_robust_scored_candidates')
        : uniqueBest ? 'unique_best_under_interpretation' : 'withheld_readiness_tie';
    safeArrayPush(readinessHypotheses, {
      id: profile.id,
      assumption: profile.assumption,
      candidateCount: eligible.length,
      blockedCandidateHandles,
      unknownCandidateHandles,
      unscoredCandidateHandles,
      mechanicsExcludedCandidateHandles,
      unknownFields,
      status,
      candidateHandle: uniqueBest ? bestRows[0].candidateHandle : null,
      worstCaseScore: uniqueBest ? bestRows[0].worstCaseScore : null
    });
  }

  const firstHandle = readinessHypotheses[0].candidateHandle;
  let sameUniqueChoice = firstHandle !== null;
  for (let index = 0; index < readinessHypotheses.length; index += 1) {
    if (readinessHypotheses[index].status !== 'unique_best_under_interpretation'
        || readinessHypotheses[index].candidateHandle !== firstHandle) {
      sameUniqueChoice = false;
    }
  }
  const recommendation = !coverageComplete ? {
    status: 'withheld_incomplete_readiness_evidence',
    candidateHandle: null,
    liveSubmissionAuthorized: false
  } : sameUniqueChoice ? {
    status: 'stable_across_enumerated_readiness_interpretations',
    candidateHandle: firstHandle,
    qualification: 'stable_only_under_the_five_explicit_current_viewer_readiness_interpretations',
    liveSubmissionAuthorized: false
  } : {
    status: 'withheld_readiness_interpretation_sensitivity',
    candidateHandle: null,
    liveSubmissionAuthorized: false
  };

  return {
    schema: READINESS_RESULT_SCHEMA,
    status: recommendation.status,
    source: CURRENT_VIEWER_READINESS_SOURCE,
    authority: CURRENT_VIEWER_READINESS_AUTHORITY,
    candidateProvider: baselineAnalysis.candidateProvider,
    provenanceAuthenticatedByAdapter:
      baselineAnalysis.candidateProvider?.provenanceAuthenticatedByAdapter === true,
    interpretation: 'counterfactual_candidate_suppression_only',
    observationCoverage: {
      complete: coverageComplete,
      candidateSetStableAcrossMechanicsWorlds: candidateSetCoverage?.variesAcrossWorlds === false,
      nativeCandidateCoverageComplete: candidateSetCoverage?.complete === true,
      ...sourceCoverage
    },
    readinessHypotheses,
    recommendation,
    baselineAnalysis,
    probabilitiesAssigned: false,
    liveSubmissionAuthorized: false,
    qualification: 'unweighted_readiness_sensitivity_over_native_candidates_not_authoritative_legality_or_win_probability'
  };
}


const READINESS_SELECTION_RESULT_SCHEMA =
  'veyra.strategic_current_viewer_readiness_hypothesis_selection.v2';
const READINESS_SELECTION_PROFILE_IDS = [
  'descriptor_ignored',
  'positive_cooldown_blocks',
  'zero_charges_blocks',
  'explicit_unavailable_blocks',
  'any_observed_block'
];

function readinessSelectionProfileIdList() {
  const ids = new SAFE_ARRAY_CONSTRUCTOR(READINESS_SELECTION_PROFILE_IDS.length);
  for (let index = 0; index < READINESS_SELECTION_PROFILE_IDS.length; index += 1) {
    SAFE_OBJECT_DEFINE_PROPERTY(ids, SAFE_STRING_CONSTRUCTOR(index), {
      value: READINESS_SELECTION_PROFILE_IDS[index],
      enumerable: true, configurable: true, writable: true
    });
  }
  return ids;
}

/**
 * Choose only a Native candidate that survives every explicit, unweighted
 * current-viewer readiness interpretation. The score is already the
 * mechanics-world worst-case score; the readiness alternatives are an
 * additional availability dimension, not probabilities or server legality.
 *
 * Incomplete source/Native coverage is diagnostic only and never converts an
 * unknown descriptor field into either ready or blocked. A complete readiness
 * analysis with no common candidate or a top-score tie has no robust choice.
 */
function selectRobustCandidateAcrossReadinessHypotheses(readinessAnalysis) {
  const withheld = (status, reasonCode, candidateCount = 0, commonCandidateCount = 0,
    mechanicsExcludedCandidateCount = 0) => ({
    schema: READINESS_SELECTION_RESULT_SCHEMA,
    status,
    reasonCode,
    source: CURRENT_VIEWER_READINESS_SOURCE,
    authority: 'unweighted_readiness_hypothesis_policy_not_server_legality',
    evidenceClass: 'inferred_hypothesis',
    interpretation: 'intersection_of_unweighted_readiness_candidate_sets_and_mechanics_world_presence',
    candidateHandle: null,
    executionKey: null,
    worstCaseScore: null,
    candidateCount,
    commonCandidateCount,
    excludedCandidateCount: candidateCount > commonCandidateCount
      ? candidateCount - commonCandidateCount : 0,
    mechanicsExcludedCandidateCount,
    hypothesisIds: readinessSelectionProfileIdList(),
    probabilitiesAssigned: false,
    liveSubmissionAuthorized: false
  });

  if (!readinessAnalysis || typeof readinessAnalysis !== 'object'
      || readinessAnalysis.schema !== READINESS_RESULT_SCHEMA
      || readinessAnalysis.source !== CURRENT_VIEWER_READINESS_SOURCE
      || readinessAnalysis.authority !== CURRENT_VIEWER_READINESS_AUTHORITY
      || readinessAnalysis.probabilitiesAssigned !== false
      || readinessAnalysis.liveSubmissionAuthorized !== false
      || !readinessAnalysis.baselineAnalysis
      || typeof readinessAnalysis.baselineAnalysis !== 'object') {
    return withheld('withheld_invalid_readiness_analysis',
      'readiness_analysis_identity_or_authority_invalid');
  }

  const ranking = readinessAnalysis.baselineAnalysis.ranking;
  const candidateRows = ranking && SAFE_ARRAY_IS_ARRAY(ranking.rankedCandidates)
    ? ranking.rankedCandidates : [];
  const worldCount = ranking && SAFE_NUMBER_IS_SAFE_INTEGER(ranking.worldCount)
    ? ranking.worldCount : 0;
  const coverage = readinessAnalysis.observationCoverage;
  const nativeCoverage = ranking && ranking.candidateSetCoverage;
  const mechanicsExcludedHandles = coverage?.mechanicsExcludedCandidateHandles;
  const mechanicsExcludedCandidateCount = coverage?.mechanicsExcludedCandidateCount;
  const allWorldsComplete = currentViewerMechanicsWorldCoverageComplete(nativeCoverage, worldCount);
  const complete = coverage?.complete === true
    && typeof coverage.candidateSetStableAcrossMechanicsWorlds === 'boolean'
    && coverage.candidateSetStableAcrossMechanicsWorlds === (nativeCoverage?.variesAcrossWorlds === false)
    && coverage.nativeCandidateCoverageComplete === true
    && typeof nativeCoverage.variesAcrossWorlds === 'boolean'
    && coverage.totalCandidateCount === candidateRows.length
    && SAFE_NUMBER_IS_SAFE_INTEGER(mechanicsExcludedCandidateCount)
    && mechanicsExcludedCandidateCount >= 0
    && mechanicsExcludedCandidateCount <= candidateRows.length
    && SAFE_ARRAY_IS_ARRAY(mechanicsExcludedHandles)
    && mechanicsExcludedHandles.length === mechanicsExcludedCandidateCount
    && coverage.boundCandidateCount === candidateRows.length - mechanicsExcludedCandidateCount
    && coverage.fullyObservedCandidateCount === candidateRows.length - mechanicsExcludedCandidateCount
    && SAFE_ARRAY_IS_ARRAY(coverage.unknownFields)
    && coverage.unknownFields.length === 0
    && nativeCoverage?.complete === true
    && allWorldsComplete
    && worldCount > 0
    && candidateRows.length > 0;
  if (!complete) {
    return withheld('withheld_incomplete_readiness_evidence',
      'same_response_readiness_or_native_candidate_coverage_incomplete',
      candidateRows.length, 0,
      SAFE_NUMBER_IS_SAFE_INTEGER(mechanicsExcludedCandidateCount)
        ? mechanicsExcludedCandidateCount : 0);
  }

  // Candidate handles and execution keys are the stable join to the existing
  // Native provider result. Never construct a new action from descriptor data.
  // Partial-world candidates remain in the union, but are explicitly excluded
  // from the all-world intersection only when every absence is fully observed.
  const mechanicsExcludedByHandle = SAFE_OBJECT_CREATE(null);
  for (let index = 0; index < mechanicsExcludedHandles.length; index += 1) {
    const handle = mechanicsExcludedHandles[index];
    if (typeof handle !== 'string' || handle.length <= 10
        || safeObjectHasOwn(mechanicsExcludedByHandle, handle)) {
      return withheld('withheld_invalid_readiness_analysis',
        'duplicate_or_invalid_mechanics_excluded_candidate_identity',
        candidateRows.length, 0, mechanicsExcludedCandidateCount);
    }
    SAFE_OBJECT_DEFINE_PROPERTY(mechanicsExcludedByHandle, handle, {
      value: true, enumerable: true, configurable: true, writable: true
    });
  }

  const commonCandidateByHandle = SAFE_OBJECT_CREATE(null);
  for (let candidateIndex = 0; candidateIndex < candidateRows.length; candidateIndex += 1) {
    const candidate = candidateRows[candidateIndex];
    if (!candidate || typeof candidate !== 'object'
        || typeof candidate.candidateHandle !== 'string'
        || candidate.candidateHandle.length <= 10
        || typeof candidate.executionKey !== 'string' || candidate.executionKey.length === 0) {
      return withheld('withheld_incomplete_candidate_coverage',
        'native_candidate_identity_or_mechanics_coverage_unstable',
        candidateRows.length, 0, mechanicsExcludedCandidateCount);
    }
    for (let priorIndex = 0; priorIndex < candidateIndex; priorIndex += 1) {
      const prior = candidateRows[priorIndex];
      if (prior.candidateHandle === candidate.candidateHandle
          || prior.executionKey === candidate.executionKey) {
        return withheld('withheld_invalid_readiness_analysis',
          'duplicate_native_candidate_identity',
          candidateRows.length, 0, mechanicsExcludedCandidateCount);
      }
    }

    const presence = currentViewerMechanicsPresence(candidate, worldCount, nativeCoverage?.allWorlds);
    const listedAsMechanicsExcluded = safeObjectHasOwn(
      mechanicsExcludedByHandle, candidate.candidateHandle);
    const explicitlyMechanicsExcluded = presence.complete
      && !presence.common
      && !presence.hasUnresolved
      && presence.presentWorldCount > 0
      && candidate.status === 'conditionally_available_or_unscored'
      && candidate.contractStable === true;
    if (listedAsMechanicsExcluded !== explicitlyMechanicsExcluded) {
      return withheld('withheld_incomplete_candidate_coverage',
        'mechanics_world_presence_exclusion_does_not_match_candidate_receipt',
        candidateRows.length, 0, mechanicsExcludedCandidateCount);
    }

    if (explicitlyMechanicsExcluded) {
      SAFE_OBJECT_DEFINE_PROPERTY(commonCandidateByHandle, candidate.candidateHandle, {
        value: false, enumerable: true, configurable: true, writable: true
      });
      continue;
    }

    if (!presence.complete || !presence.common || presence.hasUnresolved
        || candidate.status !== 'ranked' || candidate.contractStable !== true
        || !SAFE_NUMBER_IS_FINITE(candidate.worstCaseScore)
        || candidate.availability?.presentWorldCount !== worldCount
        || candidate.availability?.totalWorldCount !== worldCount) {
      return withheld('withheld_incomplete_candidate_coverage',
        'native_candidate_identity_or_mechanics_coverage_unstable',
        candidateRows.length, 0, mechanicsExcludedCandidateCount);
    }
    SAFE_OBJECT_DEFINE_PROPERTY(commonCandidateByHandle, candidate.candidateHandle, {
      value: true, enumerable: true, configurable: true, writable: true
    });
  }

  const readinessHypotheses = readinessAnalysis.readinessHypotheses;
  if (!SAFE_ARRAY_IS_ARRAY(readinessHypotheses)
      || readinessHypotheses.length !== READINESS_SELECTION_PROFILE_IDS.length) {
    return withheld('withheld_incomplete_readiness_evidence',
      'readiness_interpretation_set_incomplete',
      candidateRows.length, 0, mechanicsExcludedCandidateCount);
  }

  for (let profileIndex = 0; profileIndex < READINESS_SELECTION_PROFILE_IDS.length; profileIndex += 1) {
    const profile = readinessHypotheses[profileIndex];
    if (!profile || profile.id !== READINESS_SELECTION_PROFILE_IDS[profileIndex]
        || !SAFE_ARRAY_IS_ARRAY(profile.blockedCandidateHandles)
        || !SAFE_ARRAY_IS_ARRAY(profile.unknownCandidateHandles)
        || !SAFE_ARRAY_IS_ARRAY(profile.unscoredCandidateHandles)
        || !SAFE_ARRAY_IS_ARRAY(profile.mechanicsExcludedCandidateHandles)
        || profile.unknownCandidateHandles.length > 0
        || profile.unscoredCandidateHandles.length > 0) {
      return withheld('withheld_incomplete_readiness_evidence',
        'readiness_profile_missing_or_unknown',
        candidateRows.length, 0, mechanicsExcludedCandidateCount);
    }
    if (profile.mechanicsExcludedCandidateHandles.length !== mechanicsExcludedHandles.length) {
      return withheld('withheld_invalid_readiness_analysis',
        'readiness_profile_mechanics_exclusion_count_mismatch',
        candidateRows.length, 0, mechanicsExcludedCandidateCount);
    }
    for (let index = 0; index < mechanicsExcludedHandles.length; index += 1) {
      if (profile.mechanicsExcludedCandidateHandles[index] !== mechanicsExcludedHandles[index]) {
        return withheld('withheld_invalid_readiness_analysis',
          'readiness_profile_mechanics_exclusion_identity_mismatch',
          candidateRows.length, 0, mechanicsExcludedCandidateCount);
      }
    }
    if (profile.candidateCount !== candidateRows.length
        - mechanicsExcludedCandidateCount - profile.blockedCandidateHandles.length) {
      return withheld('withheld_invalid_readiness_analysis',
        'readiness_profile_candidate_count_mismatch',
        candidateRows.length, 0, mechanicsExcludedCandidateCount);
    }
    for (let blockedIndex = 0; blockedIndex < profile.blockedCandidateHandles.length; blockedIndex += 1) {
      const handle = profile.blockedCandidateHandles[blockedIndex];
      // A candidate may be blocked by more than one readiness
      // interpretation. Its presence in the all-mechanics-world set is
      // immutable; the commonCandidateByHandle value records the cumulative
      // intersection and may already be false because an earlier profile
      // blocked this same candidate. Validate membership independently from
      // that accumulated exclusion state.
      if (typeof handle !== 'string'
          || !safeObjectHasOwn(commonCandidateByHandle, handle)
          || safeObjectHasOwn(mechanicsExcludedByHandle, handle)) {
        return withheld('withheld_invalid_readiness_analysis',
          'readiness_profile_references_noncommon_candidate',
          candidateRows.length, 0, mechanicsExcludedCandidateCount);
      }
      for (let priorIndex = 0; priorIndex < blockedIndex; priorIndex += 1) {
        if (profile.blockedCandidateHandles[priorIndex] === handle) {
          return withheld('withheld_invalid_readiness_analysis',
            'readiness_profile_duplicate_block_disposition',
            candidateRows.length, 0, mechanicsExcludedCandidateCount);
        }
      }
      SAFE_OBJECT_DEFINE_PROPERTY(commonCandidateByHandle, handle, {
        value: false, enumerable: true, configurable: true, writable: true
      });
    }
  }

  let commonCandidateCount = 0;
  const mechanicsCommonCandidateCount = candidateRows.length - mechanicsExcludedCandidateCount;
  let bestScore = null;
  let bestCandidate = null;
  let tiedBest = false;
  for (let candidateIndex = 0; candidateIndex < candidateRows.length; candidateIndex += 1) {
    const candidate = candidateRows[candidateIndex];
    if (commonCandidateByHandle[candidate.candidateHandle] !== true) continue;
    commonCandidateCount += 1;
    if (bestScore === null || candidate.worstCaseScore > bestScore) {
      bestScore = candidate.worstCaseScore;
      bestCandidate = candidate;
      tiedBest = false;
    } else if (candidate.worstCaseScore === bestScore) {
      tiedBest = true;
    }
  }

  if (commonCandidateCount === 0) {
    return mechanicsCommonCandidateCount === 0
      ? withheld('withheld_no_candidate_common_to_all_mechanics_worlds',
        'no_candidate_is_present_with_a_resolved_outcome_in_every_mechanics_world',
        candidateRows.length, 0, mechanicsExcludedCandidateCount)
      : withheld('withheld_no_candidate_common_to_all_interpretations',
        'every_all_world_candidate_is_blocked_in_at_least_one_readiness_interpretation',
        candidateRows.length, 0, mechanicsExcludedCandidateCount);
  }
  if (tiedBest) {
    return withheld('withheld_robust_candidate_tie',
      'multiple_common_candidates_share_the_highest_mechanics_worst_case_score',
      candidateRows.length, commonCandidateCount, mechanicsExcludedCandidateCount);
  }

  return {
    schema: READINESS_SELECTION_RESULT_SCHEMA,
    status: 'selected_robust_candidate',
    reasonCode: 'unique_highest_score_in_readiness_intersection',
    source: CURRENT_VIEWER_READINESS_SOURCE,
    authority: 'unweighted_readiness_hypothesis_policy_not_server_legality',
    evidenceClass: 'inferred_hypothesis',
    interpretation: 'intersection_of_unweighted_readiness_candidate_sets_and_mechanics_world_presence',
    candidateHandle: bestCandidate.candidateHandle,
    executionKey: bestCandidate.executionKey,
    worstCaseScore: bestScore,
    candidateCount: candidateRows.length,
    commonCandidateCount,
    excludedCandidateCount: candidateRows.length - commonCandidateCount,
    mechanicsExcludedCandidateCount,
    hypothesisIds: readinessSelectionProfileIdList(),
    probabilitiesAssigned: false,
    liveSubmissionAuthorized: false
  };
}


module.exports = {
  RESULT_SCHEMA,
  READINESS_RESULT_SCHEMA,
  scoreStrategicMovesAcrossMechanicsHypotheses,
  scoreStrategicMovesAcrossReadinessHypotheses,
  projectStrategicMovesAcrossReadinessHypothesesFromBaselineAnalysis,
  READINESS_SELECTION_RESULT_SCHEMA,
  selectRobustCandidateAcrossReadinessHypotheses
};
