
'use strict';

const R385_REFLECT_APPLY = Reflect.apply;
const R385_ARRAY_IS_ARRAY = Array.isArray;
const R385_OBJECT_CREATE = Object.create;
const R385_OBJECT_FREEZE = Object.freeze;
const R385_OBJECT_IS_FROZEN = Object.isFrozen;
const R385_OBJECT_KEYS = Object.keys;
const R385_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const R385_OBJECT_DEFINE_PROPERTY = Object.defineProperty;
const R385_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const R385_ERROR = Error;
const R385_NUMBER = Number;
const R385_NUMBER_IS_FINITE = Number.isFinite;
const R385_NUMBER_IS_INTEGER = Number.isInteger;
const R385_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const R385_STRING = String;
const R385_STRING_TRIM = String.prototype.trim;
const R385_REGEXP_TEST = RegExp.prototype.test;
const R385_NUMERIC_STRING_PATTERN = /^[-+]?(?:\d+\.?\d*|\.\d+)$/;

function r385Apply(fn, receiver, args) {
  return R385_REFLECT_APPLY(fn, receiver, args);
}
// Use indexed traversal rather than Array.prototype callbacks. This module
// is lazily loaded in the page realm and cannot assume those methods are pristine.
function r385ArrayFilter(array, callback) {
  const result = [];
  for (let index = 0; index < array.length; index += 1) {
    const value = array[index];
    if (callback(value, index, array)) r385Append(result, value);
  }
  return result;
}
function r385ArrayMap(array, callback) {
  const result = [];
  for (let index = 0; index < array.length; index += 1) {
    r385Append(result, callback(array[index], index, array));
  }
  return result;
}
function r385ArraySome(array, callback) {
  for (let index = 0; index < array.length; index += 1) {
    if (callback(array[index], index, array)) return true;
  }
  return false;
}
function r385ArrayFind(array, callback) {
  for (let index = 0; index < array.length; index += 1) {
    const value = array[index];
    if (callback(value, index, array)) return value;
  }
  return undefined;
}
function r385ArrayIncludes(array, value) {
  for (let index = 0; index < array.length; index += 1) {
    const current = array[index];
    if (current === value || (current !== current && value !== value)) return true;
  }
  return false;
}
function r385ArrayJoin(array, separator) {
  const delimiter = separator === undefined ? ',' : R385_STRING(separator);
  let result = '';
  for (let index = 0; index < array.length; index += 1) {
    if (index > 0) result += delimiter;
    const value = array[index];
    if (value !== null && value !== undefined) result += R385_STRING(value);
  }
  return result;
}
function r385ObjectKeys(value) {
  return r385Apply(R385_OBJECT_KEYS, Object, [value]);
}
function r385Own(object, key) {
  return r385Apply(R385_HAS_OWN_PROPERTY, object, [key]);
}
function r385Trim(value) {
  return r385Apply(R385_STRING_TRIM, value, []);
}
function r385RegexTest(regex, value) {
  return r385Apply(R385_REGEXP_TEST, regex, [value]);
}
function r385Append(array, value) {
  R385_OBJECT_DEFINE_PROPERTY(array, array.length, {
    value, enumerable: true, configurable: true, writable: true
  });
}
function r385CopyCallbackBinding(callback) {
  const copy = R385_OBJECT_CREATE(null);
  for (let index = 0; index < CALLBACK_BINDING_FIELDS.length; index += 1) {
    const field = CALLBACK_BINDING_FIELDS[index];
    R385_OBJECT_DEFINE_PROPERTY(copy, field, {
      value: callback[field], enumerable: true, configurable: true, writable: true
    });
  }
  return copy;
}

/**
 * R385 same-response, current-viewer availability evidence adapter.
 *
 * This adapter consumes only the exact current pvp_battle_state response that
 * is already part of the native decision hash. It is limited to the living
 * current viewer actor and that actor's `me.skills` descriptors. It does not
 * infer opponent/teammate inventories, backend legality, missing cooldowns,
 * charges, or skill-specific availability from button state or action gaps.
 */

const gameClientState = __require('runtime/adapters/game_client_state_adapter.js');
const currentViewerSkillDescriptorMetadata = __require('src/actions/current_viewer_skill_descriptor_metadata.js');
const { skillBook, riderBook } = __require('src/core/skill_rules.js');

