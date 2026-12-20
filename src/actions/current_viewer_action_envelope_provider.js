'use strict';

/**
 * Canonical current-viewer action-envelope rules.
 *
 * Revive, Sanctified Breach, Heal and attack-family rules share one
 * decision-bound provider contract. Evidence identifiers remain versioned;
 * module and callable names describe the maintained responsibility.
 */
const { getSkill, classesForSkill, skillBook } = __require('src/core/skill_rules.js');
const NativeTokenTransitionContract = __require('src/core/native_token_transition_contract.js');

// Capture the operations used by source-field completeness checks before page
// code can poison same-realm built-ins between bootstrap and lazy provider use.
const ACTION_ENVELOPE_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const ACTION_ENVELOPE_DEFINE_PROPERTY = Object.defineProperty;
const ACTION_ENVELOPE_ARRAY_IS_ARRAY = Array.isArray;
const ACTION_ENVELOPE_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const ACTION_ENVELOPE_NUMBER_IS_FINITE = Number.isFinite;
const ACTION_ENVELOPE_STRING_CONSTRUCTOR = String;
const ACTION_ENVELOPE_STRING_TRIM = String.prototype.trim;
const ACTION_ENVELOPE_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const ACTION_ENVELOPE_REFLECT_APPLY = Reflect.apply;
const ACTION_ENVELOPE_SET_CONSTRUCTOR = Set;
const ACTION_ENVELOPE_SET_ADD = Set.prototype.add;
const ACTION_ENVELOPE_SET_HAS = Set.prototype.has;

function actionEnvelopeSetAdd(set, value) {
  ACTION_ENVELOPE_REFLECT_APPLY(ACTION_ENVELOPE_SET_ADD, set, [value]);
}

function actionEnvelopeSetHas(set, value) {
  return ACTION_ENVELOPE_REFLECT_APPLY(ACTION_ENVELOPE_SET_HAS, set, [value]);
}

function actionEnvelopeSetFromArray(values) {
  const result = new ACTION_ENVELOPE_SET_CONSTRUCTOR();
  for (let index = 0; index < values.length; index += 1) {
    actionEnvelopeSetAdd(result, values[index]);
  }
  return result;
}
const ACTION_ENVELOPE_TYPE_ERROR = TypeError;
const ACTION_ENVELOPE_STRUCTURED_CLONE = typeof globalThis.structuredClone === 'function'
  ? globalThis.structuredClone : null;

