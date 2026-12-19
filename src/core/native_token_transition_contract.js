'use strict';

// Shared supported-subset token transition contract. Both the current-viewer
// envelope producer and NativeTransition consume this validator after their
// own-data boundaries have detached caller-controlled values. It defines the
// ledger shape and affordability arithmetic only; it does not assert that
// source-observed cost timing, gains, refunds or free-token procs are proven.
const SCHEMA = 'veyra.native_token_transition_contract.v1';
const CURRENT_VIEWER_DESCRIPTOR_BINDING_SCHEMA = 'veyra.current_viewer_skill_descriptor_binding.r420.v1';
const CURRENT_VIEWER_DESCRIPTOR_METADATA_SCHEMA = 'veyra.current_viewer_skill_descriptor_metadata.r422.v2';
const FIELDS = Object.freeze([
  'cost', 'gain', 'max', 'costPhase', 'gainPhase', 'gainOnlyIfActorAlive'
]);
const NUMERIC_FIELDS = Object.freeze(['cost', 'gain', 'max']);

const ARRAY_IS_ARRAY = Array.isArray;
const GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const DEFINE_PROPERTY = Object.defineProperty;
const FREEZE = Object.freeze;
const NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const REFLECT_APPLY = Reflect.apply;
const REFLECT_OWN_KEYS = Reflect.ownKeys;
const ARRAY_JOIN = Array.prototype.join;
const TYPE_ERROR = TypeError;
const ERROR = Error;
const RANGE_ERROR = RangeError;
const STRING_CONSTRUCTOR = String;
const STRING_CHAR_CODE_AT = String.prototype.charCodeAt;
const STRING_SLICE = String.prototype.slice;
const STRING_ENDS_WITH = String.prototype.endsWith;
const STRING_TRIM = String.prototype.trim;
const OBJECT_IS = Object.is;
const TOKEN_TRANSITION_REVALIDATION_ORDER = Object.freeze([
  'gainOnlyIfActorAlive', 'gainPhase', 'costPhase', 'max', 'gain', 'cost'
]);
const PREPARED_TRANSITION_FIELDS = Object.freeze([
  'before', 'cost', 'afterCost', 'gain', 'max', 'costPhase', 'gainPhase', 'gainOnlyIfActorAlive'
]);
const PREPARED_TRANSITION_REVALIDATION_ORDER = Object.freeze([
  'gainOnlyIfActorAlive', 'gainPhase', 'costPhase', 'max', 'gain', 'afterCost', 'cost', 'before'
]);

function hasOwn(value, key) {
  return REFLECT_APPLY(HAS_OWN_PROPERTY, value, [key]);
}

function defineErrorDetail(error, key, value) {
  DEFINE_PROPERTY(error, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true
  });
}

function fail(ErrorType, code, message, details = null) {
  const error = new ErrorType(message);
  if (code) defineErrorDetail(error, 'code', code);
  if (details) {
    const keys = REFLECT_OWN_KEYS(details);
    for (let index = 0; index < keys.length; index += 1) {
      const key = keys[index];
      defineErrorDetail(error, key, details[key]);
    }
  }
  throw error;
}

function tokenLedgerStateFailure(code, field, reason, message) {
  fail(TYPE_ERROR, code, message || ('actor token ledger field ' + field + ' is invalid (' + reason + ')'), {
    field,
    reason
  });
}

/**
 * Validate one detached token transition against the maintained cost source
 * and the actor's current numeric ledger. The transition must already be a
 * private own-data snapshot (the consumers establish that boundary first).
 *
 * A structurally valid but unaffordable transition is returned with
 * affordable:false; the caller decides whether that means candidate exclusion
 * or a rejected Engine execution.
 */