const AVAILABILITY_GATES = R385_OBJECT_FREEZE([
  'cooldown', 'charges', 'ultimateReadiness', 'resourceReadiness',
  'statusRestrictions', 'modeRestrictions', 'skillSpecificRestrictions'
]);
const DECISION_IDENTITY_FIELDS = R385_OBJECT_FREEZE([
  'decisionKey', 'decisionStateSha256', 'invocation', 'providerId', 'providerConfigSha256'
]);
// This adapter may be imported lazily after page code has poisoned the
// Array iterator. Copy the fixed decision identity fields by index so the
// module-scope callback contract does not dispatch that page-owned iterator.
const CALLBACK_BINDING_FIELDS = (() => {
  const fields = [];
  for (let index = 0; index < DECISION_IDENTITY_FIELDS.length; index += 1) {
    fields[fields.length] = DECISION_IDENTITY_FIELDS[index];
  }
  fields[fields.length] = 'callbackKind';
  fields[fields.length] = 'callbackInvocation';
  fields[fields.length] = 'requestSha256';
  return R385_OBJECT_FREEZE(fields);
})();
const CURRENT_RESPONSE_EVIDENCE = 'same-response pvp_battle_state.php me.skills descriptor; frontend-consumed field contract only; backend legality is not authenticated';
const COOLDOWN_FIELDS = R385_OBJECT_FREEZE(['cooldownRemaining', 'cooldown_remaining']);
const CHARGE_FIELDS = R385_OBJECT_FREEZE(['chargesRemaining', 'charges_remaining']);
const RESOURCE_COST_FIELDS = R385_OBJECT_FREEZE(['resource_cost', 'resCost']);
const REQUIRE_FULL_FIELDS = R385_OBJECT_FREEZE(['requires_full_resource', 'full']);
const RESOURCE_CURRENT_FIELDS = R385_OBJECT_FREEZE(['resource', 'advancedResource', 'advanced_resource']);
const RESOURCE_MAX_FIELDS = R385_OBJECT_FREEZE(['resourceMax', 'resource_max', 'advancedResourceMax', 'advanced_resource_max']);
const SKILL_ACTIVATION_GATE_RULE_FIELDS = R385_OBJECT_FREEZE([
  'cooldown', 'cooldownTurns', 'cooldown_turns', 'charges', 'chargeLimit', 'maxCharges', 'max_charges',
  'available', 'availability', 'availabilityRule', 'availability_rule',
  'allowedModes', 'allowed_modes', 'modeRestriction', 'mode_restriction',
  'restriction', 'restrictions', 'skillSpecificRestrictions', 'skill_specific_restrictions'
]);

// The canonical skill and rider books are the rules authority for activation.
// Passive effect clocks (notably Oathshield) live under nonSkillEffects and are
// intentionally not mistaken for active-skill cooldowns or charges.
// Build diagnostic maps with indexed writes. Object.fromEntries(array.map(...))
// consumes the page-owned Array iterator, which may be poisoned before this
// lazily imported provider is called.
function projectAliasValues(present, values) {
  const result = R385_OBJECT_CREATE(null);
  for (let index = 0; index < present.length; index += 1) {
    result[present[index]] = values[index];
  }
  return result;
}

function assertCanonicalSkillActivationGateInventory(skillName) {
  const row = skillBook().skills[skillName];
  if (!row) fail('R441_CANONICAL_SKILL_RULE_MISSING', `canonical skill rules do not define ${skillName}`);
  const rider = riderBook().skills[skillName] || {};
  const unsupported = r385ArrayFilter(SKILL_ACTIVATION_GATE_RULE_FIELDS, key =>
    r385Own(row, key) || r385Own(rider, key));
  if (unsupported.length) {
    fail('R441_UNIMPLEMENTED_CANONICAL_SKILL_GATE_RULE',
      `canonical skill ${skillName} now declares activation-gate rule fields that need a native evaluator`,
      { skillName, unsupportedFields: unsupported });
  }
  return true;
}

function fail(code, message, details = {}) {
  const error = new R385_ERROR(message);
  R385_OBJECT_DEFINE_PROPERTY(error, 'code', {
    value: code, enumerable: true, configurable: true, writable: true
  });
  const keys = r385ObjectKeys(details);
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    const descriptor = R385_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(details, key);
    if (!descriptor || !r385Own(descriptor, 'value') || descriptor.enumerable !== true) continue;
    R385_OBJECT_DEFINE_PROPERTY(error, key, {
      value: descriptor.value, enumerable: true, configurable: true, writable: true
    });
  }
  throw error;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !R385_ARRAY_IS_ARRAY(value);
}

function own(object, key) {
  return r385Own(object, key);
}

function readNumericAlias(record, fields, label, { integer = false, min = 0 } = {}) {
  const present = r385ArrayFilter(fields, field => own(record, field));
  if (!present.length) return { present: false, value: null, fields: [] };
  const values = r385ArrayMap(present, field => {
    const raw = record[field];
    const rawText = typeof raw === 'string' ? r385Trim(raw) : '';
    const numericString = typeof raw === 'string' && rawText !== ''
      && r385RegexTest(R385_NUMERIC_STRING_PATTERN, rawText);
    const value = typeof raw === 'number' ? raw : numericString ? R385_NUMBER(rawText) : NaN;
    if (!R385_NUMBER_IS_FINITE(value) || (integer && !R385_NUMBER_IS_INTEGER(value)) || value < min) {
      fail('R385_AVAILABILITY_NUMERIC_FIELD_INVALID', `${label}.${field} must be a finite ${integer ? 'integer' : 'number'} >= ${min}`, {
        field, value: raw
      });
    }
    return value;
  });
  if (r385ArraySome(values, value => value !== values[0])) {
    fail('R385_AVAILABILITY_ALIAS_CONFLICT', `${label} aliases disagree`, {
      fields: projectAliasValues(present, values)
    });
  }
  return { present: true, value: values[0], fields: present };
}