function cloneActionEnvelopeDecisionBinding(binding) {
  if (typeof ACTION_ENVELOPE_STRUCTURED_CLONE !== 'function') {
    const error = new ACTION_ENVELOPE_TYPE_ERROR(
      'current-viewer action envelopes require a captured native structuredClone implementation'
    );
    ACTION_ENVELOPE_DEFINE_PROPERTY(error, 'code', {
      value: 'ACTION_ENVELOPE_CLONE_UNAVAILABLE',
      enumerable: true,
      configurable: true,
      writable: true
    });
    throw error;
  }
  return ACTION_ENVELOPE_REFLECT_APPLY(
    ACTION_ENVELOPE_STRUCTURED_CLONE, globalThis, [binding]
  );
}
const Shared = (() => {
'use strict';

const CURRENT_VIEWER_SKILL_PROVIDER_ID = 'veyra-r244-current-viewer-me-skills-v1';

/** Shared, side-effect-free contracts for the current-viewer action adapters. */
function sortedUniqueUnresolvedInputs(inputs) {
  if (!ACTION_ENVELOPE_ARRAY_IS_ARRAY(inputs)) {
    throw new TypeError('unresolved action-envelope inputs must be an array');
  }
  const lengthDescriptor = ACTION_ENVELOPE_GET_OWN_PROPERTY_DESCRIPTOR(inputs, 'length');
  if (!lengthDescriptor
      || !ACTION_ENVELOPE_REFLECT_APPLY(ACTION_ENVELOPE_HAS_OWN_PROPERTY, lengthDescriptor, ['value'])
      || !ACTION_ENVELOPE_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
      || lengthDescriptor.value < 0 || lengthDescriptor.value > 128) {
    throw new TypeError('unresolved action-envelope inputs must have a bounded own-data length');
  }

  // Build a detached sorted string list without Set(iterable), spread, sort,
  // or Array iterators. This short path is reached specifically when a live
  // descriptor forces an unresolved result, including after page code has
  // poisoned same-realm Array intrinsics.
  const output = [];
  let outputLength = 0;
  for (let index = 0; index < lengthDescriptor.value; index += 1) {
    const valueDescriptor = ACTION_ENVELOPE_GET_OWN_PROPERTY_DESCRIPTOR(inputs, `${index}`);
    if (!valueDescriptor || valueDescriptor.enumerable !== true
        || !ACTION_ENVELOPE_REFLECT_APPLY(ACTION_ENVELOPE_HAS_OWN_PROPERTY, valueDescriptor, ['value'])
        || typeof valueDescriptor.value !== 'string' || !ACTION_ENVELOPE_REFLECT_APPLY(ACTION_ENVELOPE_STRING_TRIM, valueDescriptor.value, [])) {
      throw new TypeError('unresolved action-envelope inputs must be dense own nonempty strings');
    }
    const value = valueDescriptor.value;
    let duplicate = false;
    for (let existing = 0; existing < outputLength; existing += 1) {
      if (output[existing] === value) {
        duplicate = true;
        break;
      }
    }
    if (duplicate) continue;

    let insertionIndex = outputLength;
    while (insertionIndex > 0 && output[insertionIndex - 1] > value) {
      ACTION_ENVELOPE_DEFINE_PROPERTY(output, `${insertionIndex}`, {
        value: output[insertionIndex - 1],
        enumerable: true,
        configurable: true,
        writable: true
      });
      insertionIndex -= 1;
    }
    ACTION_ENVELOPE_DEFINE_PROPERTY(output, `${insertionIndex}`, {
      value,
      enumerable: true,
      configurable: true,
      writable: true
    });
    outputLength += 1;
  }
  return output;
}

function unresolved(binding, inputs, evidence) {
  return {
    decisionBinding: cloneActionEnvelopeDecisionBinding(binding),
    status: 'unresolved',
    reasonCode: 'action_envelope_input_unknown',
    unresolvedInputs: sortedUniqueUnresolvedInputs(inputs),
    evidence
  };
}

function actionEnvelopeHasOwn(value, key) {
  return value !== null && (typeof value === 'object' || typeof value === 'function')
    && ACTION_ENVELOPE_REFLECT_APPLY(ACTION_ENVELOPE_HAS_OWN_PROPERTY, value, [key]);
}

function hasOwnTokenLifecycleField(value, key) {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return false;
  let descriptor;
  try {
    descriptor = ACTION_ENVELOPE_GET_OWN_PROPERTY_DESCRIPTOR(value, key);
  } catch (_reflectionError) {
    // Unknown field presence is not evidence that the canonical zero-gain
    // default is safe; keep the action unresolved on reflection failure.
    return true;
  }
  if (descriptor === undefined) return false;
  return ACTION_ENVELOPE_REFLECT_APPLY(ACTION_ENVELOPE_HAS_OWN_PROPERTY, descriptor, ['value'])
    || ACTION_ENVELOPE_REFLECT_APPLY(ACTION_ENVELOPE_HAS_OWN_PROPERTY, descriptor, ['get'])
    || ACTION_ENVELOPE_REFLECT_APPLY(ACTION_ENVELOPE_HAS_OWN_PROPERTY, descriptor, ['set']);
}

const TOKEN_LIFECYCLE_DESCRIPTOR_FIELDS = Object.freeze([
  'tokenGain', 'token_gain', 'freeTokenProc', 'free_token_proc',
  'freeTokenChance', 'free_token_chance', 'freeTokenChanceMode', 'free_token_chance_mode',
  'tokenRefund', 'token_refund', 'tokenReward', 'token_reward'
]);
const TOKEN_FREE_PROC_DESCRIPTOR_FIELDS = Object.freeze([
  'freeTokenProc', 'free_token_proc', 'freeTokenChance', 'free_token_chance',
  'freeTokenChanceMode', 'free_token_chance_mode'
]);

function tokenLifecycleValueState(value) {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'boolean') return value ? 'boolean_true' : 'boolean_false';
  if (typeof value === 'number') {
    if (!ACTION_ENVELOPE_REFLECT_APPLY(ACTION_ENVELOPE_NUMBER_IS_FINITE, null, [value])) return 'number_nonfinite';
    return value === 0 ? 'number_zero' : value > 0 ? 'number_positive' : 'number_negative';
  }
  if (typeof value === 'string') return value.length === 0 ? 'string_empty' : 'string_nonempty';
  if (ACTION_ENVELOPE_ARRAY_IS_ARRAY(value)) return 'array';
  if (typeof value === 'object') return 'object';
  return 'other';
}

function readTokenLifecycleObservation(
  skillRow, riderRow, currentViewerSkillDescriptor = null, context = {}
) {
  if (context?.tokenLifecycleHypothesisMode !== true
      || context?.runtimeDecisionBinding?.providerId !== CURRENT_VIEWER_SKILL_PROVIDER_ID) return null;
  const descriptorEnvelope = currentViewerSkillDescriptor;
  const descriptorBody = descriptorEnvelope && typeof descriptorEnvelope === 'object'
    ? descriptorEnvelope.descriptor : null;
  const metadata = descriptorBody && typeof descriptorBody === 'object'
    ? descriptorBody.descriptorMetadata : null;
  const rawDescriptor = metadata && typeof metadata === 'object' ? metadata.rawDescriptor : null;
  const sourceFields = metadata && typeof metadata === 'object' ? metadata.sourceFieldsPresent : null;
  if (!rawDescriptor || typeof rawDescriptor !== 'object' || ACTION_ENVELOPE_ARRAY_IS_ARRAY(rawDescriptor)
      || !ACTION_ENVELOPE_ARRAY_IS_ARRAY(sourceFields)) return null;

  // A static rule declaration is not a same-response observation and must
  // remain quarantined even if the live descriptor also contains a proc field.
  for (let index = 0; index < TOKEN_LIFECYCLE_DESCRIPTOR_FIELDS.length; index += 1) {
    const key = TOKEN_LIFECYCLE_DESCRIPTOR_FIELDS[index];
    if (hasOwnTokenLifecycleField(skillRow, key) || hasOwnTokenLifecycleField(riderRow, key)) return null;
  }

  const sourceFieldNames = new ACTION_ENVELOPE_SET_CONSTRUCTOR();
  for (let index = 0; index < sourceFields.length; index += 1) {
    if (typeof sourceFields[index] !== 'string') return null;
    actionEnvelopeSetAdd(sourceFieldNames, sourceFields[index]);
  }
  const fields = [];
  for (let index = 0; index < TOKEN_LIFECYCLE_DESCRIPTOR_FIELDS.length; index += 1) {
    const key = TOKEN_LIFECYCLE_DESCRIPTOR_FIELDS[index];
    let descriptor;
    try {
      descriptor = ACTION_ENVELOPE_GET_OWN_PROPERTY_DESCRIPTOR(rawDescriptor, key);
    } catch (_reflectionError) {
      return null;
    }
    if (descriptor === undefined) continue;
    // Only a free-proc family declaration has a bounded no-debit world. Gain,
    // refund and reward declarations remain unresolved until their semantics
    // and source consumers are separately supported.
    let freeProcField = false;
    for (let allowedIndex = 0; allowedIndex < TOKEN_FREE_PROC_DESCRIPTOR_FIELDS.length; allowedIndex += 1) {
      if (TOKEN_FREE_PROC_DESCRIPTOR_FIELDS[allowedIndex] === key) {
        freeProcField = true;
        break;
      }
    }
    if (!freeProcField || !actionEnvelopeSetHas(sourceFieldNames, key)) return null;

    const hasValue = ACTION_ENVELOPE_REFLECT_APPLY(
      ACTION_ENVELOPE_HAS_OWN_PROPERTY, descriptor, ['value']
    );
    const enumerable = descriptor.enumerable === true;
    const valueState = !hasValue ? 'accessor'
      : !enumerable ? 'non_enumerable'
        : tokenLifecycleValueState(descriptor.value);
    ACTION_ENVELOPE_DEFINE_PROPERTY(fields, ACTION_ENVELOPE_STRING_CONSTRUCTOR(fields.length), {
      value: { name: key, valueState },
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  if (fields.length === 0) return null;
  return {
    schema: 'veyra.current_viewer_token_lifecycle_observation.v1',
    status: 'observed_unmodeled',
    source: 'same_response_me_skills',
    authority: 'field_presence_and_type_only_not_settlement_authority',
    probabilitiesAssigned: false,
    fields
  };
}

function hasTokenGainRule(
  skillRow, riderRow, currentViewerSkillDescriptor = null, context = {}, tokenLifecycleObservation = null
) {
  const keys = TOKEN_LIFECYCLE_DESCRIPTOR_FIELDS;
  // R420 binds the exact current-viewer row and preserves every source field in
  // descriptorMetadata.rawDescriptor. Until proc/refund semantics are modeled,
  // any such live field must quarantine the action instead of silently using
  // the canonical book's zero-gain default. A missing/malformed bound raw row
  // cannot prove that the lifecycle fields were absent.
  const rawDescriptor = currentViewerSkillDescriptor?.descriptor?.descriptorMetadata?.rawDescriptor;
  const liveDecisionBinding = context?.runtimeDecisionBinding;
  const requiresLiveDescriptor = liveDecisionBinding?.providerId === CURRENT_VIEWER_SKILL_PROVIDER_ID;
  const boundDescriptorUnknown = (requiresLiveDescriptor && currentViewerSkillDescriptor == null)
    || (currentViewerSkillDescriptor != null
      && (!rawDescriptor || typeof rawDescriptor !== 'object' || ACTION_ENVELOPE_ARRAY_IS_ARRAY(rawDescriptor)));
  if (boundDescriptorUnknown) return true;
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    if (hasOwnTokenLifecycleField(skillRow, key) || hasOwnTokenLifecycleField(riderRow, key)) return true;
    if (!hasOwnTokenLifecycleField(rawDescriptor, key)) continue;
    if (!tokenLifecycleObservation
        || tokenLifecycleObservation.schema !== 'veyra.current_viewer_token_lifecycle_observation.v1'
        || tokenLifecycleObservation.status !== 'observed_unmodeled'
        || tokenLifecycleObservation.source !== 'same_response_me_skills'
        || tokenLifecycleObservation.authority !== 'field_presence_and_type_only_not_settlement_authority'
        || tokenLifecycleObservation.probabilitiesAssigned !== false) return true;
    let observed = false;
    for (let fieldIndex = 0; fieldIndex < tokenLifecycleObservation.fields.length; fieldIndex += 1) {
      if (tokenLifecycleObservation.fields[fieldIndex]?.name === key) {
        observed = true;
        break;
      }
    }
    if (!observed) return true;
  }
  return false;
}

function exactNumericTokenLedgerSourceIssues(actor, context = {}) {
  if (!actor || typeof actor !== 'object' || ACTION_ENVELOPE_ARRAY_IS_ARRAY(actor)) return [];

  // Offline self-play owns its numeric token ledger inside the simulator; it
  // does not receive a parsed browser JSON row. Permit that distinct source
  // only when the Engine callback is bound to the exact R501 offline provider.
  // The current-viewer provider has a different provider identity and must
  // continue to prove same-response JSON-number provenance.
  const decisionBinding = context.runtimeDecisionBinding;
  const callbackBinding = context.runtimeProviderCallbackBinding;
  const boundOfflineSelfPlay = !!decisionBinding && !!callbackBinding
    && decisionBinding.providerId === 'veyra-r504-offline-selfplay-native-inventory-provider-v1'
    && callbackBinding.providerId === decisionBinding.providerId
    && callbackBinding.providerConfigSha256 === decisionBinding.providerConfigSha256
    && callbackBinding.decisionKey === decisionBinding.decisionKey
    && callbackBinding.decisionStateSha256 === decisionBinding.decisionStateSha256
    && callbackBinding.invocation === decisionBinding.invocation
    && callbackBinding.callbackKind === 'actionEnvelopeProvider'
    && ACTION_ENVELOPE_NUMBER_IS_SAFE_INTEGER(callbackBinding.callbackInvocation)
    && typeof callbackBinding.requestSha256 === 'string'
    && /^[a-f0-9]{64}$/i.test(callbackBinding.requestSha256);
  if (boundOfflineSelfPlay) return [];

  const sourceFieldStates = actionEnvelopeHasOwn(actor, 'sourceFieldStates')
    && actor.sourceFieldStates && typeof actor.sourceFieldStates === 'object'
    && !ACTION_ENVELOPE_ARRAY_IS_ARRAY(actor.sourceFieldStates)
    ? actor.sourceFieldStates : null;
  const tokensState = sourceFieldStates && actionEnvelopeHasOwn(sourceFieldStates, 'tokens')
    ? sourceFieldStates.tokens : null;
  const tokensMaxState = sourceFieldStates && actionEnvelopeHasOwn(sourceFieldStates, 'tokens_max')
    ? sourceFieldStates.tokens_max : null;
  const issues = [];
  if (!['number_zero', 'number_positive'].includes(tokensState)) {
    issues.push('actor.tokensSourceType');
  }
  if (tokensMaxState !== 'number_positive') {
    issues.push('actor.tokensMaxSourceType');
  }
  return issues;
}

function isExactFiveVFive(roster) {
  if (!Array.isArray(roster) || roster.length !== 10) return false;
  const ally = roster.filter(unit => String(unit.side) === 'ally');
  const enemy = roster.filter(unit => String(unit.side) === 'enemy');
  return ally.length === 5 && enemy.length === 5;
}

function isExactSolo(roster) {
  if (!Array.isArray(roster) || roster.length !== 2) return false;
  const ally = roster.filter(unit => String(unit.side) === 'ally');
  const enemy = roster.filter(unit => String(unit.side) === 'enemy');
  return ally.length === 1 && enemy.length === 1;
}

return Object.freeze({ unresolved, sortedUniqueUnresolvedInputs, hasTokenGainRule, readTokenLifecycleObservation, exactNumericTokenLedgerSourceIssues, isExactFiveVFive, isExactSolo });
})();
'use strict';

/**
 * R442 default action-envelope rules for the current-viewer native provider.
 *
 * This module derives only the fully specified Revive envelope from the
 * canonical skill book, captured effective token-cost reference, and native
 * support-transition invariants. It does not use spectator fields as rules.
 * Every other skill family remains explicitly unresolved until its fixed
 * transition and any genuinely state-dependent inputs are integrated.
 */
const REVIVE_SCHEMA = 'veyra.current_viewer_native_action_envelope_provider.r442.v1';
const REVIVE_EVIDENCE = Object.freeze({
  turnBonus: 'native support-action invariant: Revive executes with turnBonus=1',
  resourceTransition: 'R189 captured Heal/Revive contract: Revive has no advanced-resource transition',
  tokenTransition: 'canonical Revive cost reference is 10; no Revive token-gain rider is defined; token maximum is read from the current native actor state',
  expiryClock: 'captured Revive shield contract: one full turn, expiring on the recipient owner turn'
});

function createReviveOnlyActionEnvelopeProvider() {
  return function currentViewerReviveEnvelopeProvider({ actor, skill, currentViewerSkillDescriptor, context = {} } = {}) {
    const binding = context.runtimeProviderCallbackBinding;
    if (!binding || binding.callbackKind !== 'actionEnvelopeProvider') {
      throw Object.assign(new Error('R442 action-envelope provider requires the exact engine-created callback binding'), {
        code: 'R442_ACTION_ENVELOPE_CALLBACK_BINDING_MISSING'
      });
    }

    if (!skill || skill.name !== 'Revive') {
      return Shared.unresolved(binding, ['nativeActionEnvelopeRuleNotIntegratedForSkill'],
        `${REVIVE_SCHEMA}: fixed Revive rule only; other skill families remain on their explicit state/rider-specific integration path`);
    }

    if (!actor || typeof actor !== 'object' || Array.isArray(actor)) {
      return Shared.unresolved(binding, ['nativeActorState'], `${REVIVE_SCHEMA}: current native actor state is required`);
    }
    const canonical = getSkill('Revive');
    const canonicalCost = canonical.cost;
    const skillRow = skillBook().skills?.Revive || null;
    const riderRow = canonical.riders || {};
    const tokenLifecycleObservation = Shared.readTokenLifecycleObservation(skillRow, riderRow, currentViewerSkillDescriptor, context);
    if (Shared.hasTokenGainRule(skillRow, riderRow, currentViewerSkillDescriptor, context, tokenLifecycleObservation)) {
      return Shared.unresolved(binding, ['ReviveTokenGainRule'],
        `${REVIVE_SCHEMA}: same-response token gain/refund fields are present or the live descriptor is unavailable; token lifecycle settlement is not integrated`);
    }
    const inputs = [];
    if (skill.kind !== 'revive' || canonical.kind !== 'revive') inputs.push('canonicalReviveKind');
    if (!classesForSkill('Revive').includes(actor.class)) inputs.push('canonicalReviveClassMembership');
    if (canonicalCost !== 10 || skill.cost !== canonicalCost) {
      inputs.push('canonicalReviveTokenCostReference');
    }
    const tokenLedgerIssues = Shared.exactNumericTokenLedgerSourceIssues(actor, context);
    for (let index = 0; index < tokenLedgerIssues.length; index += 1) {
      inputs.push(tokenLedgerIssues[index]);
    }
    if (!ACTION_ENVELOPE_NUMBER_IS_SAFE_INTEGER(actor.tokens) || actor.tokens < 0) inputs.push('actor.tokens');
    if (!ACTION_ENVELOPE_NUMBER_IS_SAFE_INTEGER(actor.tokensMax) || actor.tokensMax <= 0
        || (ACTION_ENVELOPE_NUMBER_IS_SAFE_INTEGER(actor.tokens) && actor.tokens > actor.tokensMax)) {
      inputs.push('actor.tokensMax');
    }
    if (inputs.length) return Shared.unresolved(binding, inputs,
      `${REVIVE_SCHEMA}: Revive envelope is emitted only when the canonical kind, class membership, fixed cost evidence, no-token-gain rule and current token ledger validate`);

    return {
      decisionBinding: cloneActionEnvelopeDecisionBinding(binding),
      turnBonus: 1,
      resourceTransition: null,
      tokenTransition: tokenTransition(actor, skill.name, canonicalCost),
      ...(tokenLifecycleObservation ? { tokenLifecycleObservation } : {}),
      expiryClock: 'recipient_owner_turn',
      hpRate: 0.10,
      shieldRate: 0.10,
      durationFullTurns: 1,
      evidence: { ...REVIVE_EVIDENCE }
    };
  };
}

'use strict';

/**
 * R443 extends R442 with the captured Sanctified Breach support envelope.
 * The resource grant is deliberately bounded to R187's exact 5v5 Grace/Zeal,
 * 0/100 observation contract; it is not generalized to other modes/resources.
 */
const BREACH_SCHEMA = 'veyra.current_viewer_native_action_envelope_provider.r443.v1';
const BREACH_RESOURCE_NAMES = Object.freeze(['Grace', 'Zeal']);
const BREACH_EVIDENCE = Object.freeze({
  turnBonus: 'native support-action cadence contract: Sanctified Breach executes with turnBonus=1',
  resourceTransition: 'R187: Sanctified Breach support action is followed by +25 advanced resource, before=0, after=25, max=100, only captured for exact 5v5 Grace/Zeal pairs',
  tokenTransition: 'canonical skill cost reference: Sanctified Breach costs 3 tokens; no token-gain rider is defined',
  partyBuff: 'native Sanctified Breach resolver: 10% party armor penetration for one full turn',
  expiryClock: 'native Sanctified Breach resolver and capture contract: recipient_owner_turn'
});


// Sanctified Breach is unsafe to refresh or stack while any living party
// member has an active or unknown prior grant. Require the complete typed
// empty ledger on every recipient; do not let Number(undefined), truthiness,
// inherited values or getters turn an unobserved state into an empty one.
function hasOwnTypedDataValue(unit, field, expectedType, expectedValue) {
  if (!unit || typeof unit !== 'object' || Array.isArray(unit)) return false;
  const descriptor = Object.getOwnPropertyDescriptor(unit, field);
  return !!descriptor
    && Object.prototype.hasOwnProperty.call(descriptor, 'value')
    && typeof descriptor.value === expectedType
    && Object.is(descriptor.value, expectedValue);
}

function hasCompleteEmptyPartyArmorPenSourceState(unit) {
  // Simulator-owned combatants have no sourceFieldStates ledger; their
  // initialized neutral Party AP fields are valid model state. R244 current-
  // viewer combatants always carry a source ledger. In that case, constructor
  // defaults must not masquerade as observations: every component of the
  // Party AP tuple must have an explicit same-response empty-state marker.
  let sourceDescriptor;
  try {
    sourceDescriptor = Object.getOwnPropertyDescriptor(unit, 'sourceFieldStates');
  } catch (_reflectionError) {
    return false;
  }
  if (!sourceDescriptor) return true;
  if (!Object.prototype.hasOwnProperty.call(sourceDescriptor, 'value')
      || sourceDescriptor.enumerable !== true
      || !sourceDescriptor.value || typeof sourceDescriptor.value !== 'object'
      || Array.isArray(sourceDescriptor.value)) return false;

  const sourceStates = sourceDescriptor.value;
  const expectedStates = {
    partyArmorPenTurns: 'number_zero',
    partyArmorPenBuff: 'number_zero',
    partyArmorPenApplierId: 'null',
    partyArmorPenSkipNextOwnerEnd: 'boolean_false'
  };
  return Object.entries(expectedStates).every(([field, expected]) => {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(sourceStates, field);
    } catch (_reflectionError) {
      return false;
    }
    return !!descriptor
      && Object.prototype.hasOwnProperty.call(descriptor, 'value')
      && descriptor.enumerable === true
      && descriptor.value === expected;
  });
}

