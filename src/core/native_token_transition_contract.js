'use strict';

// Shared supported-subset token transition contract. Both the current-viewer
// envelope producer and NativeTransition consume this validator after their
// own-data boundaries have detached caller-controlled values. It defines the
// ledger shape and affordability arithmetic only; it does not assert that
// source-observed cost timing, gains, refunds or free-token procs are proven.
const SCHEMA = 'veyra.native_token_transition_contract.v1';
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
  tokenTransitionErrorLabel = null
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
      fail(TYPE_ERROR, null, 'tokenTransition.' + field + ' descriptor could not be inspected');
    }
    if (!descriptor) {
      missing[missing.length] = field;
      continue;
    }
    if (!descriptor.enumerable || !hasOwn(descriptor, 'value')) {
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

module.exports = Object.freeze({
  SCHEMA,
  FIELDS,
  prepareNativeTokenTransition
});