function readBooleanLikeAlias(record, fields, label) {
  const present = r385ArrayFilter(fields, field => own(record, field));
  if (!present.length) return { present: false, value: null, fields: [] };
  const values = r385ArrayMap(present, field => {
    const raw = record[field];
    if (raw === true || raw === 1 || raw === '1') return true;
    if (raw === false || raw === 0 || raw === '0') return false;
    fail('R385_AVAILABILITY_BOOLEAN_FIELD_INVALID', `${label}.${field} must be boolean or exact 0/1`, {
      field, value: raw
    });
  });
  if (r385ArraySome(values, value => value !== values[0])) {
    fail('R385_AVAILABILITY_ALIAS_CONFLICT', `${label} aliases disagree`, {
      fields: projectAliasValues(present, values)
    });
  }
  return { present: true, value: values[0], fields: present };
}

// Snapshot an allowlisted descriptor alias group from own data descriptors.
// The detached record prevents later ordinary reads from executing a source getter
// or a Proxy [[Get]] trap, and reflection failures remain an unresolved gate.
function captureOwnDataAliasValues(record, fields) {
  const values = R385_OBJECT_CREATE(null);
  const present = [];
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    let descriptor;
    try {
      descriptor = R385_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(record, field);
    } catch (_reflectionError) {
      return { status: 'reflection_error', field };
    }
    if (!descriptor) continue;
    if (!r385Own(descriptor, 'value')) {
      return { status: 'accessor', field };
    }
    R385_OBJECT_DEFINE_PROPERTY(values, field, {
      value: descriptor.value,
      enumerable: true,
      configurable: true,
      writable: true
    });
    r385Append(present, field);
  }
  return { status: 'valid', values, present };
}
function gate(status, evidence, reason = null) {
  return { status, evidence, ...(reason ? { reason } : {}) };
}

function aggregateStatus(gates) {
  if (r385ArraySome(AVAILABILITY_GATES, name => gates[name].status === 'blocked')) return 'unavailable';
  if (r385ArraySome(AVAILABILITY_GATES, name => gates[name].status === 'unknown')) return 'unknown';
  return 'available';
}

function validateCallbackBinding(context, actorId, skillName) {
  const callback = context.runtimeProviderCallbackBinding;
  const decision = context.runtimeDecisionBinding;
  if (!isRecord(callback) || !isRecord(decision)) {
    fail('R385_AVAILABILITY_DECISION_BINDING_MISSING',
      `R385 availability for ${actorId}:${skillName} requires the native catalog's strict callback and decision bindings`);
  }
  const missing = r385ArrayFilter(CALLBACK_BINDING_FIELDS, field => !own(callback, field));
  const unknown = r385ArrayFilter(r385ObjectKeys(callback), field => !r385ArrayIncludes(CALLBACK_BINDING_FIELDS, field));
  if (missing.length || unknown.length || callback.callbackKind !== 'availabilityProvider'
      || r385ArraySome(DECISION_IDENTITY_FIELDS, field => callback[field] !== decision[field])) {
    fail('R385_AVAILABILITY_DECISION_BINDING_INVALID',
      `R385 availability callback binding is malformed or belongs to a different decision for ${actorId}:${skillName}`,
      { missingFields: missing, unknownFields: unknown, callbackKind: callback.callbackKind ?? null });
  }
  return r385CopyCallbackBinding(callback);
}