function hasExplicitEmptyPartyArmorPenState(unit) {
  return hasCompleteEmptyPartyArmorPenSourceState(unit)
    && hasOwnTypedDataValue(unit, 'partyArmorPenTurns', 'number', 0)
    && hasOwnTypedDataValue(unit, 'partyArmorPenBuff', 'number', 0)
    && hasOwnTypedDataValue(unit, 'partyArmorPenApplierId', 'object', null)
    && hasOwnTypedDataValue(unit, 'partyArmorPenSkipNextOwnerEnd', 'boolean', false);
}

function createSupportActionEnvelopeProvider() {
  const prior = createReviveOnlyActionEnvelopeProvider();
  return function currentViewerSupportEnvelopeProvider(args = {}) {
    const { roster, actor, skill, targetSpec, currentViewerSkillDescriptor, context = {} } = args;
    const binding = context.runtimeProviderCallbackBinding;
    if (!binding || binding.callbackKind !== 'actionEnvelopeProvider') {
      throw Object.assign(new Error('R443 action-envelope provider requires the exact engine-created callback binding'), {
        code: 'R443_ACTION_ENVELOPE_CALLBACK_BINDING_MISSING'
      });
    }
    if (!skill || skill.name !== 'Sanctified Breach') return prior(args);

    const canonical = getSkill('Sanctified Breach');
    const canonicalCost = canonical.cost;
    const skillRow = skillBook().skills?.['Sanctified Breach'] || null;
    const riderRow = canonical.riders || {};
    const tokenLifecycleObservation = Shared.readTokenLifecycleObservation(
      skillRow, riderRow, currentViewerSkillDescriptor, context
    );
    if (Shared.hasTokenGainRule(skillRow, riderRow, currentViewerSkillDescriptor, context, tokenLifecycleObservation)) {
      return Shared.unresolved(binding, ['SanctifiedBreachTokenGainRule'],
        `${BREACH_SCHEMA}: same-response token gain/refund fields are present or the live descriptor is unavailable; token lifecycle settlement is not integrated`);
    }
    const inputs = [];
    if (skill.kind !== 'support' || canonical.kind !== 'support') inputs.push('canonicalSanctifiedBreachKind');
    if (!actor || typeof actor !== 'object' || Array.isArray(actor)) inputs.push('nativeActorState');
    if (actor && !classesForSkill('Sanctified Breach').includes(actor.class)) inputs.push('canonicalSanctifiedBreachClassMembership');
    if (canonicalCost !== 3 || skill.cost !== canonicalCost) {
      inputs.push('canonicalSanctifiedBreachTokenCostReference');
    }
    const tokenLedgerIssues = Shared.exactNumericTokenLedgerSourceIssues(actor, context);
    for (let index = 0; index < tokenLedgerIssues.length; index += 1) {
      inputs.push(tokenLedgerIssues[index]);
    }
    if (!actor || !ACTION_ENVELOPE_NUMBER_IS_SAFE_INTEGER(actor.tokens) || actor.tokens < 0) inputs.push('actor.tokens');
    if (!actor || !ACTION_ENVELOPE_NUMBER_IS_SAFE_INTEGER(actor.tokensMax) || actor.tokensMax <= 0
        || (actor && ACTION_ENVELOPE_NUMBER_IS_SAFE_INTEGER(actor.tokens) && actor.tokens > actor.tokensMax)) inputs.push('actor.tokensMax');

    // The R187 post-action resource grant is not generalized beyond its
    // directly observed 5v5 / Grace-or-Zeal / 0-of-100 scope.
    if (context.mode !== 'team' || !Shared.isExactFiveVFive(roster)) inputs.push('R187ExactFiveVFiveScope');
    const resourceSnapshot = currentViewerAdvancedResourceState(actor);
    if (!resourceSnapshot || !BREACH_RESOURCE_NAMES.includes(resourceSnapshot.name)) {
      inputs.push('R187AdvancedResourceName');
    }
    if (!resourceSnapshot || resourceSnapshot.value !== 0 || resourceSnapshot.max !== 100) {
      inputs.push('R187ZeroOfOneHundredResourceState');
    }

    const recipients = Array.isArray(roster) && actor
      ? roster.filter(unit => String(unit.side) === String(actor.side) && unit.alive === true && Number(unit.hp) > 0)
      : [];
    if (!recipients.length || recipients.length !== 5) inputs.push('completeLivingPartyRecipientSet');
    if (!recipients.some(unit => String(unit.id) === String(actor?.id))) inputs.push('livingPartyCasterMembership');
    if (!targetSpec || targetSpec.targetId != null || !Array.isArray(targetSpec.targetIds)
        || targetSpec.targetIds.length !== 0 || targetSpec.targetCount !== recipients.length) {
      inputs.push('partyRecipientTargetBinding');
    }
    if (recipients.some(unit => !hasExplicitEmptyPartyArmorPenState(unit))) {
      inputs.push('partyArmorPenRefreshOrStackingState');
    }

    if (inputs.length) return Shared.unresolved(binding, inputs,
      `${BREACH_SCHEMA}: emits only the exact canonical support envelope plus the R187 five-recipient, 5v5 Grace/Zeal 0/100 resource grant`);

    return {
      decisionBinding: cloneActionEnvelopeDecisionBinding(binding),
      turnBonus: 1,
      resourceTransition: {
        gain: 25, max: 100, consumeAtMax: false, gainOnlyIfAlive: true
      },
      tokenTransition: tokenTransition(actor, skill.name, canonicalCost),
      ...(tokenLifecycleObservation ? { tokenLifecycleObservation } : {}),
      buffRate: 0.10,
      durationFullTurns: 1,
      expiryClock: 'recipient_owner_turn',
      evidence: { ...BREACH_EVIDENCE }
    };
  };
}

