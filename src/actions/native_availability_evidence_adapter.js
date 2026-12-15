
'use strict';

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
const SourceResponseIdentity = __require('runtime/adapters/source_response_identity.js');
const currentViewerSkillDescriptorMetadata = __require('src/actions/current_viewer_skill_descriptor_metadata.js');
const { skillBook, riderBook } = __require('src/core/skill_rules.js');

const AVAILABILITY_GATES = Object.freeze([
  'cooldown', 'charges', 'ultimateReadiness', 'resourceReadiness',
  'statusRestrictions', 'modeRestrictions', 'skillSpecificRestrictions'
]);
const DECISION_IDENTITY_FIELDS = Object.freeze([
  'decisionKey', 'decisionStateSha256', 'invocation', 'providerId', 'providerConfigSha256'
]);
const CALLBACK_BINDING_FIELDS = Object.freeze([
  ...DECISION_IDENTITY_FIELDS, 'callbackKind', 'callbackInvocation', 'requestSha256'
]);
const CURRENT_RESPONSE_EVIDENCE = 'same-response pvp_battle_state.php me.skills descriptor; frontend-consumed field contract only; backend legality is not authenticated';
const COOLDOWN_FIELDS = Object.freeze(['cooldownRemaining', 'cooldown_remaining']);
const CHARGE_FIELDS = Object.freeze(['chargesRemaining', 'charges_remaining']);
const RESOURCE_COST_FIELDS = Object.freeze(['resource_cost', 'resCost']);
const REQUIRE_FULL_FIELDS = Object.freeze(['requires_full_resource', 'full']);
const RESOURCE_CURRENT_FIELDS = Object.freeze(['resource', 'advancedResource', 'advanced_resource']);
const RESOURCE_MAX_FIELDS = Object.freeze(['resourceMax', 'resource_max', 'advancedResourceMax', 'advanced_resource_max']);
const SKILL_ACTIVATION_GATE_RULE_FIELDS = Object.freeze([
  'cooldown', 'cooldownTurns', 'cooldown_turns', 'charges', 'chargeLimit', 'maxCharges', 'max_charges',
  'available', 'availability', 'availabilityRule', 'availability_rule',
  'allowedModes', 'allowed_modes', 'modeRestriction', 'mode_restriction',
  'restriction', 'restrictions', 'skillSpecificRestrictions', 'skill_specific_restrictions'
]);

// The canonical skill and rider books are the rules authority for activation.
// Passive effect clocks (notably Oathshield) live under nonSkillEffects and are
// intentionally not mistaken for active-skill cooldowns or charges.
function assertCanonicalSkillActivationGateInventory(skillName) {
  const row = skillBook().skills[skillName];
  if (!row) fail('R441_CANONICAL_SKILL_RULE_MISSING', `canonical skill rules do not define ${skillName}`);
  const rider = riderBook().skills[skillName] || {};
  const unsupported = SKILL_ACTIVATION_GATE_RULE_FIELDS.filter(key =>
    Object.prototype.hasOwnProperty.call(row, key) || Object.prototype.hasOwnProperty.call(rider, key));
  if (unsupported.length) {
    fail('R441_UNIMPLEMENTED_CANONICAL_SKILL_GATE_RULE',
      `canonical skill ${skillName} now declares activation-gate rule fields that need a native evaluator`,
      { skillName, unsupportedFields: unsupported });
  }
  return true;
}