function resolveCurrentViewerDescriptor({ roster, actor, skill, context, currentViewerSkillDescriptor = null }) {
  if (!R385_ARRAY_IS_ARRAY(roster)) fail('R385_AVAILABILITY_ROSTER_INVALID', 'current-viewer availability requires the native roster');
  const actorId = R385_STRING(actor?.id ?? '');
  const actorMatches = r385ArrayFilter(roster, unit => R385_STRING(unit?.id ?? '') === actorId);
  if (!actorId || actorMatches.length !== 1) {
    fail('R385_AVAILABILITY_ACTOR_NOT_UNIQUE', 'the availability actor must occur exactly once in the supplied decision roster', {
      actorId, matches: actorMatches.length
    });
  }
  const side = context.gameClientBattleSide;
  const payload = context.gameClientState;
  const normalizedSnapshot = context.gameClientNormalizedState;
  if (!r385ArrayIncludes(['ally', 'enemy'], side)
      || (!isRecord(payload) && (!normalizedSnapshot || typeof normalizedSnapshot !== 'object'))) {
    fail('R385_AVAILABILITY_CURRENT_VIEWER_CONTEXT_MISSING',
      'current-viewer state payload or normalizer-issued R244 snapshot and explicit ally/enemy side are required');
  }
  const mappedActorBattleKey = R385_STRING(context.gameClientActorBattleKey ?? '');
  if (R385_STRING(context.gameClientActorId ?? '') !== actorId
      || !r385Trim(mappedActorBattleKey)
      || context.gameClientPageUserId == null
      || R385_STRING(context.gameClientActorUserId ?? '') === '') {
    fail('R385_AVAILABILITY_ACTOR_MAPPING_MISMATCH', 'native actor ID, source battle key, account ID and page user ID must be explicit', {
      actorId,
      mappedActorId: context.gameClientActorId ?? null,
      mappedBattleKey: mappedActorBattleKey || null
    });
  }
  const hasBoundDescriptor = currentViewerSkillDescriptor != null;
  let normalized;
  let inventoryObservation = null;
  if (normalizedSnapshot) {
    const viewerBinding = gameClientState.readNormalizedR244CurrentViewerBinding(normalizedSnapshot);
    inventoryObservation = gameClientState.readNormalizedR244SkillInventoryObservation(normalizedSnapshot);
    if (!viewerBinding || viewerBinding.currentViewerTurnVerified !== true
        || !inventoryObservation || !R385_OBJECT_IS_FROZEN(inventoryObservation)
        || !R385_OBJECT_IS_FROZEN(inventoryObservation.skills)
        || inventoryObservation.source !== 'r244_normalized_me_skills'
        || inventoryObservation.sourcePath !== 'me.skills'
        || inventoryObservation.matchId !== normalizedSnapshot.match?.matchId
        || inventoryObservation.turnNo !== normalizedSnapshot.match?.turnNo
        || inventoryObservation.lastLogId !== normalizedSnapshot.stream?.lastLogId
        || inventoryObservation.actorUnitKey !== normalizedSnapshot.turn?.key
        || inventoryObservation.actorSide !== normalizedSnapshot.turn?.side
        || inventoryObservation.pageUserId !== normalizedSnapshot.me?.userId) {
      fail('R385_AVAILABILITY_CURRENT_VIEWER_CONTEXT_MISSING',
        'R385 requires the normalizer-issued pre-callback R244 current-viewer and inventory capabilities');
    }
    normalized = normalizedSnapshot;
  } else {
    // Compatibility for direct/offline consumers. The maintained transport
    // always supplies the pre-callback normalizer-issued snapshot.
    normalized = gameClientState.normalizeGameClientBattleState(payload, {
      myBattleSide: side,
      pageUserId: context.gameClientPageUserId,
      allyLayout: context.gameClientAllyLayout,
      enemyLayout: context.gameClientEnemyLayout,
      isSoloBattle: context.gameClientIsSoloBattle,
      includeSkillInventory: !hasBoundDescriptor
    });
  }
  if (normalized.decision.isViewerTurn !== true || normalized.me.alive !== true
      || normalized.turn.key !== mappedActorBattleKey || normalized.turn.side !== side
      || R385_STRING(normalized.me.userId) !== R385_STRING(context.gameClientActorUserId)
      || R385_STRING(normalized.me.userId) !== R385_STRING(context.gameClientPageUserId)
      || R385_STRING(actor.side) !== side || actor.alive !== true) {
    fail('R385_AVAILABILITY_CURRENT_VIEWER_DECISION_MISMATCH',
      'the same-response me.skills descriptor is usable only for the living current viewer actor on the exact page-owned turn', {
        actorId, actorSide: actor.side, turnKey: normalized.turn.key, turnSide: normalized.turn.side,
        currentViewer: normalized.decision.isViewerTurn, viewerAlive: normalized.me.alive
      });
  }
  const viewerUnit = r385ArrayFind(normalized.teams[side], unit => unit.key === mappedActorBattleKey);
  if (!viewerUnit) {
    fail('R385_AVAILABILITY_VIEWER_UNIT_MISSING', 'current turn unit must exist in the same-response side roster');
  }
  if (!viewerUnit.advancedClassName || R385_STRING(viewerUnit.advancedClassName) !== R385_STRING(actor.class)) {
    fail('R385_AVAILABILITY_CLASS_IDENTITY_MISMATCH', 'native actor class must match the same-response advanced_class_name', {
      actorClass: actor.class ?? null, observedClass: viewerUnit.advancedClassName ?? null
    });
  }
  if (hasBoundDescriptor) {
    const bound = resolveBoundCurrentViewerDescriptor(
      currentViewerSkillDescriptor, R385_STRING(skill.name), normalized, context
    );
    return { actorId, normalized, descriptor: bound.descriptor, descriptorId: bound.descriptorId };
  }
  // Compatibility path for direct R385 consumers that do not run through the
  // native catalog/R420 callback. It remains limited to same-response own data.
  const rawRows = inventoryObservation
    ? inventoryObservation.skills
    : (R385_ARRAY_IS_ARRAY(payload?.me?.skills) ? payload.me.skills : null);
  if (!R385_ARRAY_IS_ARRAY(rawRows)) {
    fail('R385_AVAILABILITY_DESCRIPTOR_ARRAY_MISSING', 'same-response me.skills must be an explicit array');
  }
  const matching = r385ArrayFilter(rawRows, row => isRecord(row) && R385_STRING(row.name ?? '') === R385_STRING(skill.name));
  if (matching.length !== 1) {
    fail('R385_AVAILABILITY_DESCRIPTOR_NOT_UNIQUE', `expected exactly one same-response skill descriptor for ${skill.name}`, {
      skillName: skill.name, matchingDescriptors: matching.length
    });
  }
  const descriptor = matching[0];
  if (descriptor.id == null || r385Trim(R385_STRING(descriptor.id)) === '') {
    fail('R385_AVAILABILITY_DESCRIPTOR_ID_MISSING', `same-response descriptor for ${skill.name} requires its exact client skill ID`);
  }
  const descriptorId = R385_STRING(descriptor.id);
  const sameIdCount = r385ArrayFilter(rawRows, row => isRecord(row) && R385_STRING(row.id ?? '') === descriptorId).length;
  if (sameIdCount !== 1) {
    fail('R385_AVAILABILITY_DESCRIPTOR_ID_AMBIGUOUS', `same-response descriptor ID ${descriptorId} is not unique`, {
      skillName: skill.name, descriptorId, sameIdCount
    });
  }
  return { actorId, normalized, descriptor, descriptorId };
}