'use strict';

/**
 * R445 expands the default action-envelope provider from two native support
 * actions to the deterministic canonical attack families and a bounded Heal
 * input contract. Captures do not define costs or combat mechanics here: the
 * skill book and explicit game-rule readiness tables do. Runtime state supplies
 * the actor's actual resource identity/balance and any complete Heal modifier.
 */
const R182 = __require('data/nonultimate_advanced_resource_readiness_rules_research182.json');
const R188 = __require('data/nonultimate_advanced_resource_readiness_rules_research188.json');
const R190 = __require('data/nonultimate_advanced_resource_readiness_rules_research190.json');
const { readAdvancedResourceNameAndState } = __require('src/core/advanced_resource.js');

function currentViewerAdvancedResourceState(actor) {
  try {
    const snapshot = readAdvancedResourceNameAndState(actor);
    if (!ACTION_ENVELOPE_NUMBER_IS_SAFE_INTEGER(snapshot.value)
        || snapshot.value < 0 || snapshot.value > 100
        || !ACTION_ENVELOPE_NUMBER_IS_SAFE_INTEGER(snapshot.max)
        || snapshot.max !== 100) return null;
    return snapshot;
  } catch (_unknownOrConflictingResourceState) {
    return null;
  }
}

const SCHEMA = 'veyra.current_viewer_native_action_envelope_provider.r447.v1';
const FULL_METER_ULTIMATES = actionEnvelopeSetFromArray([
  'Astral Cataclysm', 'Eclipse Sever', 'Final Sentence', 'Final Wish',
  'Piercing Starshot', 'Ragnarok Cleave', 'Sanctified Verdict', 'Heaven Mercy'
]);
// All remaining conditional class-kit riders use explicit per-skill schemas
// below; this map is reserved for future genuinely unsupported outcomes.
const UNKNOWN_ATTACK_OUTCOMES = Object.freeze({});