function fail(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, details);
  throw error;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function own(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function readNumericAlias(record, fields, label, { integer = false, min = 0 } = {}) {
  const present = fields.filter(field => own(record, field));
  if (!present.length) return { present: false, value: null, fields: [] };
  const values = present.map(field => {
    const raw = record[field];
    const numericString = typeof raw === 'string' && raw.trim() !== '' && /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(raw.trim());
    const value = typeof raw === 'number' ? raw : numericString ? Number(raw.trim()) : NaN;
    if (!Number.isFinite(value) || (integer && !Number.isInteger(value)) || value < min) {
      fail('R385_AVAILABILITY_NUMERIC_FIELD_INVALID', `${label}.${field} must be a finite ${integer ? 'integer' : 'number'} >= ${min}`, {
        field, value: raw
      });
    }
    return value;
  });
  if (values.some(value => value !== values[0])) {
    fail('R385_AVAILABILITY_ALIAS_CONFLICT', `${label} aliases disagree`, {
      fields: Object.fromEntries(present.map((field, index) => [field, record[field]]))
    });
  }
  return { present: true, value: values[0], fields: present };
}

function readBooleanLikeAlias(record, fields, label) {
  const present = fields.filter(field => own(record, field));
  if (!present.length) return { present: false, value: null, fields: [] };
  const values = present.map(field => {
    const raw = record[field];
    if (raw === true || raw === 1 || raw === '1') return true;
    if (raw === false || raw === 0 || raw === '0') return false;
    fail('R385_AVAILABILITY_BOOLEAN_FIELD_INVALID', `${label}.${field} must be boolean or exact 0/1`, {
      field, value: raw
    });
  });
  if (values.some(value => value !== values[0])) {
    fail('R385_AVAILABILITY_ALIAS_CONFLICT', `${label} aliases disagree`, {
      fields: Object.fromEntries(present.map((field, index) => [field, record[field]]))
    });
  }
  return { present: true, value: values[0], fields: present };
}

// Snapshot an allowlisted descriptor alias group from own data descriptors.
// The detached record prevents later ordinary reads from executing a source getter
// or a Proxy [[Get]] trap, and reflection failures remain an unresolved gate.
function captureOwnDataAliasValues(record, fields) {
  const values = Object.create(null);
  const present = [];
  for (const field of fields) {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(record, field);
    } catch (_reflectionError) {
      return { status: 'reflection_error', field };
    }
    if (!descriptor) continue;
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      return { status: 'accessor', field };
    }
    Object.defineProperty(values, field, {
      value: descriptor.value,
      enumerable: true,
      configurable: true,
      writable: true
    });
    present.push(field);
  }
  return { status: 'valid', values, present };
}
function gate(status, evidence, reason = null) {
  return { status, evidence, ...(reason ? { reason } : {}) };
}

function aggregateStatus(gates) {
  if (AVAILABILITY_GATES.some(name => gates[name].status === 'blocked')) return 'unavailable';
  if (AVAILABILITY_GATES.some(name => gates[name].status === 'unknown')) return 'unknown';
  return 'available';
}

function validateCallbackBinding(context, actorId, skillName) {
  const callback = context.runtimeProviderCallbackBinding;
  const decision = context.runtimeDecisionBinding;
  if (!isRecord(callback) || !isRecord(decision)) {
    fail('R385_AVAILABILITY_DECISION_BINDING_MISSING',
      `R385 availability for ${actorId}:${skillName} requires the native catalog's strict callback and decision bindings`);
  }
  const missing = CALLBACK_BINDING_FIELDS.filter(field => !own(callback, field));
  const unknown = Object.keys(callback).filter(field => !CALLBACK_BINDING_FIELDS.includes(field));
  if (missing.length || unknown.length || callback.callbackKind !== 'availabilityProvider'
      || DECISION_IDENTITY_FIELDS.some(field => callback[field] !== decision[field])) {
    fail('R385_AVAILABILITY_DECISION_BINDING_INVALID',
      `R385 availability callback binding is malformed or belongs to a different decision for ${actorId}:${skillName}`,
      { missingFields: missing, unknownFields: unknown, callbackKind: callback.callbackKind ?? null });
  }
  return structuredClone(callback);
}