// Validate and consume the immutable R420 row passed through the native catalog
// request. No property of the mutable page descriptor is inspected on this path.
function resolveBoundCurrentViewerDescriptor(binding, skillName, normalized, context) {
  const invalid = field => fail(
    'R385_AVAILABILITY_DESCRIPTOR_BINDING_INVALID',
    `current-viewer availability descriptor snapshot is invalid at ${field}`
  );
  if (!isRecord(binding) || binding.schema !== currentViewerSkillDescriptorMetadata.SCHEMA
      || !isRecord(binding.descriptor) || !isRecord(binding.identity)) {
    invalid('binding');
  }
  const row = binding.descriptor;
  const metadata = row.descriptorMetadata;
  if (typeof row.id !== 'string' || !r385Trim(row.id)
      || row.name !== skillName
      || !isRecord(metadata)
      || metadata.schema !== currentViewerSkillDescriptorMetadata.METADATA_SCHEMA
      || !isRecord(metadata.rawDescriptor)) {
    invalid('descriptorMetadata');
  }
  const identity = binding.identity;
  const identityMatches = R385_STRING(identity.matchId ?? '') === R385_STRING(normalized.match.matchId ?? '')
    && identity.lastLogId === normalized.stream.lastLogId
    && identity.turnNo === normalized.match.turnNo
    && R385_STRING(identity.actorBattleKey ?? '') === R385_STRING(normalized.turn.key ?? '')
    && R385_STRING(identity.viewerUserId ?? '') === R385_STRING(normalized.me.userId ?? '')
    && R385_STRING(identity.viewerSide ?? '') === R385_STRING(normalized.turn.side ?? '')
    && R385_STRING(identity.pageUserId ?? '') === R385_STRING(context.gameClientPageUserId ?? '')
    && identity.pageUserIdType === typeof context.gameClientPageUserId;
  if (!identityMatches) invalid('identity');
  const snapshot = metadata.rawDescriptor;
  const identityFields = ['id', 'name'];
  for (let index = 0; index < identityFields.length; index += 1) {
    const field = identityFields[index];
    let descriptor;
    try {
      descriptor = R385_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(snapshot, field);
    } catch (_reflectionError) {
      invalid('rawDescriptor.' + field);
    }
    if (!descriptor || !r385Own(descriptor, 'value')) {
      invalid('rawDescriptor.' + field);
    }
    const expected = field === 'id' ? row.id : row.name;
    if (descriptor.value !== expected) invalid('rawDescriptor.' + field);
  }
  return { descriptor: snapshot, descriptorId: row.id };
}

function resolveJudgmentBashRosterScope(mode, roster) {
  if (typeof mode !== 'string' || !r385Trim(mode)) {
    return { status: 'unknown', reason: 'mode is absent from the decision context', counts: [] };
  }
  const sideNames = [];
  const sideCounts = [];
  for (let index = 0; index < roster.length; index += 1) {
    const unit = roster[index];
    if (!unit || unit.side == null) {
      return { status: 'unknown', reason: 'roster side identity is incomplete', counts: [] };
    }
    const key = R385_STRING(unit.side);
    let sideIndex = -1;
    for (let side = 0; side < sideNames.length; side += 1) {
      if (sideNames[side] === key) {
        sideIndex = side;
        break;
      }
    }
    if (sideIndex === -1) {
      sideIndex = sideNames.length;
      sideNames[sideIndex] = key;
      sideCounts[sideIndex] = 0;
    }
    sideCounts[sideIndex] += 1;
  }
  const counts = [];
  for (let index = 0; index < sideCounts.length; index += 1) counts[index] = sideCounts[index];
  for (let index = 1; index < counts.length; index += 1) {
    const value = counts[index];
    let cursor = index - 1;
    while (cursor >= 0 && counts[cursor] > value) {
      counts[cursor + 1] = counts[cursor];
      cursor -= 1;
    }
    counts[cursor + 1] = value;
  }
  const solo = mode === 'solo' && sideNames.length === 2 && counts[0] === 1 && counts[1] === 1;
  const team = r385ArrayIncludes(['team', '5v5'], mode)
    && sideNames.length === 2 && counts[0] === 5 && counts[1] === 5;
  if (solo) return { status: 'supported', mode: 'solo', counts };
  if (team) return { status: 'supported', mode: 'team', counts };
  return { status: 'unsupported', reason: 'mode/roster is outside the captured solo 1v1 and team 5v5 scopes', counts };
}