const CONDITIONAL_ATTACK_OUTCOME_HYPOTHESES = Object.freeze({
  'Spellbreaker Cut': Object.freeze({
    schema: 'veyra.r445.conditional_attack_outcome_hypotheses.v1',
    hypothesisId: 'spellbreaker_cut_buff_removal',
    status: 'bounded_symbolic_not_scored',
    probabilitiesAssigned: false,
    options: Object.freeze([
      Object.freeze({ id: 'bonus_not_applied', bonusApplied: false, evidenceClass: 'simulator_assumption' }),
      Object.freeze({ id: 'bonus_applied', bonusApplied: true, bonusWhenBuffRemoved: 0.5,
        evidenceClass: 'simulator_assumption' })
    ]),
    unresolvedInputs: Object.freeze(['eventTimeSpellbreakerCutBonusAppliedOutcome'])
  }),
  'Blessed Recovery': Object.freeze({
    schema: 'veyra.r445.conditional_attack_outcome_hypotheses.v1',
    hypothesisId: 'blessed_recovery_cleanse_and_heal',
    status: 'symbolic_numeric_outcome_unbounded',
    probabilitiesAssigned: false,
    options: Object.freeze([
      Object.freeze({ id: 'no_cleanse', cleanse: null, recipientHealAmounts: 'unresolved' }),
      Object.freeze({ id: 'one_supported_cleanse', cleanseEffect: 'one_of_Poison_Frostfire_Elemental_Dominion_Death_Mark',
        cleanseRecipient: 'unresolved', recipientHealAmounts: 'unresolved' })
    ]),
    unresolvedInputs: Object.freeze(['eventTimeBlessedRecoveryCleanseAndAppliedHealOutcome'])
  }),
  'Heaven Mercy': Object.freeze({
    schema: 'veyra.r445.conditional_attack_outcome_hypotheses.v1',
    hypothesisId: 'heaven_mercy_caster_and_recipient_heals',
    status: 'numeric_outcome_unbounded',
    probabilitiesAssigned: false,
    options: Object.freeze([
      Object.freeze({ id: 'no_heal_application', casterHealApplied: 0, recipientHeals: [] }),
      Object.freeze({ id: 'heal_application_unbounded', casterHealApplied: 'unknown_positive_amount',
        recipientHealAmounts: 'unknown_zero_to_five_positive_amounts' })
    ]),
    unresolvedInputs: Object.freeze(['completeRecipientHealAmounts', 'healMultiplierAndApplicationTiming'])
  })
});
const COMMON_TRANSITION = Object.freeze({ gain: 25, max: 100, consumeAtMax: false, gainOnlyIfAlive: true });
const FULL_METER_TRANSITION = Object.freeze({ gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true });

function exactActorLedger(actor, context = {}) {
  const inputs = [];
  if (!actor || typeof actor !== 'object' || Array.isArray(actor)) return ['nativeActorState'];
  if (!ACTION_ENVELOPE_NUMBER_IS_SAFE_INTEGER(actor.tokens) || actor.tokens < 0) inputs.push('actor.tokens');
  if (!ACTION_ENVELOPE_NUMBER_IS_SAFE_INTEGER(actor.tokensMax) || actor.tokensMax <= 0
      || (ACTION_ENVELOPE_NUMBER_IS_SAFE_INTEGER(actor.tokens) && actor.tokens > actor.tokensMax)) inputs.push('actor.tokensMax');
  const tokenLedgerIssues = Shared.exactNumericTokenLedgerSourceIssues(actor, context);
  for (let index = 0; index < tokenLedgerIssues.length; index += 1) {
    inputs.push(tokenLedgerIssues[index]);
  }
  return inputs;
}