function resolveCurrentViewerDescriptor({ roster, actor, skill, context, currentViewerSkillDescriptor = null }) {
  if (!Array.isArray(roster)) fail('R385_AVAILABILITY_ROSTER_INVALID', 'current-viewer availability requires the native roster');
  const actorId = String(actor?.id ?? '');
  const actorMatches = roster.filter(unit => String(unit?.id ?? '') === actorId);
  if (!actorId || actorMatches.length !== 1) {
    fail('R385_AVAILABILITY_ACTOR_NOT_UNIQUE', 'the availability actor must occur exactly once in the supplied decision roster', {
      actorId, matches: actorMatches.length
    });
  }
  const side = context.gameClientBattleSide;
  const payload = context.gameClientState;
  const hasBoundDescriptor = currentViewerSkillDescriptor != null;
  if (!['ally', 'enemy'].includes(side) || (!hasBoundDescriptor && !isRecord(payload))) {
    fail('R385_AVAILABILITY_CURRENT_VIEWER_CONTEXT_MISSING',
      'current-viewer state capability and explicit ally/enemy side are required');
  }
  const mappedActorBattleKey = String(context.gameClientActorBattleKey ?? '');
  if (String(context.gameClientActorId ?? '') !== actorId
      || !mappedActorBattleKey.trim()
      || context.gameClientPageUserId == null
      || String(context.gameClientActorUserId ?? '') === '') {
    fail('R385_AVAILABILITY_ACTOR_MAPPING_MISMATCH', 'native actor ID, source battle key, account ID and page user ID must be explicit', {
      actorId,
      mappedActorId: context.gameClientActorId ?? null,
      mappedBattleKey: mappedActorBattleKey || null
    });
  }
  // When R420 has supplied the detached descriptor, validate actor/turn state
  // without re-reading me.skills. Its raw page rows may be Proxies whose own
  // descriptors change after R420 captured the authoritative snapshot.
  let normalized;
  if (hasBoundDescriptor) {
    // The native catalog supplies the same R244 immutable state and skill
    // inventory capabilities captured before the page-owned Engine callback.
    // Do not re-normalize the mutable raw response here: nested me.skills,
    // roster or profile values may have been replaced by Proxies since R244.
    normalized = context.gameClientNormalizedStateSnapshot;
    const stateCapability = gameClientState.readIssuedNormalizedR244StateSnapshotCapability(normalized);
    const inventoryObservation = context.gameClientSkillInventoryObservation;
    const inventoryCapability = SourceResponseIdentity.readNormalizedR244SkillInventoryCapability(
      inventoryObservation);
    if (!normalized || !stateCapability || !inventoryCapability
        || stateCapability.sourceResponseIdentity !== context.gameClientSourceResponseIdentity
        || inventoryCapability.sourceResponseIdentity !== context.gameClientSourceResponseIdentity
        || stateCapability.currentViewerBinding !== inventoryCapability.currentViewerBinding
) {
      fail('R385_AVAILABILITY_SOURCE_SNAPSHOT_INVALID',
        'R385 requires the unchanged pre-callback R244 normalized-state and skill-inventory capabilities');
    }
  } else {
    // Direct/diagnostic consumers without an R420 decision binding retain the
    // existing current-viewer adapter path. This path does not participate in
    // the strict Native catalog callback composition.
    normalized = gameClientState.normalizeGameClientBattleState(payload, {
      myBattleSide: side,
      pageUserId: context.gameClientPageUserId,
      allyLayout: context.gameClientAllyLayout,
      enemyLayout: context.gameClientEnemyLayout,
      isSoloBattle: context.gameClientIsSoloBattle,
      includeSkillInventory: true
    });
  }
  if (normalized.decision.isViewerTurn !== true || normalized.me.alive !== true
      || normalized.turn.key !== mappedActorBattleKey || normalized.turn.side !== side
      || String(normalized.me.userId) !== String(context.gameClientActorUserId)
      || String(normalized.me.userId) !== String(context.gameClientPageUserId)
      || String(actor.side) !== side || actor.alive !== true) {
    fail('R385_AVAILABILITY_CURRENT_VIEWER_DECISION_MISMATCH',
      'the same-response me.skills descriptor is usable only for the living current viewer actor on the exact page-owned turn', {
        actorId, actorSide: actor.side, turnKey: normalized.turn.key, turnSide: normalized.turn.side,
        currentViewer: normalized.decision.isViewerTurn, viewerAlive: normalized.me.alive
      });
  }
  const viewerUnit = normalized.teams[side].find(unit => unit.key === mappedActorBattleKey);
  if (!viewerUnit) {
    fail('R385_AVAILABILITY_VIEWER_UNIT_MISSING', 'current turn unit must exist in the same-response side roster');
  }
  if (!viewerUnit.advancedClassName || String(viewerUnit.advancedClassName) !== String(actor.class)) {
    fail('R385_AVAILABILITY_CLASS_IDENTITY_MISMATCH', 'native actor class must match the same-response advanced_class_name', {
      actorClass: actor.class ?? null, observedClass: viewerUnit.advancedClassName ?? null
    });
  }
  if (hasBoundDescriptor) {
    const bound = resolveBoundCurrentViewerDescriptor(
      currentViewerSkillDescriptor, String(skill.name), normalized, context
    );
    return {
      actorId,
      normalized,
      descriptor: bound.descriptor,
      descriptorId: bound.descriptorId,
      descriptorSourceFieldsPresent: bound.descriptorSourceFieldsPresent
    };
  }
  // Direct R385 callers without the native catalog/R420 callback still use
  // the same-response descriptor, but only from the R244/R422 normalized
  // own-data snapshot. Never reopen payload.me.skills or run Array methods on
  // page-owned rows here: those objects may be Proxies/accessors.
  const skillRows = normalized.me?.skills;
  if (!Array.isArray(skillRows)) {
    fail('R385_AVAILABILITY_DESCRIPTOR_ARRAY_MISSING', 'normalized same-response me.skills inventory must be an explicit array');
  }
  const matching = skillRows.filter(row => isRecord(row) && row.name === String(skill.name));
  if (matching.length !== 1) {
    fail('R385_AVAILABILITY_DESCRIPTOR_NOT_UNIQUE', `expected exactly one same-response skill descriptor for ${skill.name}`, {
      skillName: skill.name, matchingDescriptors: matching.length
    });
  }
  const normalizedSkill = matching[0];
  const descriptorMetadata = isRecord(normalizedSkill.descriptorMetadata)
    ? normalizedSkill.descriptorMetadata : null;
  const descriptor = descriptorMetadata?.rawDescriptor;
  if (!isRecord(descriptor)) {
    fail('R385_AVAILABILITY_DESCRIPTOR_SNAPSHOT_MISSING',
      `normalized same-response descriptor snapshot for ${skill.name} is unavailable`);
  }
  const descriptorSourceFieldsPresent = descriptorMetadata?.sourceFieldsPresent;
  if (!Array.isArray(descriptorSourceFieldsPresent)
      || descriptorSourceFieldsPresent.some(field => typeof field !== 'string')
      || new Set(descriptorSourceFieldsPresent).size !== descriptorSourceFieldsPresent.length) {
    fail('R385_AVAILABILITY_DESCRIPTOR_SNAPSHOT_INVALID',
      `same-response descriptor source-field presence for ${skill.name} is unavailable or malformed`);
  }
  const descriptorId = typeof normalizedSkill.id === 'string' ? normalizedSkill.id : '';
  if (!descriptorId.trim()) {
    fail('R385_AVAILABILITY_DESCRIPTOR_ID_MISSING',
      `same-response descriptor for ${skill.name} requires its exact client skill ID`);
  }
  const rawId = Object.getOwnPropertyDescriptor(descriptor, 'id');
  if (!rawId || !Object.prototype.hasOwnProperty.call(rawId, 'value')
      || rawId.value !== descriptorId) {
    fail('R385_AVAILABILITY_DESCRIPTOR_ID_SNAPSHOT_MISMATCH',
      `normalized descriptor ID for ${skill.name} does not match its captured raw descriptor`);
  }
  const sameIdCount = skillRows.filter(row => isRecord(row) && row.id === descriptorId).length;
  if (sameIdCount !== 1) {
    fail('R385_AVAILABILITY_DESCRIPTOR_ID_AMBIGUOUS', `same-response descriptor ID ${descriptorId} is not unique`, {
      skillName: skill.name, descriptorId, sameIdCount
    });
  }
  return { actorId, normalized, descriptor, descriptorId, descriptorSourceFieldsPresent };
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
  if (typeof row.id !== 'string' || !row.id.trim()
      || row.name !== skillName
      || !isRecord(metadata)
      || metadata.schema !== currentViewerSkillDescriptorMetadata.METADATA_SCHEMA
      || !isRecord(metadata.rawDescriptor)
      || !Array.isArray(metadata.sourceFieldsPresent)
      || metadata.sourceFieldsPresent.some(field => typeof field !== 'string')
      || new Set(metadata.sourceFieldsPresent).size !== metadata.sourceFieldsPresent.length) {
    invalid('descriptorMetadata');
  }
  const identity = binding.identity;
  const identityMatches = String(identity.matchId ?? '') === String(normalized.match.matchId ?? '')
    && identity.lastLogId === normalized.stream.lastLogId
    && identity.turnNo === normalized.match.turnNo
    && String(identity.actorBattleKey ?? '') === String(normalized.turn.key ?? '')
    && String(identity.viewerUserId ?? '') === String(normalized.me.userId ?? '')
    && String(identity.viewerSide ?? '') === String(normalized.turn.side ?? '')
    && String(identity.pageUserId ?? '') === String(context.gameClientPageUserId ?? '')
    && identity.pageUserIdType === typeof context.gameClientPageUserId;
  if (!identityMatches) invalid('identity');
  const snapshot = metadata.rawDescriptor;
  for (const field of ['id', 'name']) {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(snapshot, field);
    } catch (_reflectionError) {
      invalid('rawDescriptor.' + field);
    }
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      invalid('rawDescriptor.' + field);
    }
    const expected = field === 'id' ? row.id : row.name;
    if (descriptor.value !== expected) invalid('rawDescriptor.' + field);
  }
  return {
    descriptor: snapshot,
    descriptorId: row.id,
    descriptorSourceFieldsPresent: metadata.sourceFieldsPresent
  };
}