function resolveJudgmentBashZeroCostReadiness({
  actor, context, roster, current, maximum, currentSourceState, maximumSourceState
}) {
  const evidence = 'R188/R190 Judgment Bash/Oath same-match action/resource pairs';
  const scope = resolveJudgmentBashRosterScope(context?.mode, roster);
  if (scope.status !== 'supported') {
    return gate('unknown', evidence,
      'Judgment Bash Oath readiness is unresolved because ' + scope.reason
        + (scope.counts.length ? ' (roster ' + r385ArrayJoin(scope.counts, 'v') + ')' : ''));
  }

  const sourceStates = isRecord(actor?.sourceFieldStates) ? actor.sourceFieldStates : null;
  const resourceNameState = sourceStates && own(sourceStates, 'advanced_resource_name')
    ? sourceStates.advanced_resource_name : null;
  if (resourceNameState !== 'nonempty_string') {
    return gate('unknown', evidence,
      'Judgment Bash readiness requires a same-response nonempty advanced_resource_name source field');
  }
  const resourceNameSnapshot = captureOwnDataAliasValues(actor, ['advancedResourceName']);
  if (resourceNameSnapshot.status !== 'valid'
      || !own(resourceNameSnapshot.values, 'advancedResourceName')
      || typeof resourceNameSnapshot.values.advancedResourceName !== 'string') {
    return gate('unknown', evidence,
      'Judgment Bash readiness requires an own-data advancedResourceName snapshot');
  }
  if (resourceNameSnapshot.values.advancedResourceName !== 'Oath') {
    return gate('unknown', evidence,
      'Judgment Bash readiness is only captured for the explicit Oath resource, not '
        + resourceNameSnapshot.values.advancedResourceName);
  }
  if (!r385ArrayIncludes(['number_zero', 'number_positive'], currentSourceState)
      || !r385ArrayIncludes(['number_zero', 'number_positive'], maximumSourceState)
      || !current.present || !maximum.present) {
    return gate('unknown', evidence,
      'Judgment Bash readiness requires explicit same-response JSON-number Oath and Oath maximum fields');
  }
  if (!R385_NUMBER_IS_SAFE_INTEGER(current.value)
      || !R385_NUMBER_IS_SAFE_INTEGER(maximum.value)
      || maximum.value !== 100) {
    return gate('unknown', evidence,
      'Judgment Bash readiness requires an integer Oath state with the captured 100 maximum');
  }
  // Range validation is meaningful only after the original wire types have
  // established a numeric Oath observation. Normalization also accepts numeric
  // strings for diagnostics; those must stay unknown rather than becoming a
  // hard invalid-state error here.
  if (current.value > maximum.value) {
    fail('R385_AVAILABILITY_RESOURCE_STATE_INVALID',
      'current advanced resource exceeds its declared maximum for Judgment Bash', {
        current: current.value, maximum: maximum.value
      });
  }

  const supportedValues = scope.mode === 'solo' ? [0] : [25, 50, 75, 100];
  if (!r385ArrayIncludes(supportedValues, current.value)) {
    return gate('unknown', evidence,
      'Judgment Bash Oath=' + current.value + '/100 is not covered by the captured '
        + (scope.mode === 'solo' ? 'solo 1v1 zero-meter' : 'team 5v5 25/50/75/100-meter')
        + ' observations');
  }
  return gate('satisfied',
    evidence + '; explicit Oath=' + current.value + '/100 within captured '
      + (scope.mode === 'solo' ? 'solo 1v1' : 'team 5v5') + ' scope');
}