function tokenTransition(actor, skillName, cost) {
  const prepared = NativeTokenTransitionContract.prepareNativeTokenTransition({
    transition: {
      cost,
      gain: 0,
      max: actor.tokensMax,
      costPhase: 'before_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    },
    skillName,
    canonicalCost: cost,
    suppliedSkillCost: cost,
    suppliedSkillCostDeclared: true,
    actorId: actor.id,
    actorTokens: actor.tokens,
    actorTokensMaxPresent: true,
    actorTokensMaxValue: actor.tokensMax,
    tokenLedgerStateErrorCode: 'STRATEGY_TOKEN_STATE_INVALID'
  });
  return prepared.tokenTransition;
}

function skillCostIsCanonical(skill, canonical) {
  return ACTION_ENVELOPE_NUMBER_IS_SAFE_INTEGER(canonical.cost) && canonical.cost >= 0
    && skill.cost === canonical.cost;
}

function judgmentBashScope(args) {
  const { roster, context, resourceSnapshot } = args;
  if (!resourceSnapshot || resourceSnapshot.name !== 'Oath') return false;
  if (context.mode === 'solo' && Shared.isExactSolo(roster)) {
    return resourceSnapshot.value === 0
      && R188.skills?.['Judgment Bash']?.resourceNames?.includes('Oath') === true;
  }
  if (context.mode === 'team' && Shared.isExactFiveVFive(roster)) {
    const values = R190.scope?.fiveV5PreActionResourceValues || [];
    return values.includes(resourceSnapshot.value)
      && R190.skills?.['Judgment Bash']?.resourceNames?.includes('Oath') === true;
  }
  return false;
}

function resolveAttackResourceTransition(args, canonical) {
  const { actor, skill, roster, context = {} } = args;
  const resourceSnapshot = currentViewerAdvancedResourceState(actor);
  if (!resourceSnapshot) return { unresolved: ['actor.advancedResourceName', 'actor.resource', 'actor.resourceMax'] };
  const advancedResourceName = resourceSnapshot.name;
  const currentResource = resourceSnapshot.value;
  if (actionEnvelopeSetHas(FULL_METER_ULTIMATES, skill.name)) {
    if (canonical.ultimate !== true || currentResource !== 100) {
      return { unresolved: ['fullMeterUltimateReadiness'] };
    }
    return { transition: { ...FULL_METER_TRANSITION }, evidence:
      'canonical full-meter ultimate rule: consume 100/100 before the action gain of 25; resulting meter 25' };
  }
  if (skill.name === 'Rampage Howl') {
    if (advancedResourceName !== 'Rage') return { unresolved: ['RampageHowlRageResourceIdentity'] };
    return { transition: { ...FULL_METER_TRANSITION }, evidence:
      'R421 deterministic Rampage Howl rule: Rage is consumed before +25; only captured 0.80/1-action and 0.60/2-action variants are accepted' };
  }
  if (skill.name === 'Judgment Bash') {
    if (!judgmentBashScope({ ...args, resourceSnapshot })) return { unresolved: ['R188R190ExactJudgmentBashModeResourceScope'] };
    return { transition: null, evidence:
      'R188/R190 exact Judgment Bash/Oath readiness scope; no post-action resource transition is inferred' };
  }
  const row = R182.skills?.[skill.name];
  if (!row || !Array.isArray(row.resourceNames) || !row.resourceNames.includes(advancedResourceName)) {
    return { unresolved: ['exactSkillAdvancedResourcePair'] };
  }
  // R182 rows are normalized from selected 5v5 captures. Keep the resource
  // transition in the same explicit mode/roster scope as R507's readiness
  // waiver; a matching skill/resource name alone cannot carry the +25 ledger
  // into solo 1v1 or a malformed/non-5v5 roster.
  if (!['team', '5v5'].includes(context.mode) || !Shared.isExactFiveVFive(roster)) {
    return { unresolved: ['R182ExactFiveVFiveResourceScope'] };
  }
  return { transition: { ...COMMON_TRANSITION }, evidence:
    `R182 exact 5v5 non-ultimate action/resource pair: ${skill.name}/${advancedResourceName}; +25 meter transition with no full-meter consumption` };
}

function ownHealInput(source, field) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return { present: false, value: undefined };
  }
  const descriptor = Object.getOwnPropertyDescriptor(source, field);
  if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    // Inherited and accessor-backed values are not source observations. Do not
    // invoke a getter while deciding whether a live Heal candidate is complete.
    return { present: false, value: undefined };
  }
  return { present: true, value: descriptor.value };
}

function buildHealEnvelope(args, binding, canonical) {
  const { actor, skill, currentViewerSkillDescriptor, context = {} } = args;
  const tokenLifecycleObservation = Shared.readTokenLifecycleObservation(
    skillBook().skills?.Heal || null, canonical.riders || {}, currentViewerSkillDescriptor, context);
  if (Shared.hasTokenGainRule(skillBook().skills?.Heal || null, canonical.riders || {},
    currentViewerSkillDescriptor, context, tokenLifecycleObservation)) {
    return Shared.unresolved(binding, ['unintegratedSkillTokenGainRule'],
      `${SCHEMA}: same-response token gain/refund fields are present or the live descriptor is unavailable; token lifecycle settlement is not integrated`);
  }
  const legalityInputs = exactActorLedger(actor, context);
  if (skill.kind !== 'heal' || canonical.kind !== 'heal') legalityInputs.push('canonicalHealKind');
  if (!actor || !classesForSkill('Heal').includes(actor.class)) legalityInputs.push('canonicalHealClassMembership');
  if (!skillCostIsCanonical(skill, canonical) || canonical.cost !== 5) legalityInputs.push('canonicalHealTokenCost');
  // Heal target legality, canonical token cost, and action cadence do not
  // depend on the amount healed. Keep those independently validated inputs
  // separate from the event-time multiplier used only by the outcome model.
  // The multiplier remains source-bound: this provider never invents 1.0 or
  // substitutes post-Poison observations for the required pre-Poison value.
  const multiplierField = ownHealInput(actor, 'healMultiplier');
  const completeField = ownHealInput(actor, 'healMultiplierComplete');
  const stageField = ownHealInput(actor, 'healMultiplierStage');
  const evidenceField = ownHealInput(actor, 'healMultiplierEvidence');
  const healMultiplier = multiplierField.value;
  const healMultiplierComplete = completeField.value;
  const healMultiplierStage = stageField.value;
  const healMultiplierEvidence = evidenceField.value;

  const outcomeInputs = [];
  if (!multiplierField.present || typeof healMultiplier !== 'number'
      || !Number.isFinite(healMultiplier) || healMultiplier <= 0) {
    outcomeInputs.push('eventTimeHealMultiplier');
  }
  if (!completeField.present || healMultiplierComplete !== true) {
    outcomeInputs.push('healMultiplierCompleteness');
  }
  if (!stageField.present || healMultiplierStage !== 'pre_poison') {
    outcomeInputs.push('healMultiplierStagePrePoison');
  }
  if (!evidenceField.present || typeof healMultiplierEvidence !== 'string'
      || !healMultiplierEvidence.trim()) {
    outcomeInputs.push('healMultiplierSourceEvidence');
  }

  if (legalityInputs.length) return Shared.unresolved(binding, legalityInputs,
    `${SCHEMA}: Heal candidate legality requires the exact actor ledger, canonical skill/class and token cost; no eligibility defaults are used`);

  const baseEnvelope = {
    decisionBinding: cloneActionEnvelopeDecisionBinding(binding),
    turnBonus: 1,
    resourceTransition: null,
    tokenTransition: tokenTransition(actor, skill.name, canonical.cost),
    ...(tokenLifecycleObservation ? { tokenLifecycleObservation } : {}),
    evidence: {
      turnBonus: 'native Heal support-action cadence rule: turnBonus=1',
      resourceTransition: 'R189 Heal rule: no advanced-resource transition',
      tokenTransition: 'canonical skill_book.json: Heal costs 5 tokens; capture cost rows are diagnostics only'
    }
  };
  if (outcomeInputs.length) {
    return {
      ...baseEnvelope,
      outcomeStatus: 'unresolved',
      outcomeReasonCode: 'heal_multiplier_incomplete',
      outcomeUnresolvedInputs: Shared.sortedUniqueUnresolvedInputs(outcomeInputs),
      outcomeEvidence: 'Heal target, availability and cost are independently validated; the event-time state-derived pre_poison multiplier required to simulate the HP outcome is unavailable. No multiplier is inferred or substituted.'
    };
  }
  return {
    ...baseEnvelope,
    healMultiplier,
    healMultiplierComplete: true,
    healMultiplierStage: 'pre_poison',
    evidence: {
      ...baseEnvelope.evidence,
      healMultiplier: healMultiplierEvidence.trim()
    }
  };
}