function resolveResourceReadiness(descriptor, actor, skill, descriptorSourceFieldsPresent = []) {
  if (skill.ultimate) {
    return gate('not_applicable', 'native catalog replaces this gate with the captured 100/100 ultimate readiness preflight');
  }
  // R420's JSON-safe rawDescriptor deliberately omits JavaScript undefined
  // values, while its sourceFieldsPresent ledger retains their original own
  // field presence. Do not let an explicitly present-but-undefined cost become
  // indistinguishable from an absent field after snapshot serialization.
  if (!Array.isArray(descriptorSourceFieldsPresent)) {
    fail('R385_AVAILABILITY_DESCRIPTOR_SNAPSHOT_INVALID',
      `same-response descriptor source-field presence for ${skill.name} is invalid`);
  }
  for (const field of RESOURCE_COST_FIELDS) {
    if (descriptorSourceFieldsPresent.includes(field) && !own(descriptor, field)) {
      fail('R385_AVAILABILITY_NUMERIC_FIELD_INVALID',
        `me.skills resource cost.${field} was explicitly present but has no JSON-number data value`,
        { field, valueType: 'undefined' });
    }
  }
  for (const field of REQUIRE_FULL_FIELDS) {
    if (descriptorSourceFieldsPresent.includes(field) && !own(descriptor, field)) {
      fail('R385_AVAILABILITY_BOOLEAN_FIELD_INVALID',
        `me.skills full-resource requirement.${field} was explicitly present but has no boolean/0/1 data value`,
        { field, valueType: 'undefined' });
    }
  }
  // Capture both descriptor alias groups once. The R420 catalog path performs
  // its own full descriptor binding first, but this exported provider must also
  // remain safe when called directly: never invoke accessors or reread a raw
  // Proxy through ordinary [[Get]] property access.
  const costAliases = captureOwnDataAliasValues(descriptor, RESOURCE_COST_FIELDS);
  if (costAliases.status !== 'valid') {
    return gate('unknown',
      `${CURRENT_RESPONSE_EVIDENCE}; resource-cost descriptor fields require own JSON-number data properties`,
      `resource readiness for ${skill.name} is unresolved because ${costAliases.field || RESOURCE_COST_FIELDS.join('/')} is not a safe own data field (${costAliases.status})`);
  }
  const fullAliases = captureOwnDataAliasValues(descriptor, REQUIRE_FULL_FIELDS);
  if (fullAliases.status !== 'valid') {
    return gate('unknown',
      `${CURRENT_RESPONSE_EVIDENCE}; full-resource descriptor fields require own data properties`,
      `resource readiness for ${skill.name} is unresolved because ${fullAliases.field || REQUIRE_FULL_FIELDS.join('/')} is not a safe own data field (${fullAliases.status})`);
  }
  const cost = readNumericAlias(costAliases.values, RESOURCE_COST_FIELDS, 'me.skills resource cost');
  const full = readBooleanLikeAlias(fullAliases.values, REQUIRE_FULL_FIELDS, 'me.skills full-resource requirement');
  if (!cost.present || !full.present) {
    return gate('unknown', `${CURRENT_RESPONSE_EVIDENCE}; resource requirement fields must be explicit together`,
      `resource readiness for ${skill.name} is unresolved because ${!cost.present ? 'resource_cost/resCost' : 'requires_full_resource/full'} is absent`);
  }
  // R420 may normalize numeric strings for diagnostics; R385 requires the
  // original own data values to be JSON numbers before they can gate readiness.
  const nonJsonNumberCostFields = cost.fields.filter(field =>
    typeof costAliases.values[field] !== 'number');
  if (nonJsonNumberCostFields.length) {
    return gate('unknown',
      `${CURRENT_RESPONSE_EVIDENCE}; resource-cost descriptor fields require JSON-number wire types`,
      `resource readiness for ${skill.name} is unresolved because ${nonJsonNumberCostFields.join(', ')} is not a JSON-number field`);
  }
  const current = readNumericAlias(actor, RESOURCE_CURRENT_FIELDS, 'native actor advanced resource');
  const maximum = readNumericAlias(actor, RESOURCE_MAX_FIELDS, 'native actor advanced resource maximum');
  if (cost.value === 0 && full.value === false) {
    return gate('not_applicable', `${CURRENT_RESPONSE_EVIDENCE}; descriptor explicitly declares zero resource cost and no full-resource requirement`);
  }
  const sourceStates = isRecord(actor?.sourceFieldStates) ? actor.sourceFieldStates : null;
  const currentSourceState = sourceStates && own(sourceStates, 'advanced_resource')
    ? sourceStates.advanced_resource : null;
  const maximumSourceState = sourceStates && own(sourceStates, 'advanced_resource_max')
    ? sourceStates.advanced_resource_max : null;
  if (!['number_zero', 'number_positive'].includes(currentSourceState)) {
    return gate('unknown', `${CURRENT_RESPONSE_EVIDENCE}; actor resource must retain an explicit JSON-number source state`,
      `current advanced resource for ${skill.name} is absent or was normalized from a non-number wire value`);
  }
  if (maximum.present && !['number_zero', 'number_positive'].includes(maximumSourceState)) {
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
  const sourceField = Object.getOwnPropertyDescriptor(descriptor, 'cost');
  if (!sourceField || !Object.prototype.hasOwnProperty.call(sourceField, 'value')) {
    return gate('unknown',
      `${CURRENT_RESPONSE_EVIDENCE}; me.skills.cost must be an own JSON-number data field`,
      `token cost for ${skill.name} is unresolved because the same-response descriptor cost is absent or accessor-backed`);
  }
  const observedCost = sourceField.value;
  if (typeof observedCost !== 'number' || !Number.isSafeInteger(observedCost) || observedCost < 0) {
    return gate('unknown',
      `${CURRENT_RESPONSE_EVIDENCE}; me.skills.cost must be a nonnegative safe-integer JSON number`,
      `token cost for ${skill.name} is unresolved because the same-response descriptor cost is not a nonnegative safe-integer JSON number`);
  }
  if (!Number.isSafeInteger(skill.cost) || skill.cost < 0) {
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
    const mode = context.mode;
    if (typeof mode !== 'string' || !mode.trim()) {
      return gate('unknown', 'R188/R190 captured Judgment Bash mode/roster scope', 'Judgment Bash mode is absent from the decision context');
    }
    const sideCounts = new Map();
    for (const unit of roster) {
      if (!unit || unit.side == null) {
        return gate('unknown', 'R188/R190 captured Judgment Bash mode/roster scope', 'roster side identity is incomplete');
      }
      const key = String(unit.side);
      sideCounts.set(key, (sideCounts.get(key) || 0) + 1);
    }
    const counts = [...sideCounts.values()].sort((a, b) => a - b);
    const isSoloScope = mode === 'solo' && sideCounts.size === 2 && counts[0] === 1 && counts[1] === 1;
    const isTeamScope = ['team', '5v5'].includes(mode) && sideCounts.size === 2 && counts[0] === 5 && counts[1] === 5;
    if (isSoloScope || isTeamScope) {
      return gate('satisfied', `R188/R190 Judgment Bash mode and exact ${isSoloScope ? '1v1' : '5v5'} roster scope`);
    }
    return gate('blocked', 'R188/R190 Judgment Bash mode and roster scopes',
      `Judgment Bash is outside the captured solo/1v1 or team/5v5 mode-roster scopes (${mode}; roster ${counts.join('v')})`);
  }

  return gate('not_applicable', 'R384 captured/native skill-rule inventory declares no additional per-skill mode predicate for this skill');
}

function assessSkillAvailabilityR385({ roster, actor, skill, context = {}, currentViewerSkillDescriptor = null }) {
  const actorId = String(actor?.id ?? '');
  const skillName = String(skill?.name ?? '');
  if (!actorId || !skillName) fail('R385_AVAILABILITY_REQUEST_INVALID', 'availability request requires actor.id and skill.name');
  const decisionBinding = validateCallbackBinding(context, actorId, skillName);
  const { descriptor, descriptorId, normalized, descriptorSourceFieldsPresent } = resolveCurrentViewerDescriptor({
    roster, actor, skill, context, currentViewerSkillDescriptor
  });
  assertCanonicalSkillActivationGateInventory(skillName);

  // Cooldowns/charges on Oathshield are passive effect clocks, not per-skill
  // activation gates. No canonical active skill or rider defines these fields.
  // Likewise, the R244 page candidate logic does not consume descriptor.available.
  const stunIsPresent = actor.stunTurns != null;
  const stunIsValid = stunIsPresent && Number.isInteger(actor.stunTurns) && actor.stunTurns >= 0;

  const gates = {
    cooldown: gate('not_applicable', 'R441 canonical skill/rider rules: no active-skill cooldown predicate; passive Oathshield cooldown is modeled as an effect clock'),
    charges: gate('not_applicable', 'R441 canonical skill/rider rules: no per-skill charge system'),
    ultimateReadiness: gate('not_applicable', 'native catalog owns the captured 100/100 ultimate readiness preflight'),
    resourceReadiness: resolveResourceReadiness(descriptor, actor, skill, descriptorSourceFieldsPresent),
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

module.exports = Object.freeze({
  AVAILABILITY_GATES,
  assessSkillAvailabilityR385,
  createCurrentViewerAvailabilityEvidenceProviderR385
});