function resolveResourceReadiness(descriptor, actor, skill, context, roster) {
  if (skill.ultimate) {
    return gate('not_applicable', 'native catalog replaces this gate with the captured 100/100 ultimate readiness preflight');
  }
  // Capture both descriptor alias groups once. The R420 catalog path performs
  // its own full descriptor binding first, but this exported provider must also
  // remain safe when called directly: never invoke accessors or reread a raw
  // Proxy through ordinary [[Get]] property access.
  const costAliases = captureOwnDataAliasValues(descriptor, RESOURCE_COST_FIELDS);
  if (costAliases.status !== 'valid') {
    return gate('unknown',
      `${CURRENT_RESPONSE_EVIDENCE}; resource-cost descriptor fields require own JSON-number data properties`,
      `resource readiness for ${skill.name} is unresolved because ${costAliases.field || r385ArrayJoin(RESOURCE_COST_FIELDS, '/')} is not a safe own data field (${costAliases.status})`);
  }
  const fullAliases = captureOwnDataAliasValues(descriptor, REQUIRE_FULL_FIELDS);
  if (fullAliases.status !== 'valid') {
    return gate('unknown',
      `${CURRENT_RESPONSE_EVIDENCE}; full-resource descriptor fields require own data properties`,
      `resource readiness for ${skill.name} is unresolved because ${fullAliases.field || r385ArrayJoin(REQUIRE_FULL_FIELDS, '/')} is not a safe own data field (${fullAliases.status})`);
  }
  const cost = readNumericAlias(costAliases.values, RESOURCE_COST_FIELDS, 'me.skills resource cost');
  const full = readBooleanLikeAlias(fullAliases.values, REQUIRE_FULL_FIELDS, 'me.skills full-resource requirement');
  if (!cost.present || !full.present) {
    return gate('unknown', `${CURRENT_RESPONSE_EVIDENCE}; resource requirement fields must be explicit together`,
      `resource readiness for ${skill.name} is unresolved because ${!cost.present ? 'resource_cost/resCost' : 'requires_full_resource/full'} is absent`);
  }
  // R420 may normalize numeric strings for diagnostics; R385 requires the
  // original own data values to be JSON numbers before they can gate readiness.
  const nonJsonNumberCostFields = r385ArrayFilter(cost.fields, field =>
    typeof costAliases.values[field] !== 'number');
  if (nonJsonNumberCostFields.length) {
    return gate('unknown',
      `${CURRENT_RESPONSE_EVIDENCE}; resource-cost descriptor fields require JSON-number wire types`,
      `resource readiness for ${skill.name} is unresolved because ${r385ArrayJoin(nonJsonNumberCostFields, ', ')} is not a JSON-number field`);
  }
  const current = readNumericAlias(actor, RESOURCE_CURRENT_FIELDS, 'native actor advanced resource');
  const maximum = readNumericAlias(actor, RESOURCE_MAX_FIELDS, 'native actor advanced resource maximum');
  const sourceStates = isRecord(actor?.sourceFieldStates) ? actor.sourceFieldStates : null;
  const currentSourceState = sourceStates && own(sourceStates, 'advanced_resource')
    ? sourceStates.advanced_resource : null;
  const maximumSourceState = sourceStates && own(sourceStates, 'advanced_resource_max')
    ? sourceStates.advanced_resource_max : null;
  // Judgment Bash's descriptor advertises no resource debit, but captured
  // action/resource pairs show an Oath readiness predicate nonetheless. Do
  // not let the generic zero-cost fast path erase that independent mechanic.
  if (skill.name === 'Judgment Bash' && cost.value === 0 && full.value === false) {
    return resolveJudgmentBashZeroCostReadiness({
      actor, context, roster, current, maximum, currentSourceState, maximumSourceState
    });
  }
  if (cost.value === 0 && full.value === false) {
    return gate('not_applicable', `${CURRENT_RESPONSE_EVIDENCE}; descriptor explicitly declares zero resource cost and no full-resource requirement`);
  }
  if (!r385ArrayIncludes(['number_zero', 'number_positive'], currentSourceState)) {
    return gate('unknown', `${CURRENT_RESPONSE_EVIDENCE}; actor resource must retain an explicit JSON-number source state`,
      `current advanced resource for ${skill.name} is absent or was normalized from a non-number wire value`);
  }
  if (maximum.present && !r385ArrayIncludes(['number_zero', 'number_positive'], maximumSourceState)) {
    return gate('unknown', `${CURRENT_RESPONSE_EVIDENCE}; actor resource maximum must retain an explicit JSON-number source state`,
      `maximum advanced resource for ${skill.name} is absent or was normalized from a non-number wire value`);
  }
  if (!current.present) {
    return gate('unknown', `${CURRENT_RESPONSE_EVIDENCE}; native actor resource must be bound to the same response`,
      `current advanced resource is missing for ${skill.name}`);
  }
  if (full.value && !maximum.present) {
    return gate('unknown', `${CURRENT_RESPONSE_EVIDENCE}; full-resource requirements need an explicit same-decision maximum`,
      `maximum advanced resource is missing for full-resource skill ${skill.name}`);
  }
  if (maximum.present && current.value > maximum.value) {
    fail('R385_AVAILABILITY_RESOURCE_STATE_INVALID', `current advanced resource exceeds its declared maximum for ${skill.name}`, {
      current: current.value, maximum: maximum.value
    });
  }
  const fullBlocked = full.value && (maximum.value <= 0 || current.value !== maximum.value);
  const costBlocked = current.value < cost.value;
  if (fullBlocked || costBlocked) {
    const reason = fullBlocked
      ? `${skill.name} requires full advanced resource; observed ${current.value}/${maximum.present ? maximum.value : 'unknown'}`
      : `${skill.name} requires ${cost.value} advanced resource; observed ${current.value}`;
    return gate('blocked', `${CURRENT_RESPONSE_EVIDENCE}; explicit descriptor requirement compared with same-decision native actor state`, reason);
  }
  return gate('satisfied', `${CURRENT_RESPONSE_EVIDENCE}; explicit resource_cost/resCost and full-resource flag compared with same-decision actor state`);
}

function resolveTokenCostEvidence(descriptor, skill) {
  const sourceField = R385_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(descriptor, 'cost');
  if (!sourceField || !r385Own(sourceField, 'value')) {
    return gate('unknown',
      `${CURRENT_RESPONSE_EVIDENCE}; me.skills.cost must be an own JSON-number data field`,
      `token cost for ${skill.name} is unresolved because the same-response descriptor cost is absent or accessor-backed`);
  }
  const observedCost = sourceField.value;
  if (typeof observedCost !== 'number' || !R385_NUMBER_IS_SAFE_INTEGER(observedCost) || observedCost < 0) {
    return gate('unknown',
      `${CURRENT_RESPONSE_EVIDENCE}; me.skills.cost must be a nonnegative safe-integer JSON number`,
      `token cost for ${skill.name} is unresolved because the same-response descriptor cost is not a nonnegative safe-integer JSON number`);
  }
  if (!R385_NUMBER_IS_SAFE_INTEGER(skill.cost) || skill.cost < 0) {
    return gate('unknown',
      `${CURRENT_RESPONSE_EVIDENCE}; canonical skill-book token cost must be a nonnegative safe integer`,
      `token cost for ${skill.name} is unresolved because its canonical fixed token cost is unavailable`);
  }
  if (observedCost !== skill.cost) {
    return gate('unknown',
      `${CURRENT_RESPONSE_EVIDENCE}; same-response descriptor cost must match the canonical skill-book token cost`,
      `token cost for ${skill.name} is unresolved because the same-response descriptor cost disagrees with the canonical fixed token cost`);
  }
  return gate('satisfied',
    `${CURRENT_RESPONSE_EVIDENCE}; same-response JSON-number me.skills.cost matches the canonical skill-book token cost`);
}