function conditionalOutcomeRosterScope(roster, actor) {
  if (!Array.isArray(roster) || !actor || typeof actor !== 'object') return null;
  const ids = [];
  const sideCounts = new Map();
  let actorRows = 0;
  if (typeof actor.id !== 'string' || !actor.id.trim()
      || typeof actor.side !== 'string' || !actor.side.trim()) return null;
  for (const unit of roster) {
    if (!unit || typeof unit !== 'object' || Array.isArray(unit)
        || typeof unit.id !== 'string' || !unit.id.trim()
        || typeof unit.side !== 'string' || !unit.side.trim()) return null;
    ids.push(unit.id);
    sideCounts.set(unit.side, (sideCounts.get(unit.side) || 0) + 1);
    if (unit.id === actor.id && unit.side === actor.side) actorRows += 1;
  }
  if (actionEnvelopeSetFromArray(ids).size !== ids.length || actorRows !== 1
      || !ids.includes(String(actor.id)) || !sideCounts.has(String(actor.side))) return null;
  if (roster.length === 2 && sideCounts.size === 2
      && [...sideCounts.values()].every(count => count === 1)) {
    return { mode: 'solo' };
  }
  if (roster.length === 10 && sideCounts.size === 2
      && sideCounts.get('ally') === 5 && sideCounts.get('enemy') === 5
      && ['ally', 'enemy'].includes(String(actor.side))) {
    return { mode: 'team' };
  }
  return null;
}

function isLivingSameSideOutcomeRecipient(roster, actor, recipientId) {
  if (typeof recipientId !== 'string' || !recipientId.trim()) return false;
  const matches = roster.filter(unit => String(unit.id) === recipientId);
  if (matches.length !== 1) return false;
  const recipient = matches[0];
  return String(recipient.side) === String(actor.side)
    && recipient.alive === true
    && typeof recipient.hp === 'number' && Number.isFinite(recipient.hp) && recipient.hp > 0
    && recipient.slotVacant !== true;
}

function validAppliedHealRows(roster, actor, rows, scope) {
  if (!Array.isArray(rows) || rows.length > 5) return false;
  const ids = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row)
        || Object.keys(row).sort().join('|') !== 'appliedAmount|recipientId'
        || typeof row.recipientId !== 'string' || !row.recipientId.trim()
        || typeof row.appliedAmount !== 'number' || !Number.isFinite(row.appliedAmount)
        || row.appliedAmount <= 0
        || !isLivingSameSideOutcomeRecipient(roster, actor, row.recipientId)) return false;
    ids.push(row.recipientId);
  }
  if (actionEnvelopeSetFromArray(ids).size !== ids.length) return false;
  return scope.mode !== 'solo'
    || (rows.length <= 1 && (rows.length === 0 || ids[0] === String(actor.id)));
}

function validBlessedRecoveryOutcome(roster, actor, outcome) {
  const scope = conditionalOutcomeRosterScope(roster, actor);
  if (!scope || !outcome || typeof outcome !== 'object' || Array.isArray(outcome)
      || Object.keys(outcome).sort().join('|') !== 'cleanse|evidence|recipientHeals'
      || typeof outcome.evidence !== 'string' || !outcome.evidence.trim()
      || !validAppliedHealRows(roster, actor, outcome.recipientHeals, scope)) return false;
  const cleanse = outcome.cleanse;
  if (cleanse === null) return true;
  if (scope.mode !== 'team' || !cleanse || typeof cleanse !== 'object' || Array.isArray(cleanse)
      || Object.keys(cleanse).sort().join('|') !== 'effectName|recipientId'
      || typeof cleanse.recipientId !== 'string' || !cleanse.recipientId.trim()
      || !['Poison', 'Frostfire', 'Elemental Dominion', 'Death Mark'].includes(cleanse.effectName)
      || cleanse.recipientId === String(actor.id)
      || !isLivingSameSideOutcomeRecipient(roster, actor, cleanse.recipientId)) return false;
  return true;
}

function validHeavenMercyOutcome(roster, actor, outcome) {
  const scope = conditionalOutcomeRosterScope(roster, actor);
  return !!scope && !!outcome && typeof outcome === 'object' && !Array.isArray(outcome)
    && Object.keys(outcome).sort().join('|') === 'casterHealApplied|recipientHeals'
    && typeof outcome.casterHealApplied === 'number' && Number.isFinite(outcome.casterHealApplied)
    && outcome.casterHealApplied > 0
    && validAppliedHealRows(roster, actor, outcome.recipientHeals, scope)
    && (scope.mode !== 'solo'
      || (outcome.recipientHeals.length === 1
        && outcome.recipientHeals[0].recipientId === String(actor.id)));
}