function prepareNativeTokenTransition({
  transition,
  skillName,
  canonicalCost,
  suppliedSkillCost,
  suppliedSkillCostDeclared = suppliedSkillCost !== undefined,
  allowCustomResolver = false,
  actorId = '<unknown>',
  actorTokens,
  actorTokensMaxPresent = false,
  actorTokensMaxValue = undefined,
  tokenLedgerStateErrorCode = null,
  tokenTransitionErrorLabel = null,
  tokenTransitionInputErrorCode = null
} = {}) {
  if (!transition || typeof transition !== 'object' || ARRAY_IS_ARRAY(transition)) {
    fail(ERROR, 'STRATEGY_TOKEN_TRANSITION_MISSING',
      'action ' + skillName + ' requires an explicit tokenTransition ledger');
  }

  const normalized = {};
  const missing = [];
  for (let fieldIndex = 0; fieldIndex < FIELDS.length; fieldIndex += 1) {
    const field = FIELDS[fieldIndex];
    let descriptor;
    try {
      descriptor = GET_OWN_PROPERTY_DESCRIPTOR(transition, field);
    } catch (_reflectionError) {
      if (tokenTransitionInputErrorCode) {
        tokenLedgerStateFailure(tokenTransitionInputErrorCode,
          'tokenTransition.' + field, 'descriptor_reflection_failed',
          'tokenTransition.' + field + ' descriptor could not be inspected');
      }
      fail(TYPE_ERROR, null, 'tokenTransition.' + field + ' descriptor could not be inspected');
    }
    if (!descriptor) {
      missing[missing.length] = field;
      continue;
    }
    if (!descriptor.enumerable || !hasOwn(descriptor, 'value')) {
      if (tokenTransitionInputErrorCode) {
        const reason = hasOwn(descriptor, 'value') ? 'not_own_enumerable_data' : 'accessor';
        tokenLedgerStateFailure(tokenTransitionInputErrorCode,
          'tokenTransition.' + field, reason,
          'tokenTransition.' + field + ' must be an own enumerable data property');
      }
      fail(TYPE_ERROR, null,
        'tokenTransition.' + field + ' must be an own enumerable data property');
    }
    DEFINE_PROPERTY(normalized, field, {
      value: descriptor.value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  if (missing.length) {
    fail(TYPE_ERROR, null,
      'tokenTransition for ' + skillName + ' missing ' + REFLECT_APPLY(ARRAY_JOIN, missing, [', ']));
  }

  const transitionErrorLabel = typeof tokenTransitionErrorLabel === 'string'
    && tokenTransitionErrorLabel ? tokenTransitionErrorLabel : 'tokenTransition';

  for (let fieldIndex = 0; fieldIndex < NUMERIC_FIELDS.length; fieldIndex += 1) {
    const field = NUMERIC_FIELDS[fieldIndex];
    const value = normalized[field];
    if (!NUMBER_IS_SAFE_INTEGER(value) || value < 0) {
      fail(TYPE_ERROR, null,
        transitionErrorLabel + '.' + field + ' must be a nonnegative safe integer');
    }
  }

  // The canonical book owns maintained-skill prices. A registered custom
  // resolver owns only its mechanics and must provide an explicit safe-integer
  // price that matches this same ledger.
  if (NUMBER_IS_SAFE_INTEGER(canonicalCost) && canonicalCost >= 0) {
    if (suppliedSkillCost !== undefined
        && (!NUMBER_IS_SAFE_INTEGER(suppliedSkillCost)
          || suppliedSkillCost !== canonicalCost)) {
      fail(ERROR, 'STRATEGY_SKILL_COST_RULE_MISMATCH',
        'action ' + skillName + ' skill cost conflicts with the canonical skill book',
        { expectedCost: canonicalCost, actualCost: suppliedSkillCost });
    }
    if (normalized.cost !== canonicalCost) {
      fail(ERROR, 'STRATEGY_SKILL_COST_MISMATCH',
        'action ' + skillName + ' tokenTransition cost conflicts with the canonical skill book',
        { expectedCost: canonicalCost, actualCost: normalized.cost });
    }
  } else if (allowCustomResolver === true) {
    if (suppliedSkillCostDeclared !== true
        || !NUMBER_IS_SAFE_INTEGER(suppliedSkillCost)
        || suppliedSkillCost < 0) {
      fail(ERROR, 'STRATEGY_CUSTOM_SKILL_COST_INVALID',
        'custom action ' + skillName + ' requires an own nonnegative safe-integer skill.cost',
        {
          expectedCostShape: 'own_nonnegative_safe_integer',
          actualCost: suppliedSkillCost,
          suppliedSkillCostDeclared: suppliedSkillCostDeclared === true
        });
    }
    if (normalized.cost !== suppliedSkillCost) {
      fail(ERROR, 'STRATEGY_CUSTOM_SKILL_COST_MISMATCH',
        'custom action ' + skillName + ' skill cost conflicts with its tokenTransition ledger',
        { expectedCost: suppliedSkillCost, actualCost: normalized.cost });
    }
  } else {
    fail(ERROR, 'STRATEGY_SKILL_COST_RULE_MISSING',
      'action ' + skillName + ' has no canonical token cost or registered custom resolver');
  }

  if (normalized.max <= 0) {
    fail(RANGE_ERROR, null, 'tokenTransition.max must be greater than zero');
  }
  if (normalized.costPhase !== 'before_action' && normalized.costPhase !== 'after_action') {
    fail(TYPE_ERROR, null, 'tokenTransition.costPhase must be before_action or after_action');
  }
  if (normalized.gainPhase !== 'after_action') {
    fail(TYPE_ERROR, null, 'tokenTransition.gainPhase must be after_action');
  }
  if (typeof normalized.gainOnlyIfActorAlive !== 'boolean') {
    fail(TYPE_ERROR, null, 'tokenTransition.gainOnlyIfActorAlive must be boolean');
  }

  if (!NUMBER_IS_SAFE_INTEGER(actorTokens) || actorTokens < 0 || actorTokens > normalized.max) {
    const message = 'actor ' + actorId + ' requires a valid tokens value within tokenTransition.max (a nonnegative safe-integer tokens value)';
    if (tokenLedgerStateErrorCode) {
      tokenLedgerStateFailure(tokenLedgerStateErrorCode, 'tokens', 'not_nonnegative_safe_integer_within_max', message);
    }
    fail(TYPE_ERROR, null, message);
  }

  if (typeof actorTokensMaxPresent !== 'boolean') {
    fail(TYPE_ERROR, null, 'actorTokensMaxPresent must be boolean');
  }
  if (actorTokensMaxPresent && actorTokensMaxValue === undefined) {
    tokenLedgerStateFailure(
      tokenLedgerStateErrorCode || 'STRATEGY_TOKEN_LEDGER_STATE_INVALID',
      'tokensMax',
      'undefined_own_data',
      'actor ' + actorId + ' token maximum is present as undefined rather than a valid value or nullable sentinel'
    );
  }
  if (actorTokensMaxPresent && actorTokensMaxValue !== null) {
    if (!NUMBER_IS_SAFE_INTEGER(actorTokensMaxValue) || actorTokensMaxValue < 0) {
      tokenLedgerStateFailure(
        tokenLedgerStateErrorCode || 'STRATEGY_TOKEN_LEDGER_STATE_INVALID',
        'tokensMax',
        'not_nonnegative_safe_integer'
      );
    }
    if (actorTokensMaxValue !== normalized.max) {
      fail(ERROR, 'STRATEGY_TOKEN_MAX_MISMATCH',
        'actor ' + actorId + ' token maximum conflicts with the action ledger',
        { expected: normalized.max, actual: actorTokensMaxValue });
    }
  }

  const affordable = normalized.cost <= actorTokens;
  const tokenTransition = FREEZE(normalized);
  return FREEZE({
    schema: SCHEMA,
    affordable,
    status: affordable ? 'affordable' : 'unaffordable',
    before: actorTokens,
    afterCost: affordable ? actorTokens - normalized.cost : null,
    costPhase: normalized.costPhase,
    gainPhase: normalized.gainPhase,
    cost: normalized.cost,
    gain: normalized.gain,
    max: normalized.max,
    gainOnlyIfActorAlive: normalized.gainOnlyIfActorAlive,
    tokenTransition
  });
}


/**
 * Calculate the one supported Native token settlement result from a detached
 * ledger snapshot and the post-action actor-life observation. NativeTransition
 * commits this result transactionally; StrategicPolicy applies the same result
 * to its private counterfactual roster. Keep the arithmetic here so cost phase,
 * survival gating, cap headroom and overflow cannot drift between consumers.
 *
 * This helper does not establish that a source actually uses a particular
 * gain/refund/proc rule. Callers must pass only a transition already admitted
 * by their maintained source/decision contract.
 */
function calculateNativeTokenSettlement({
  before,
  cost,
  costPhase,
  gain,
  max,
  gainOnlyIfActorAlive,
  actorAlive
} = {}) {
  const numericFields = [
    ['before', before],
    ['cost', cost],
    ['gain', gain],
    ['max', max]
  ];
  for (let index = 0; index < numericFields.length; index += 1) {
    // Do not destructure the tuple: Native can resume after caller-controlled
    // descriptor traps have replaced Array.prototype[Symbol.iterator].
    const field = numericFields[index][0];
    const value = numericFields[index][1];
    if (!NUMBER_IS_SAFE_INTEGER(value) || value < 0) {
      fail(TYPE_ERROR, 'STRATEGY_TOKEN_SETTLEMENT_INPUT_INVALID',
        'token settlement ' + field + ' must be a nonnegative safe integer',
        { field, reason: 'not_nonnegative_safe_integer' });
    }
  }
  if (max < 1 || before > max) {
    fail(RANGE_ERROR, 'STRATEGY_TOKEN_SETTLEMENT_INPUT_INVALID',
      'token settlement balance must be within its positive declared maximum',
      { field: 'before', reason: 'outside_declared_max' });
  }
  if (cost > before) {
    fail(RANGE_ERROR, 'STRATEGY_TOKEN_SETTLEMENT_INPUT_INVALID',
      'token settlement cost would make the actor balance negative',
      { field: 'cost', reason: 'unaffordable_at_settlement' });
  }
  if (costPhase !== 'before_action' && costPhase !== 'after_action') {
    fail(TYPE_ERROR, 'STRATEGY_TOKEN_SETTLEMENT_INPUT_INVALID',
      'token settlement costPhase must be before_action or after_action',
      { field: 'costPhase', reason: 'unsupported_phase' });
  }
  if (typeof gainOnlyIfActorAlive !== 'boolean') {
    fail(TYPE_ERROR, 'STRATEGY_TOKEN_SETTLEMENT_INPUT_INVALID',
      'token settlement gainOnlyIfActorAlive must be boolean',
      { field: 'gainOnlyIfActorAlive', reason: 'not_boolean' });
  }
  if (gainOnlyIfActorAlive && typeof actorAlive !== 'boolean') {
    fail(TYPE_ERROR, 'STRATEGY_TOKEN_SETTLEMENT_INPUT_INVALID',
      'alive-gated token settlement requires an explicit post-action boolean life state',
      { field: 'actorAlive', reason: 'not_boolean' });
  }

  const afterCost = before - cost;
  const expectedTokensAtSettlement = costPhase === 'before_action' ? afterCost : before;
  const gainAllowed = !gainOnlyIfActorAlive || actorAlive === true;
  const eligibleGain = gainAllowed ? gain : 0;
  const headroom = max - afterCost;
  // Subtract headroom instead of adding an arbitrarily large declared gain to
  // the balance. Both applied gain and overflow remain exact safe integers.
  const appliedGain = eligibleGain < headroom ? eligibleGain : headroom;
  const overflow = eligibleGain - appliedGain;
  const after = afterCost + appliedGain;

  return FREEZE({
    before,
    cost,
    costPhase,
    gainPhase: 'after_action',
    afterCost,
    requestedGain: gain,
    eligibleGain,
    gainOnlyIfActorAlive,
    gainAllowed,
    appliedGain,
    overflow,
    after,
    max,
    expectedTokensAtSettlement
  });
}


const CURRENT_VIEWER_TOKEN_PROVIDER_ID = 'veyra-r244-current-viewer-me-skills-v1';

function tokenReadinessFailure(field, reason) {
  fail(TYPE_ERROR, 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH',
    'Native token ledger readiness failed its ' + reason + ' contract', { field, reason });
}

function isNonEmptyString(value) {
  return typeof value === 'string'
    && REFLECT_APPLY(STRING_TRIM, value, []).length > 0;
}

function appendOwnArrayValues(target, ...items) {
  for (let index = 0; index < items.length; index += 1) {
    const key = REFLECT_APPLY(STRING_CONSTRUCTOR, undefined, [target.length]);
    DEFINE_PROPERTY(target, key, {
      value: items[index], enumerable: true, configurable: true, writable: true
    });
  }
}

function isSha256Hex(value) {
  if (typeof value !== 'string' || value.length !== 64) return false;
  for (let index = 0; index < value.length; index += 1) {
    const code = REFLECT_APPLY(STRING_CHAR_CODE_AT, value, [index]);
    if (!((code >= 48 && code <= 57)
        || (code >= 65 && code <= 70)
        || (code >= 97 && code <= 102))) return false;
  }
  return true;
}

function captureTokenTransitionReadSet(
  record,
  label,
  fields = FIELDS,
  revalidationOrder = TOKEN_TRANSITION_REVALIDATION_ORDER
) {
  const values = {};
  const descriptors = {};
  for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
    const field = fields[fieldIndex];
    let descriptor;
    try {
      descriptor = GET_OWN_PROPERTY_DESCRIPTOR(record, field);
    } catch (_reflectionError) {
      tokenReadinessFailure(label + '.' + field, 'descriptor_reflection_failed');
    }
    if (!descriptor || descriptor.enumerable !== true || !hasOwn(descriptor, 'value')) {
      tokenReadinessFailure(label + '.' + field,
        descriptor ? 'not_own_enumerable_data' : 'missing_own_data');
    }
    DEFINE_PROPERTY(values, field, {
      value: descriptor.value, enumerable: true, configurable: true, writable: true
    });
    DEFINE_PROPERTY(descriptors, field, {
      value: {
        value: descriptor.value,
        enumerable: descriptor.enumerable,
        configurable: descriptor.configurable,
        writable: descriptor.writable
      },
      enumerable: true, configurable: true, writable: true
    });
  }

  function revalidatePass(reverse) {
    for (let index = 0; index < fields.length; index += 1) {
      const field = reverse ? revalidationOrder[index] : fields[index];
      const expected = descriptors[field];
      let current;
      try {
        current = GET_OWN_PROPERTY_DESCRIPTOR(record, field);
      } catch (_reflectionError) {
        tokenReadinessFailure(label + '.' + field, 'descriptor_reflection_failed');
      }
      if (!current || current.enumerable !== true || !hasOwn(current, 'value')
          || !OBJECT_IS(current.value, expected.value)
          || current.enumerable !== expected.enumerable
          || current.configurable !== expected.configurable
          || current.writable !== expected.writable) {
        tokenReadinessFailure(label + '.' + field, 'source_changed_during_snapshot');
      }
    }
  }

  return {
    values,
    revalidatePass,
    revalidate() {
      for (let pass = 0; pass < 3; pass += 1) revalidatePass(pass !== 1);
      return true;
    }
  };
}

function captureOwnDataReadSet(record, fields, label) {
  if (!record || typeof record !== 'object' || ARRAY_IS_ARRAY(record)) {
    tokenReadinessFailure(label, 'missing_or_invalid');
  }
  const values = {};
  const descriptors = {};
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    let descriptor;
    try {
      descriptor = GET_OWN_PROPERTY_DESCRIPTOR(record, field);
    } catch (_reflectionError) {
      tokenReadinessFailure(label + '.' + field, 'descriptor_reflection_failed');
    }
    if (!descriptor || descriptor.enumerable !== true || !hasOwn(descriptor, 'value')) {
      tokenReadinessFailure(label + '.' + field,
        descriptor ? 'not_own_enumerable_data' : 'missing_own_data');
    }
    DEFINE_PROPERTY(values, field, {
      value: descriptor.value, enumerable: true, configurable: true, writable: true
    });
    DEFINE_PROPERTY(descriptors, field, {
      value: {
        value: descriptor.value,
        enumerable: descriptor.enumerable,
        configurable: descriptor.configurable,
        writable: descriptor.writable
      },
      enumerable: true, configurable: true, writable: true
    });
  }

  function revalidatePass(reverse) {
    for (let index = 0; index < fields.length; index += 1) {
      const field = reverse ? fields[fields.length - 1 - index] : fields[index];
      const expected = descriptors[field];
      let current;
      try {
        current = GET_OWN_PROPERTY_DESCRIPTOR(record, field);
      } catch (_reflectionError) {
        tokenReadinessFailure(label + '.' + field, 'descriptor_reflection_failed');
      }
      if (!current || current.enumerable !== true || !hasOwn(current, 'value')
          || !OBJECT_IS(current.value, expected.value)
          || current.enumerable !== expected.enumerable
          || current.configurable !== expected.configurable
          || current.writable !== expected.writable) {
        tokenReadinessFailure(label + '.' + field, 'source_changed_during_snapshot');
      }
    }
  }

  return { values, revalidatePass };
}

function captureOwnStringArrayReadSet(value, label) {
  if (!ARRAY_IS_ARRAY(value)) tokenReadinessFailure(label, 'not_array');
  let lengthDescriptor;
  try {
    lengthDescriptor = GET_OWN_PROPERTY_DESCRIPTOR(value, 'length');
  } catch (_reflectionError) {
    tokenReadinessFailure(label + '.length', 'descriptor_reflection_failed');
  }
  if (!lengthDescriptor || !hasOwn(lengthDescriptor, 'value')
      || !NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
      || lengthDescriptor.value < 1 || lengthDescriptor.value > 256) {
    tokenReadinessFailure(label + '.length', 'invalid_bounded_length');
  }
  const values = [];
  const descriptors = {};
  DEFINE_PROPERTY(descriptors, 'length', {
    value: {
      value: lengthDescriptor.value,
      enumerable: lengthDescriptor.enumerable,
      configurable: lengthDescriptor.configurable,
      writable: lengthDescriptor.writable
    },
    enumerable: true, configurable: true, writable: true
  });
  for (let index = 0; index < lengthDescriptor.value; index += 1) {
    const key = REFLECT_APPLY(STRING_CONSTRUCTOR, undefined, [index]);
    let descriptor;
    try {
      descriptor = GET_OWN_PROPERTY_DESCRIPTOR(value, key);
    } catch (_reflectionError) {
      tokenReadinessFailure(label + '[' + index + ']', 'descriptor_reflection_failed');
    }
    if (!descriptor || descriptor.enumerable !== true || !hasOwn(descriptor, 'value')
        || typeof descriptor.value !== 'string' || !isNonEmptyString(descriptor.value)) {
      tokenReadinessFailure(label + '[' + index + ']', 'not_own_nonempty_string');
    }
    for (let prior = 0; prior < values.length; prior += 1) {
      if (values[prior] === descriptor.value) {
        tokenReadinessFailure(label + '[' + index + ']', 'duplicate_source_field');
      }
    }
    DEFINE_PROPERTY(values, key, {
      value: descriptor.value, enumerable: true, configurable: true, writable: true
    });
    DEFINE_PROPERTY(descriptors, key, {
      value: {
        value: descriptor.value,
        enumerable: descriptor.enumerable,
        configurable: descriptor.configurable,
        writable: descriptor.writable
      },
      enumerable: true, configurable: true, writable: true
    });
  }

  function revalidatePass(reverse) {
    const count = lengthDescriptor.value + 1;
    for (let index = 0; index < count; index += 1) {
      const offset = reverse ? count - 1 - index : index;
      const key = offset === 0
        ? 'length'
        : REFLECT_APPLY(STRING_CONSTRUCTOR, undefined, [offset - 1]);
      const expected = descriptors[key];
      let current;
      try {
        current = GET_OWN_PROPERTY_DESCRIPTOR(value, key);
      } catch (_reflectionError) {
        tokenReadinessFailure(label + '.' + key, 'descriptor_reflection_failed');
      }
      if (!current || !hasOwn(current, 'value')
          || !OBJECT_IS(current.value, expected.value)
          || current.enumerable !== expected.enumerable
          || current.configurable !== expected.configurable
          || current.writable !== expected.writable) {
        tokenReadinessFailure(label + '.' + key, 'source_changed_during_snapshot');
      }
    }
  }
  return { values, revalidatePass };
}

function confirmOwnDataReadSets(readSets) {
  // Every Proxy-capable descriptor callback can mutate a record whose read
  // set was already checked in this same pass. Three alternating sweeps make
  // the last callback in one direction observable in the next direction.
  for (let pass = 0; pass < 3; pass += 1) {
    const reverse = pass !== 1;
    for (let index = 0; index < readSets.length; index += 1) {
      const readSet = readSets[reverse ? readSets.length - 1 - index : index];
      readSet.revalidatePass(reverse);
    }
  }
  return true;
}

function ownEnumerableDataValue(record, field, label) {
  let descriptor;
  try {
    descriptor = GET_OWN_PROPERTY_DESCRIPTOR(record, field);
  } catch (_reflectionError) {
    tokenReadinessFailure(label, 'descriptor_reflection_failed');
  }
  if (!descriptor || descriptor.enumerable !== true || !hasOwn(descriptor, 'value')) {
    tokenReadinessFailure(label, descriptor ? 'not_own_enumerable_data' : 'missing_own_data');
  }
  return descriptor.value;
}

function ownStringArray(record, field, label, readSets) {
  const value = ownEnumerableDataValue(record, field, label);
  const readSet = captureOwnStringArrayReadSet(value, label);
  appendOwnArrayValues(readSets, readSet);
  return readSet.values;
}

function sameStringArray(left, right) {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

function stringArrayIncludes(values, expected) {
  for (let index = 0; index < values.length; index += 1) {
    if (values[index] === expected) return true;
  }
  return false;
}

// Revalidate the lossless same-response skill descriptor at the transaction
// boundary. Candidate admission already checks me.skills.cost against the
// canonical skill book; execution must not rely solely on a mutable "satisfied"
// gate receipt when the descriptor graph is still part of the candidate.
// cost_base/cost_scaled/multiplier/free-proc fields remain observations only:
// no formula or proc semantics are inferred here.
function validateCurrentViewerSkillDescriptorCost({
  action,
  actionViewerDescriptor,
  evidenceDescriptor,
  transition,
  readSets
} = {}) {
  const label = 'currentViewerSkillDescriptor';
  if (!actionViewerDescriptor || typeof actionViewerDescriptor !== 'object'
      || ARRAY_IS_ARRAY(actionViewerDescriptor)) {
    tokenReadinessFailure(label, 'full_descriptor_snapshot_missing');
  }

  // Capture all identity, source and cost-bearing references/values before
  // traversing the caller-controlled sourceFieldsPresent arrays. Their Proxy
  // descriptor traps may mutate any other object reachable from the candidate.
  const bindingReadSet = captureOwnDataReadSet(
    actionViewerDescriptor, ['schema', 'identity', 'source', 'descriptor'], label
  );
  appendOwnArrayValues(readSets, bindingReadSet);
  const evidenceReadSet = captureOwnDataReadSet(
    evidenceDescriptor, ['source', 'descriptorSchema', 'sourceFieldsPresent', 'identity'],
    'legalityEvidence.currentViewerSkillDescriptor'
  );
  appendOwnArrayValues(readSets, evidenceReadSet);

  const binding = bindingReadSet.values;
  const evidence = evidenceReadSet.values;
  if (binding.schema !== CURRENT_VIEWER_DESCRIPTOR_BINDING_SCHEMA) {
    tokenReadinessFailure(label + '.schema', 'schema_mismatch');
  }
  const fullIdentity = binding.identity;
  if (!fullIdentity || typeof fullIdentity !== 'object' || ARRAY_IS_ARRAY(fullIdentity)) {
    tokenReadinessFailure(label + '.identity', 'missing_or_invalid');
  }
  if (!isNonEmptyString(binding.source) || binding.source !== evidence.source) {
    tokenReadinessFailure(label + '.source', 'source_binding_mismatch');
  }

  const skillDescriptor = binding.descriptor;
  if (!skillDescriptor || typeof skillDescriptor !== 'object' || ARRAY_IS_ARRAY(skillDescriptor)) {
    tokenReadinessFailure(label + '.descriptor', 'missing_or_invalid');
  }
  const skillDescriptorReadSet = captureOwnDataReadSet(
    skillDescriptor, ['name', 'descriptorMetadata'], label + '.descriptor'
  );
  appendOwnArrayValues(readSets, skillDescriptorReadSet);
  const row = skillDescriptorReadSet.values;
  const metadata = row.descriptorMetadata;
  if (!metadata || typeof metadata !== 'object' || ARRAY_IS_ARRAY(metadata)) {
    tokenReadinessFailure(label + '.descriptor.descriptorMetadata', 'missing_or_invalid');
  }
  const metadataReadSet = captureOwnDataReadSet(
    metadata, ['schema', 'descriptorSchema', 'sourceFieldsPresent', 'rawDescriptor'],
    label + '.descriptor.descriptorMetadata'
  );
  appendOwnArrayValues(readSets, metadataReadSet);
  const metadataValues = metadataReadSet.values;
  if (metadataValues.schema !== CURRENT_VIEWER_DESCRIPTOR_METADATA_SCHEMA) {
    tokenReadinessFailure(label + '.descriptor.descriptorMetadata.schema', 'schema_mismatch');
  }
  if (!isNonEmptyString(metadataValues.descriptorSchema)
      || evidence.descriptorSchema !== metadataValues.descriptorSchema) {
    tokenReadinessFailure(label + '.descriptor.descriptorMetadata.descriptorSchema',
      'descriptor_schema_binding_mismatch');
  }

  const rawDescriptor = metadataValues.rawDescriptor;
  if (!rawDescriptor || typeof rawDescriptor !== 'object' || ARRAY_IS_ARRAY(rawDescriptor)) {
    tokenReadinessFailure(label + '.descriptor.descriptorMetadata.rawDescriptor', 'missing_or_invalid');
  }
  const rawDescriptorReadSet = captureOwnDataReadSet(
    rawDescriptor, ['name', 'cost'], label + '.descriptor.descriptorMetadata.rawDescriptor'
  );
  appendOwnArrayValues(readSets, rawDescriptorReadSet);
  const raw = rawDescriptorReadSet.values;

  const actionReadSet = captureOwnDataReadSet(
    action, ['skill', 'tokenTransition'], 'action'
  );
  appendOwnArrayValues(readSets, actionReadSet);
  const sourceTransitionReadSet = captureTokenTransitionReadSet(
    actionReadSet.values.tokenTransition, 'action.tokenTransition'
  );
  // The Engine-prepared transition carries before and afterCost in addition
  // to the source ledger fields. Capture all fields in this exact prepared shape
  // so readiness never has to re-read those values through caller [[Get]].
  const preparedTransitionReadSet = captureTokenTransitionReadSet(
    transition, 'transition', PREPARED_TRANSITION_FIELDS,
    PREPARED_TRANSITION_REVALIDATION_ORDER
  );
  appendOwnArrayValues(readSets, sourceTransitionReadSet, preparedTransitionReadSet);
  const skill = actionReadSet.values.skill;
  if (!skill || typeof skill !== 'object' || ARRAY_IS_ARRAY(skill)) {
    tokenReadinessFailure('action.skill', 'missing_or_invalid');
  }
  const skillReadSet = captureOwnDataReadSet(skill, ['name', 'cost'], 'action.skill');
  appendOwnArrayValues(readSets, skillReadSet);
  const skillValues = skillReadSet.values;
  if (!isNonEmptyString(raw.name) || raw.name !== row.name || row.name !== skillValues.name) {
    tokenReadinessFailure(label + '.descriptor.name', 'skill_name_binding_mismatch');
  }

  const rawCost = raw.cost;
  if (!NUMBER_IS_SAFE_INTEGER(rawCost) || rawCost < 0) {
    tokenReadinessFailure(label + '.descriptor.descriptorMetadata.rawDescriptor.cost',
      'not_nonnegative_safe_integer');
  }
  // tokenCost is an optional adapter convenience projection. Some R244
  // evidence paths deliberately leave it null to preserve source typing.
  const actionSkillCost = skillValues.cost;
  if (!NUMBER_IS_SAFE_INTEGER(actionSkillCost) || actionSkillCost < 0 || actionSkillCost !== rawCost) {
    tokenReadinessFailure(label + '.descriptor.descriptorMetadata.rawDescriptor.cost',
      'canonical_skill_cost_mismatch');
  }
  const ledgerCost = preparedTransitionReadSet.values.cost;
  if (!NUMBER_IS_SAFE_INTEGER(ledgerCost) || ledgerCost < 0 || ledgerCost !== rawCost) {
    tokenReadinessFailure(label + '.descriptor.descriptorMetadata.rawDescriptor.cost',
      'source_cost_mismatch');
  }

  const metadataFields = ownStringArray(
    metadata, 'sourceFieldsPresent', label + '.descriptor.descriptorMetadata.sourceFieldsPresent',
    readSets
  );
  const evidenceFields = ownStringArray(
    evidenceDescriptor, 'sourceFieldsPresent',
    'legalityEvidence.currentViewerSkillDescriptor.sourceFieldsPresent', readSets
  );
  if (!sameStringArray(metadataFields, evidenceFields)
      || !stringArrayIncludes(metadataFields, 'cost')
      || !stringArrayIncludes(metadataFields, 'name')) {
    tokenReadinessFailure(label + '.descriptor.descriptorMetadata.sourceFieldsPresent',
      'source_field_presence_mismatch');
  }
  // The caller must use the validated detached values, not [[Get]] on the
  // caller-owned transition after its descriptors have been captured.
  return preparedTransitionReadSet;
}

/**
 * Bind Native and deterministic-policy token settlement to the exact
 * decision-time readiness receipt issued by the strict R244 current-viewer
 * provider. Historical/offline evidence remains a separate, weaker source and
 * is intentionally not upgraded into this live decision proof.
 */
function validateNativeTokenReadinessEvidence({
  action,
  transition,
  currentViewerSkillDescriptor: sidecarDescriptor
} = {}) {
  if (!action || typeof action !== 'object' || ARRAY_IS_ARRAY(action)) return false;

  const descriptorReadSets = [];

  // The Native catalog carries a full top-level descriptor snapshot as well
  // as the decision-bound summary inside legalityEvidence. Preserve that
  // independent current-viewer signal: stripping the entire nested evidence
  // record must not downgrade an R244 action into an unbound simulator action.
  const sidecarProvided = sidecarDescriptor !== undefined;
  let actionViewerDescriptorDescriptor = null;
  let actionViewerDescriptor = sidecarProvided ? sidecarDescriptor : null;
  let actionViewerIdentityDescriptor = null;
  if (sidecarProvided) {
    if (!actionViewerDescriptor || typeof actionViewerDescriptor !== 'object'
        || ARRAY_IS_ARRAY(actionViewerDescriptor)) {
      tokenReadinessFailure('currentViewerSkillDescriptor', 'missing_or_invalid');
    }
    try {
      actionViewerIdentityDescriptor = GET_OWN_PROPERTY_DESCRIPTOR(
        actionViewerDescriptor, 'identity');
    } catch (_reflectionError) {
      tokenReadinessFailure('currentViewerSkillDescriptor.identity', 'descriptor_reflection_failed');
    }
    if (!actionViewerIdentityDescriptor || actionViewerIdentityDescriptor.enumerable !== true
        || !hasOwn(actionViewerIdentityDescriptor, 'value')) {
      tokenReadinessFailure('currentViewerSkillDescriptor.identity', 'not_own_enumerable_data');
    }
    const sidecarReadSet = captureOwnDataReadSet(
      actionViewerDescriptor, ['schema', 'identity', 'source', 'descriptor'],
      'currentViewerSkillDescriptor'
    );
    appendOwnArrayValues(descriptorReadSets, sidecarReadSet);
    if (sidecarReadSet.values.identity !== actionViewerIdentityDescriptor.value) {
      tokenReadinessFailure('currentViewerSkillDescriptor.identity', 'source_changed_during_snapshot');
    }
  } else {
    try {
      actionViewerDescriptorDescriptor = GET_OWN_PROPERTY_DESCRIPTOR(
        action, 'currentViewerSkillDescriptor');
    } catch (_reflectionError) {
      tokenReadinessFailure('currentViewerSkillDescriptor', 'descriptor_reflection_failed');
    }
    if (actionViewerDescriptorDescriptor) {
      if (actionViewerDescriptorDescriptor.enumerable !== true
          || !hasOwn(actionViewerDescriptorDescriptor, 'value')) {
        tokenReadinessFailure('currentViewerSkillDescriptor', 'not_own_enumerable_data');
      }
      actionViewerDescriptor = actionViewerDescriptorDescriptor.value;
      if (actionViewerDescriptor != null) {
        if (typeof actionViewerDescriptor !== 'object' || ARRAY_IS_ARRAY(actionViewerDescriptor)) {
          tokenReadinessFailure('currentViewerSkillDescriptor', 'missing_or_invalid');
        }
        try {
          actionViewerIdentityDescriptor = GET_OWN_PROPERTY_DESCRIPTOR(
            actionViewerDescriptor, 'identity');
        } catch (_reflectionError) {
          tokenReadinessFailure('currentViewerSkillDescriptor.identity', 'descriptor_reflection_failed');
        }
        if (actionViewerIdentityDescriptor
            && (actionViewerIdentityDescriptor.enumerable !== true
              || !hasOwn(actionViewerIdentityDescriptor, 'value'))) {
          tokenReadinessFailure('currentViewerSkillDescriptor.identity', 'not_own_enumerable_data');
        }
      }
    }
  }
  const hasTopLevelCurrentViewerIdentity = actionViewerIdentityDescriptor != null;

  if (actionViewerDescriptorDescriptor || sidecarProvided) {
    // Bind the decision candidate's non-evidence identity and transaction
    // inputs first. Do not require legalityEvidence in this initial snapshot:
    // a missing evidence property must retain the explicit partial-binding
    // diagnostic below whenever a top-level/sidecar current-viewer identity
    // exists, rather than failing early as an ordinary missing own field.
    const actionFields = sidecarProvided
      ? ['actorId', 'skill', 'tokenTransition']
      : ['currentViewerSkillDescriptor', 'actorId', 'skill', 'tokenTransition'];
    const actionReadSet = captureOwnDataReadSet(action, actionFields, 'action');
    appendOwnArrayValues(descriptorReadSets, actionReadSet);
    if (!sidecarProvided
        && actionReadSet.values.currentViewerSkillDescriptor !== actionViewerDescriptor) {
      tokenReadinessFailure('currentViewerSkillDescriptor', 'source_changed_during_snapshot');
    }
  }

  let legalityEvidenceDescriptor;
  try {
    legalityEvidenceDescriptor = GET_OWN_PROPERTY_DESCRIPTOR(action, 'legalityEvidence');
  } catch (_reflectionError) {
    tokenReadinessFailure('legalityEvidence', 'descriptor_reflection_failed');
  }
  if (!legalityEvidenceDescriptor) {
    if (hasTopLevelCurrentViewerIdentity) {
      tokenReadinessFailure('decisionSourceBinding', 'partial_current_viewer_binding');
    }
    return false;
  }
  if (legalityEvidenceDescriptor.enumerable !== true || !hasOwn(legalityEvidenceDescriptor, 'value')) {
    tokenReadinessFailure('legalityEvidence', 'not_own_enumerable_data');
  }
  // The own-data property check above establishes presence before this read
  // set is captured. That preserves the partial-binding failure for absence,
  // while still binding the evidence reference against later Proxy callbacks.
  const legalityEvidencePropertyReadSet = captureOwnDataReadSet(
    action, ['legalityEvidence'], 'action'
  );
  appendOwnArrayValues(descriptorReadSets, legalityEvidencePropertyReadSet);
  if (legalityEvidencePropertyReadSet.values.legalityEvidence !== legalityEvidenceDescriptor.value) {
    tokenReadinessFailure('legalityEvidence', 'source_changed_during_snapshot');
  }
  const legalityEvidence = legalityEvidenceDescriptor.value;
  if (legalityEvidence == null || typeof legalityEvidence !== 'object'
      || ARRAY_IS_ARRAY(legalityEvidence)) {
    if (hasTopLevelCurrentViewerIdentity) {
      tokenReadinessFailure('decisionSourceBinding', 'partial_current_viewer_binding');
    }
    return false;
  }

  let decisionBindingDescriptor;
  let currentViewerDescriptorDescriptor;
  try {
    decisionBindingDescriptor = GET_OWN_PROPERTY_DESCRIPTOR(legalityEvidence, 'runtimeDecisionBinding');
    currentViewerDescriptorDescriptor = GET_OWN_PROPERTY_DESCRIPTOR(legalityEvidence, 'currentViewerSkillDescriptor');
  } catch (_reflectionError) {
    tokenReadinessFailure('decisionSourceBinding', 'descriptor_reflection_failed');
  }

  let decisionBinding = null;
  let providerId = null;
  if (decisionBindingDescriptor) {
    if (decisionBindingDescriptor.enumerable !== true || !hasOwn(decisionBindingDescriptor, 'value')) {
      tokenReadinessFailure('runtimeDecisionBinding', 'not_own_enumerable_data');
    }
    decisionBinding = decisionBindingDescriptor.value;
    if (!decisionBinding || typeof decisionBinding !== 'object' || ARRAY_IS_ARRAY(decisionBinding)) {
      tokenReadinessFailure('runtimeDecisionBinding', 'missing_or_invalid');
    }
    providerId = ownEnumerableDataValue(decisionBinding, 'providerId', 'runtimeDecisionBinding.providerId');
    if (!isNonEmptyString(providerId)) {
      tokenReadinessFailure('runtimeDecisionBinding.providerId', 'missing_or_invalid');
    }
    if (providerId === CURRENT_VIEWER_TOKEN_PROVIDER_ID) {
      const decisionKey = ownEnumerableDataValue(
        decisionBinding, 'decisionKey', 'runtimeDecisionBinding.decisionKey');
      if (!isNonEmptyString(decisionKey)) {
        tokenReadinessFailure('runtimeDecisionBinding.decisionKey', 'missing_or_invalid');
      }
      const decisionStateSha256 = ownEnumerableDataValue(
        decisionBinding, 'decisionStateSha256', 'runtimeDecisionBinding.decisionStateSha256');
      if (!isSha256Hex(decisionStateSha256)) {
        tokenReadinessFailure('runtimeDecisionBinding.decisionStateSha256', 'not_sha256_hex');
      }
      const invocation = ownEnumerableDataValue(
        decisionBinding, 'invocation', 'runtimeDecisionBinding.invocation');
      if (!NUMBER_IS_SAFE_INTEGER(invocation) || invocation < 1) {
        tokenReadinessFailure('runtimeDecisionBinding.invocation', 'not_positive_safe_integer');
      }
      const actionActorId = ownEnumerableDataValue(action, 'actorId', 'action.actorId');
      if (!isNonEmptyString(actionActorId)) {
        tokenReadinessFailure('action.actorId', 'missing_or_invalid');
      }
      const expectedDecisionKeySuffix = ':decision:' + invocation + ':' + actionActorId + ':'
        + REFLECT_APPLY(STRING_SLICE, decisionStateSha256, [0, 24]);
      if (!REFLECT_APPLY(STRING_ENDS_WITH, decisionKey, [expectedDecisionKeySuffix])) {
        tokenReadinessFailure('runtimeDecisionBinding.decisionKey', 'actor_identity_mismatch');
      }
      const providerConfigSha256 = ownEnumerableDataValue(
        decisionBinding, 'providerConfigSha256', 'runtimeDecisionBinding.providerConfigSha256');
      if (!isSha256Hex(providerConfigSha256)) {
        tokenReadinessFailure('runtimeDecisionBinding.providerConfigSha256', 'not_sha256_hex');
      }
      const decisionBindingReadSet = captureOwnDataReadSet(decisionBinding, [
        'providerId', 'decisionKey', 'decisionStateSha256', 'invocation', 'providerConfigSha256'
      ], 'runtimeDecisionBinding');
      appendOwnArrayValues(descriptorReadSets, decisionBindingReadSet);
      if (decisionBindingReadSet.values.providerId !== providerId
          || decisionBindingReadSet.values.decisionKey !== decisionKey
          || decisionBindingReadSet.values.decisionStateSha256 !== decisionStateSha256
          || decisionBindingReadSet.values.invocation !== invocation
          || decisionBindingReadSet.values.providerConfigSha256 !== providerConfigSha256) {
        tokenReadinessFailure('runtimeDecisionBinding', 'source_changed_during_snapshot');
      }
      const actorIdReadSet = captureOwnDataReadSet(action, ['actorId'], 'action');
      appendOwnArrayValues(descriptorReadSets, actorIdReadSet);
      if (actorIdReadSet.values.actorId !== actionActorId) {
        tokenReadinessFailure('action.actorId', 'source_changed_during_snapshot');
      }
    }
  }

  let currentViewerDescriptor = null;
  let currentViewerIdentityDescriptor = null;
  if (currentViewerDescriptorDescriptor) {
    if (currentViewerDescriptorDescriptor.enumerable !== true
        || !hasOwn(currentViewerDescriptorDescriptor, 'value')) {
      tokenReadinessFailure('currentViewerSkillDescriptor', 'not_own_enumerable_data');
    }
    currentViewerDescriptor = currentViewerDescriptorDescriptor.value;
    if (!currentViewerDescriptor || typeof currentViewerDescriptor !== 'object'
        || ARRAY_IS_ARRAY(currentViewerDescriptor)) {
      tokenReadinessFailure('currentViewerSkillDescriptor', 'missing_or_invalid');
    }
    try {
      currentViewerIdentityDescriptor = GET_OWN_PROPERTY_DESCRIPTOR(currentViewerDescriptor, 'identity');
    } catch (_reflectionError) {
      tokenReadinessFailure('currentViewerSkillDescriptor.identity', 'descriptor_reflection_failed');
    }
  }

  const hasCurrentViewerIdentity = currentViewerIdentityDescriptor != null;
  const isCurrentViewerDecision = providerId === CURRENT_VIEWER_TOKEN_PROVIDER_ID
    || hasCurrentViewerIdentity
    || hasTopLevelCurrentViewerIdentity;
  // A separate offline provider binding is not a current-viewer decision.
  // A current-viewer binding and its actor/match identity are inseparable.
  if (!isCurrentViewerDecision) return false;
  if (!decisionBindingDescriptor || !currentViewerDescriptorDescriptor || !hasCurrentViewerIdentity) {
    tokenReadinessFailure('decisionSourceBinding', 'partial_current_viewer_binding');
  }
  if (providerId !== CURRENT_VIEWER_TOKEN_PROVIDER_ID) {
    tokenReadinessFailure('runtimeDecisionBinding.providerId', 'current_viewer_provider_identity_mismatch');
  }
  if (!currentViewerIdentityDescriptor.enumerable || !hasOwn(currentViewerIdentityDescriptor, 'value')) {
    tokenReadinessFailure('currentViewerSkillDescriptor.identity', 'not_own_enumerable_data');
  }
  const descriptorSource = ownEnumerableDataValue(
    currentViewerDescriptor, 'source', 'currentViewerSkillDescriptor.source');
  const currentViewerIdentity = currentViewerIdentityDescriptor.value;
  if (typeof descriptorSource !== 'string' || !descriptorSource.trim()
      || !currentViewerIdentity || typeof currentViewerIdentity !== 'object'
      || ARRAY_IS_ARRAY(currentViewerIdentity)) {
    tokenReadinessFailure('currentViewerSkillDescriptor.identity', 'missing_or_invalid');
  }
  const matchId = ownEnumerableDataValue(currentViewerIdentity, 'matchId', 'currentViewerSkillDescriptor.identity.matchId');
  const lastLogId = ownEnumerableDataValue(currentViewerIdentity, 'lastLogId', 'currentViewerSkillDescriptor.identity.lastLogId');
  const turnNo = ownEnumerableDataValue(currentViewerIdentity, 'turnNo', 'currentViewerSkillDescriptor.identity.turnNo');
  const actorBattleKey = ownEnumerableDataValue(currentViewerIdentity, 'actorBattleKey', 'currentViewerSkillDescriptor.identity.actorBattleKey');
  const viewerSide = ownEnumerableDataValue(currentViewerIdentity, 'viewerSide', 'currentViewerSkillDescriptor.identity.viewerSide');
  const identityFields = ['matchId', 'lastLogId', 'turnNo', 'actorBattleKey', 'viewerSide'];
  const nestedIdentityReadSet = captureOwnDataReadSet(
    currentViewerIdentity, identityFields, 'currentViewerSkillDescriptor.identity'
  );
  appendOwnArrayValues(descriptorReadSets, nestedIdentityReadSet);
  if (nestedIdentityReadSet.values.matchId !== matchId
      || nestedIdentityReadSet.values.lastLogId !== lastLogId
      || nestedIdentityReadSet.values.turnNo !== turnNo
      || nestedIdentityReadSet.values.actorBattleKey !== actorBattleKey
      || nestedIdentityReadSet.values.viewerSide !== viewerSide) {
    tokenReadinessFailure('currentViewerSkillDescriptor.identity', 'source_changed_during_snapshot');
  }
  if (hasTopLevelCurrentViewerIdentity) {
    const topLevelIdentity = actionViewerIdentityDescriptor.value;
    if (!topLevelIdentity || typeof topLevelIdentity !== 'object' || ARRAY_IS_ARRAY(topLevelIdentity)) {
      tokenReadinessFailure('currentViewerSkillDescriptor.identity', 'missing_or_invalid');
    }
    const topLevelIdentityReadSet = captureOwnDataReadSet(
      topLevelIdentity, identityFields, 'action.currentViewerSkillDescriptor.identity'
    );
    appendOwnArrayValues(descriptorReadSets, topLevelIdentityReadSet);
    for (let identityIndex = 0; identityIndex < identityFields.length; identityIndex += 1) {
      const field = identityFields[identityIndex];
      if (topLevelIdentityReadSet.values[field] !== nestedIdentityReadSet.values[field]) {
        tokenReadinessFailure('decisionSourceBinding', 'current_viewer_identity_mismatch');
      }
    }
  }
  if (!((typeof matchId === 'string' && matchId.trim())
      || NUMBER_IS_SAFE_INTEGER(matchId))
      || !NUMBER_IS_SAFE_INTEGER(lastLogId) || lastLogId < 0
      || !NUMBER_IS_SAFE_INTEGER(turnNo) || turnNo < 0
      || typeof actorBattleKey !== 'string' || !actorBattleKey.trim()
      || (viewerSide !== 'ally' && viewerSide !== 'enemy')) {
    tokenReadinessFailure('currentViewerSkillDescriptor.identity', 'invalid_same_response_identity');
  }

  const legalityReadSet = captureOwnDataReadSet(
    legalityEvidence, ['runtimeDecisionBinding', 'currentViewerSkillDescriptor', 'tokenCost'],
    'legalityEvidence'
  );
  appendOwnArrayValues(descriptorReadSets, legalityReadSet);
  if (legalityReadSet.values.runtimeDecisionBinding !== decisionBinding
      || legalityReadSet.values.currentViewerSkillDescriptor !== currentViewerDescriptor) {
    tokenReadinessFailure('decisionSourceBinding', 'source_changed_during_snapshot');
  }
  const tokenCostEvidence = legalityReadSet.values.tokenCost;
  if (!tokenCostEvidence || typeof tokenCostEvidence !== 'object' || ARRAY_IS_ARRAY(tokenCostEvidence)) {
    tokenReadinessFailure('tokenCost', 'canonical_cost_source_invalid');
  }
  const tokenCostReadSet = captureOwnDataReadSet(
    tokenCostEvidence, ['source', 'authority', 'readiness'], 'tokenCost'
  );
  appendOwnArrayValues(descriptorReadSets, tokenCostReadSet);
  if (tokenCostReadSet.values.source !== 'data/skill_book.json'
      || tokenCostReadSet.values.authority !== 'canonical_fixed_game_rule') {
    tokenReadinessFailure('tokenCost', 'canonical_cost_source_invalid');
  }
  const readiness = tokenCostReadSet.values.readiness;
  if (!readiness || typeof readiness !== 'object' || ARRAY_IS_ARRAY(readiness)) {
    tokenReadinessFailure('readiness', 'missing_or_invalid');
  }
  const readinessReadSet = captureOwnDataReadSet(
    readiness, ['status', 'currentTokens', 'requiredTokens', 'remainingAfterCost', 'evidence'],
    'readiness'
  );
  appendOwnArrayValues(descriptorReadSets, readinessReadSet);
  if (readinessReadSet.values.status !== 'satisfied') {
    tokenReadinessFailure('readiness', 'not_satisfied');
  }
  if (!transition || typeof transition !== 'object' || ARRAY_IS_ARRAY(transition)) {
    tokenReadinessFailure('tokenTransition', 'missing_or_invalid');
  }
  const preparedTransitionReadSet = validateCurrentViewerSkillDescriptorCost({
    action,
    actionViewerDescriptor,
    evidenceDescriptor: currentViewerDescriptor,
    transition,
    readSets: descriptorReadSets
  });
  const preparedTransitionValues = preparedTransitionReadSet.values;
  const before = preparedTransitionValues.before;
  const cost = preparedTransitionValues.cost;
  const afterCost = preparedTransitionValues.afterCost;

  const currentTokens = readinessReadSet.values.currentTokens;
  const requiredTokens = readinessReadSet.values.requiredTokens;
  const remainingAfterCost = readinessReadSet.values.remainingAfterCost;
  if (!NUMBER_IS_SAFE_INTEGER(currentTokens) || currentTokens !== before) {
    tokenReadinessFailure('readiness.currentTokens', 'decision_balance_mismatch');
  }
  if (!NUMBER_IS_SAFE_INTEGER(requiredTokens) || requiredTokens !== cost) {
    tokenReadinessFailure('readiness.requiredTokens', 'decision_cost_mismatch');
  }
  if (!NUMBER_IS_SAFE_INTEGER(remainingAfterCost) || remainingAfterCost !== afterCost) {
    tokenReadinessFailure('readiness.remainingAfterCost', 'decision_post_cost_balance_mismatch');
  }
  const evidenceReadSet = captureOwnStringArrayReadSet(
    readinessReadSet.values.evidence, 'readiness.evidence'
  );
  appendOwnArrayValues(descriptorReadSets, evidenceReadSet);
  if (evidenceReadSet.values.length !== 2
      || evidenceReadSet.values[0] !== 'data/skill_book.json'
      || evidenceReadSet.values[1] !== 'data/skill_cost_reference_2026-11-06.json') {
    tokenReadinessFailure('readiness.evidence', 'canonical_cost_evidence_missing');
  }

  // R244's maintained current-viewer envelope has one evidenced settlement
  // subset today: debit before the action, zero token gain, and the fixed
  // after-action/alive-gate metadata emitted by the canonical provider. The
  // generic Native simulator contract intentionally supports other ledgers
  // for offline experiments; do not let a caller rewrite an R244-bound action
  // into one of those simulator-only transitions after candidate admission.
  // Consumers pass the exact normalized transition used for settlement.
  // Compare it with the candidate's own-data ledger before applying the
  // narrower current-viewer subset. This prevents a descriptor-backed source
  // from presenting one ledger during preparation and another at readiness.
  const sourceTokenTransition = ownEnumerableDataValue(
    action, 'tokenTransition', 'action.tokenTransition'
  );
  if (!sourceTokenTransition || typeof sourceTokenTransition !== 'object'
      || ARRAY_IS_ARRAY(sourceTokenTransition)) {
    tokenReadinessFailure('tokenTransition', 'missing_or_invalid');
  }
  const sourceReadSet = captureTokenTransitionReadSet(
    sourceTokenTransition, 'action.tokenTransition'
  );
  // Reuse the exact prepared transition snapshot already validated above.
  const preparedReadSet = preparedTransitionReadSet;
  const sourceValues = sourceReadSet.values;
  const preparedValues = preparedReadSet.values;

  for (let fieldIndex = 0; fieldIndex < FIELDS.length; fieldIndex += 1) {
    const field = FIELDS[fieldIndex];
    if (!OBJECT_IS(sourceValues[field], preparedValues[field])) {
      tokenReadinessFailure('tokenTransition.' + field, 'prepared_transition_mismatch');
    }
  }

  const sourceGain = sourceValues.gain;
  const sourceCostPhase = sourceValues.costPhase;
  const sourceGainPhase = sourceValues.gainPhase;
  const sourceAliveGate = sourceValues.gainOnlyIfActorAlive;

  if (sourceGain !== 0) {
    tokenReadinessFailure('tokenTransition.gain', 'unsupported_current_viewer_gain');
  }
  if (sourceCostPhase !== 'before_action') {
    tokenReadinessFailure('tokenTransition.costPhase', 'unsupported_current_viewer_cost_phase');
  }
  if (sourceGainPhase !== 'after_action') {
    tokenReadinessFailure('tokenTransition.gainPhase', 'unsupported_current_viewer_gain_phase');
  }
  if (sourceAliveGate !== true) {
    tokenReadinessFailure('tokenTransition.gainOnlyIfActorAlive', 'unsupported_current_viewer_alive_gate');
  }

  // Bind candidate, identity, descriptor, readiness and prepared-ledger values
  // across the entire Proxy-capable read window. No later source-field callback
  // may change a previously-checked identity or cost and still pass.
  appendOwnArrayValues(descriptorReadSets, sourceReadSet);
  confirmOwnDataReadSets(descriptorReadSets);
  return true;
}

module.exports = Object.freeze({
  SCHEMA,
  FIELDS,
  prepareNativeTokenTransition,
  calculateNativeTokenSettlement,
  validateNativeTokenReadinessEvidence
});