function resolveModeRestrictions(descriptor, skill, context, roster) {
  // Current viewer descriptors are frontend metadata, not a mode ruleset.
  // The canonical skill/rider books contain no per-skill mode allowlists;
  // Judgment Bash alone has separately bounded R188/R190 resource scopes.
  if (skill.name === 'Judgment Bash') {
    const scope = resolveJudgmentBashRosterScope(context.mode, roster);
    if (scope.status === 'unknown') {
      return gate('unknown', 'R188/R190 captured Judgment Bash mode/roster scope', scope.reason);
    }
    if (scope.status === 'supported') {
      return gate('satisfied',
        'R188/R190 Judgment Bash mode and exact ' + (scope.mode === 'solo' ? '1v1' : '5v5') + ' roster scope');
    }
    return gate('blocked', 'R188/R190 Judgment Bash mode and roster scopes',
      'Judgment Bash is outside the captured solo/1v1 or team/5v5 mode-roster scopes ('
        + context.mode + '; roster ' + r385ArrayJoin(scope.counts, 'v') + ')');
  }

  return gate('not_applicable', 'R384 captured/native skill-rule inventory declares no additional per-skill mode predicate for this skill');
}

function assessSkillAvailabilityR385({ roster, actor, skill, context = {}, currentViewerSkillDescriptor = null }) {
  const actorId = R385_STRING(actor?.id ?? '');
  const skillName = R385_STRING(skill?.name ?? '');
  if (!actorId || !skillName) fail('R385_AVAILABILITY_REQUEST_INVALID', 'availability request requires actor.id and skill.name');
  const decisionBinding = validateCallbackBinding(context, actorId, skillName);
  const { descriptor, descriptorId, normalized } = resolveCurrentViewerDescriptor({
    roster, actor, skill, context, currentViewerSkillDescriptor
  });
  assertCanonicalSkillActivationGateInventory(skillName);

  // Cooldowns/charges on Oathshield are passive effect clocks, not per-skill
  // activation gates. No canonical active skill or rider defines these fields.
  // Likewise, the R244 page candidate logic does not consume descriptor.available.
  const stunIsPresent = actor.stunTurns != null;
  const stunIsValid = stunIsPresent && R385_NUMBER_IS_INTEGER(actor.stunTurns) && actor.stunTurns >= 0;

  const gates = {
    cooldown: gate('not_applicable', 'R441 canonical skill/rider rules: no active-skill cooldown predicate; passive Oathshield cooldown is modeled as an effect clock'),
    charges: gate('not_applicable', 'R441 canonical skill/rider rules: no per-skill charge system'),
    ultimateReadiness: gate('not_applicable', 'native catalog owns the captured 100/100 ultimate readiness preflight'),
    resourceReadiness: resolveResourceReadiness(descriptor, actor, skill, context, roster),
    statusRestrictions: stunIsValid
      ? (actor.stunTurns === 0
        ? gate('satisfied', 'R63/R117 native owner-start Stun boundary; zero Stun charges before legal-action generation')
        : gate('blocked', 'R63/R117 native owner-start Stun boundary', `${actorId} still has ${actor.stunTurns} Stun charge(s)`))
      : stunIsPresent
        ? gate('unknown', 'R63/R117 native owner-start Stun boundary', 'actor.stunTurns is present but malformed')
        : normalized.decision.canSubmitServerRequest === true
          ? gate('satisfied', 'same-response server state binds the living current account actor; canonical Stun rules own the status gate')
          : gate('blocked', 'same-response state does not bind the living current account actor', 'actor identity, turn ownership, match state, or life state is not satisfied'),
    modeRestrictions: resolveModeRestrictions(descriptor, skill, context, roster),
    skillSpecificRestrictions: resolveTokenCostEvidence(descriptor, skill)
  };

  const result = {
    status: aggregateStatus(gates),
    evidence: `${CURRENT_RESPONSE_EVIDENCE}; descriptorId=${descriptorId}; actorId=${actorId}; R441 active-skill activation gates are read from canonical rules rather than absent spectator/UI fields`,
    gates,
    decisionBinding
  };
  return result;
}

function createCurrentViewerAvailabilityEvidenceProviderR385() {
  return function currentViewerAvailabilityEvidenceProviderR385(request) {
    if (!isRecord(request) || !isRecord(request.context)) {
      fail('R385_AVAILABILITY_REQUEST_INVALID', 'provider request and request.context must be objects');
    }
    return assessSkillAvailabilityR385(request);
  };
}

module.exports = R385_OBJECT_FREEZE({
  AVAILABILITY_GATES,
  assessSkillAvailabilityR385,
  createCurrentViewerAvailabilityEvidenceProviderR385
});