function buildAttackEnvelope(args, binding, canonical) {
  const { actor, skill, roster, targetSpec, currentViewerSkillDescriptor, context = {} } = args;
  const riderRow = canonical.riders || {};
  const skillRow = skillBook().skills?.[skill.name] || null;
  const tokenLifecycleObservation = Shared.readTokenLifecycleObservation(
    skillRow, riderRow, currentViewerSkillDescriptor, context
  );
  if (Shared.hasTokenGainRule(skillRow, riderRow, currentViewerSkillDescriptor, context, tokenLifecycleObservation)) {
    return Shared.unresolved(binding, ['unintegratedSkillTokenGainRule'],
      `${SCHEMA}: same-response token gain/refund fields are present or the live descriptor is unavailable; token lifecycle settlement is not integrated`);
  }
  const inputs = exactActorLedger(actor, context);
  const outcomeInputs = [];
  let outcomeReasonCode = null;
  let outcomeEvidence = null;
  if (skill.kind !== 'atk' || canonical.kind !== 'atk') inputs.push('canonicalAttackKind');
  if (!actor || !classesForSkill(skill.name).includes(actor.class)) inputs.push('canonicalClassKitMembership');
  if (!skillCostIsCanonical(skill, canonical)) inputs.push('canonicalSkillTokenCost');
  if (UNKNOWN_ATTACK_OUTCOMES[skill.name]) inputs.push(...UNKNOWN_ATTACK_OUTCOMES[skill.name]);
  let riderOutcomes;
  if (skill.name === 'Spellbreaker Cut') {
    const outcome = targetSpec?.targetMetadata?.spellbreakerCut;
    const keys = outcome && typeof outcome === 'object' && !Array.isArray(outcome) ? Object.keys(outcome).sort() : [];
    if (keys.join('|') !== 'bonusApplied|evidence' || typeof outcome.bonusApplied !== 'boolean'
        || typeof outcome.evidence !== 'string' || !outcome.evidence.trim()) {
      outcomeInputs.push('eventTimeSpellbreakerCutBonusAppliedOutcome');
      outcomeReasonCode = 'spellbreaker_cut_outcome_unresolved';
      outcomeEvidence = 'R445 has no same-decision source-bound observation proving whether Spellbreaker Cut removed a buff; its conditional 0.5 bonus is not assumed.';
    } else {
      riderOutcomes = { spellbreakerCut: structuredClone(outcome) };
    }
  }
  if (skill.name === 'Blessed Recovery') {
    const outcome = targetSpec?.targetMetadata?.blessedRecovery;
    if (!validBlessedRecoveryOutcome(roster, actor, outcome)) {
      outcomeInputs.push('eventTimeBlessedRecoveryCleanseAndAppliedHealOutcome');
      outcomeReasonCode = 'blessed_recovery_outcome_unresolved';
      outcomeEvidence = 'R445 has no same-decision source-bound cleanse identity and applied recipient-heal amounts for Blessed Recovery; no cleanse or heal amount is synthesized.';
    } else {
      riderOutcomes = { blessedRecovery: structuredClone(outcome) };
    }
  }
  if (skill.name === 'Heaven Mercy') {
    const outcome = targetSpec?.targetMetadata?.heavenMercy;
    if (!validHeavenMercyOutcome(roster, actor, outcome)) {
      outcomeInputs.push('completeRecipientHealAmounts', 'healMultiplierAndApplicationTiming');
      outcomeReasonCode = 'heaven_mercy_outcome_unresolved';
      outcomeEvidence = 'R445 has no same-decision source-bound caster/recipient applied-heal amounts or Heal application timing for Heaven Mercy; no HP outcome is synthesized.';
    } else {
      riderOutcomes = { heavenMercy: structuredClone(outcome) };
    }
  }
  if (skill.name === 'Divine Barrier'
      && !((context.mode === 'solo' && Shared.isExactSolo(roster))
        || (context.mode === 'team' && Shared.isExactFiveVFive(roster)))) {
    inputs.push('exactDivineBarrierModeAndRosterShape');
  }
  // Resource readiness is scoped to the exact canonical skill/resource pair.
  // Class membership is checked separately above; do not add class-specific
  // exclusions that are absent from the game rule table.

  const resource = resolveAttackResourceTransition(args, canonical);
  if (resource.unresolved) inputs.push(...resource.unresolved);

  if (skill.name === 'Radiant Guard') {
    // The 30% reduction is a fixed skill rule attributed to the acting Paladin.
    // Optional shield/Sacred Oath grants remain separate explicit event outcomes.
    riderOutcomes = { radiantGuardReduction: { recipientId: String(actor.id), reductionPct: 30 } };
  }
  if (skill.name === 'Aegis Intervention') {
    const recipientIds = targetSpec?.targetMetadata?.aegisRecipientIds;
    if (!Array.isArray(recipientIds) || recipientIds.length < 1 || recipientIds.length > 2
        || recipientIds.some(id => id == null || String(id) === String(actor?.id))) {
      inputs.push('explicitAegisRecipientAlternative');
    } else {
      riderOutcomes = { aegisProtection: { recipientIds: recipientIds.map(String) } };
    }
  }
  if (skill.name === 'Divine Barrier' && context.mode === 'solo' && Shared.isExactSolo(roster)) {
    riderOutcomes = { divineBarrierShield: { recipientId: String(actor.id) } };
  } else if (skill.name === 'Divine Barrier' && context.mode === 'team' && Shared.isExactFiveVFive(roster)) {
    const recipientRows = roster.filter(unit => String(unit.side) === String(actor?.side)
      && unit.slotVacant !== true && unit.alive === true && Number(unit.hp) > 0);
    const recipientIds = recipientRows.map(unit => String(unit.id));
    if (recipientIds.length < 1 || recipientIds.length > 5
        || recipientRows.some(unit => unit.id == null || !String(unit.id).trim())
        || actionEnvelopeSetFromArray(recipientIds).size !== recipientIds.length
        || !recipientIds.includes(String(actor?.id))) {
      inputs.push('livingSameSideDivineBarrierRecipientSet');
    } else {
      riderOutcomes = { divineBarrierShield: { recipientIds } };
    }
  }

  if (inputs.length) return Shared.unresolved(binding, inputs,
    `${SCHEMA}: the fixed attack base envelope is derived from skill_book and the exact skill/resource rule pair; unresolved conditional riders and mode-specific recipient outcomes remain quarantined`);

  const resourceEvidence = resource.evidence;
  const envelope = {
    decisionBinding: cloneActionEnvelopeDecisionBinding(binding),
    turnBonus: 1,
    resourceTransition: resource.transition,
    tokenTransition: tokenTransition(actor, skill.name, canonical.cost),
    ...(tokenLifecycleObservation ? { tokenLifecycleObservation } : {}),
    procConfig: [],
    procCatalogComplete: true,
    evidence: {
      turnBonus: 'native owner-turn action cadence rule: attack turnBonus=1',
      resourceTransition: resourceEvidence,
      tokenTransition: `canonical skill_book.json: ${skill.name} costs ${canonical.cost} tokens; capture-cost cohorts are verification metadata only`
    }
  };
  if (outcomeInputs.length) {
    envelope.outcomeHypotheses = structuredClone(CONDITIONAL_ATTACK_OUTCOME_HYPOTHESES[skill.name]);
    envelope.outcomeStatus = 'unresolved';
    envelope.outcomeReasonCode = outcomeReasonCode;
    envelope.outcomeUnresolvedInputs = Shared.sortedUniqueUnresolvedInputs(outcomeInputs);
    envelope.outcomeEvidence = outcomeEvidence;
  }
  if (riderOutcomes) envelope.riderOutcomes = riderOutcomes;
  return envelope;
}

function createCurrentViewerActionEnvelopeProvider() {
  const prior = createSupportActionEnvelopeProvider();
  return function currentViewerActionEnvelopeProvider(args = {}) {
    const { actor, skill, context = {} } = args;
    const binding = context.runtimeProviderCallbackBinding;
    if (!binding || binding.callbackKind !== 'actionEnvelopeProvider') {
      throw Object.assign(new Error('R445 action-envelope provider requires the exact engine-created callback binding'), {
        code: 'R445_ACTION_ENVELOPE_CALLBACK_BINDING_MISSING'
      });
    }
    if (!skill) return Shared.unresolved(binding, ['skillDescriptor'], `${SCHEMA}: skill descriptor is required`);
    if (skill.name === 'Heal') return buildHealEnvelope(args, binding, getSkill('Heal'));
    if (skill.kind === 'atk') return buildAttackEnvelope(args, binding, getSkill(skill.name));
    return prior(args);
  };
}

function inspectActionEnvelopeCoverage() {
  const book = skillBook();
  let totalMemberships = 0;
  let generatedMemberships = 0;
  const unresolved = [];
  for (const [className, names] of Object.entries(book.kits || {})) {
    for (const name of names) {
      const skill = getSkill(name);
      if (skill.kind !== 'atk') continue;
      totalMemberships += 1;
      const isConditional = (className === 'Magic Knight' && name === 'Spellbreaker Cut')
        || (className === 'Saint' && (name === 'Blessed Recovery' || name === 'Heaven Mercy'));
      if (isConditional) continue;
      if (UNKNOWN_ATTACK_OUTCOMES[name] && !(name === 'Divine Barrier' && className === 'Saint')) {
        unresolved.push({ className, skillName: name });
      } else {
        generatedMemberships += 1;
      }
    }
  }
  const conditionalEnvelopeMemberships = Object.freeze([
    Object.freeze({ className: 'Magic Knight', skillName: 'Spellbreaker Cut', requiredEventTimeInput: 'spellbreakerCut.bonusApplied and evidence' }),
    Object.freeze({ className: 'Saint', skillName: 'Blessed Recovery', requiredEventTimeInput: 'blessedRecovery.cleanse, recipientHeals and evidence' }),
    Object.freeze({ className: 'Saint', skillName: 'Heaven Mercy', requiredEventTimeInput: 'heavenMercy.casterHealApplied and recipientHeals' })
  ]);
  const covered = generatedMemberships + conditionalEnvelopeMemberships.length;
  return Object.freeze({ totalAttackClassKitMemberships: totalMemberships,
    generatedEnvelopeMemberships: covered,
    unconditionalEnvelopeMemberships: generatedMemberships,
    conditionalEnvelopeMemberships,
    unresolvedMemberships: Object.freeze(unresolved) });
}

module.exports = Object.freeze({
  SCHEMA,
  createReviveOnlyActionEnvelopeProvider,
  createSupportActionEnvelopeProvider,
  createCurrentViewerActionEnvelopeProvider,
  inspectActionEnvelopeCoverage,
  hasTokenGainRule: Shared.hasTokenGainRule
});
