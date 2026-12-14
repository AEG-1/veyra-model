'use strict';

const { sha256Hex } = __require('src/core/sha256.js');

const PROVIDER_ID = 'veyra.opponent_runtime_state_belief';
const PROVIDER_VERSION = '1.2.0';
const BELIEF_SCHEMA = 'veyra.opponent_runtime_state_belief.v1.2.0';
const FEATURE_SCHEMA = 'veyra.opponent_runtime_state_features.v1.2.0';
const SOURCE = 'pvp_battle_state.php';
const ENGINE_PROFILE_FIELDS = Object.freeze([
  'attackCore',
  'attackEquipment',
  'petAttackContribution',
  'defenseCore',
  'defenseEquipment',
  'petDefenseContribution',
  'petDefenseRaw'
]);
const AUXILIARY_PROFILE_FIELDS = Object.freeze(['petAttackRaw']);

const CURRENT_PROFILE_SOURCE_FIELDS = Object.freeze({
  attackCore: Object.freeze(['attack_core_effective']),
  attackEquipment: Object.freeze(['equipment_attack']),
  petAttackContribution: Object.freeze(['pet_attack_contribution']),
  defenseCore: Object.freeze(['defense_core_effective']),
  defenseEquipment: Object.freeze(['equipment_defense']),
  petDefenseContribution: Object.freeze(['pet_defense_contribution']),
  petDefenseRaw: Object.freeze(['pet_defense_raw_total'])
});

const PUBLIC_FIELDS = Object.freeze([
  { name: 'role', wire: 'role' },
  { name: 'hp', wire: 'hp' },
  { name: 'maxHP', wire: 'hpMax' },
  { name: 'alive', wire: 'alive' },
  { name: 'shield', wire: 'shield' },
  { name: 'tokens', wire: 'tokens' },
  { name: 'tokensMax', wire: 'tokensMax' },
  { name: 'class', wire: 'advancedClassName' },
  { name: 'classSlug', wire: 'advancedClassSlug' },
  { name: 'resourceName', wire: 'advancedResourceName' },
  { name: 'resource', wire: 'advancedResource' },
  { name: 'resourceMax', wire: 'advancedResourceMax' },
  { name: 'effects', wire: 'effects' }
]);

const PRIVATE_UNOBSERVED_DIMENSIONS = Object.freeze([
  'character.level',
  'character.baseStats',
  'equipment.itemLevel',
  'equipment.upgrades',
  'equipment.affixes',
  'equipment.setEffects',
  'pet.identity',
  'pet.level',
  'pet.traits',
  'pet.passives',
  'skills.inventory',
  'skills.ranks',
  'skills.passives',
  'skills.loadout',
  'cooldowns.private'
]);

const CHANNEL_SPECS = Object.freeze({
  actor: Object.freeze({
    attackCore: { path: ['actorCombatStats', 'attack', 'core', 'effective'], field: 'attack_core_effective' },
    attackEquipment: { path: ['actorCombatStats', 'attack', 'equipment', 'effective'], field: 'equipment_attack' },
    petAttackContribution: { path: ['actorCombatStats', 'attack', 'pet', 'contribution'], field: 'pet_attack_contribution' },
    petAttackRaw: { path: ['actorCombatStats', 'attack', 'pet', 'rawTotal'], field: 'pet_attack_raw_total' },
    defenseCore: { path: ['actorCombatStats', 'defense', 'coreEffective'], field: 'attacker_defense_core_effective' },
    defenseEquipment: { path: ['actorCombatStats', 'defense', 'equipmentEffective'], field: 'attacker_equipment_defense' },
    petDefenseRaw: { path: ['actorCombatStats', 'defense', 'petDefenseRawTotal'], field: 'attacker_pet_defense_raw_total' }
  }),
  target: Object.freeze({
    attackCore: { path: ['targetCombatStats', 'attack', 'coreEffective'], field: 'defender_attack_core_effective' },
    attackEquipment: { path: ['targetCombatStats', 'attack', 'equipmentEffective'], field: 'defender_equipment_attack' },
    petAttackRaw: { path: ['targetCombatStats', 'attack', 'petAttackRawTotal'], field: 'defender_pet_attack_raw_total' },
    defenseCore: { path: ['targetCombatStats', 'defense', 'core', 'effective'], field: 'defense_core_effective' },
    defenseEquipment: { path: ['targetCombatStats', 'defense', 'equipment', 'effective'], field: 'equipment_defense' },
    petDefenseContribution: { path: ['targetCombatStats', 'defense', 'pet', 'contribution'], field: 'pet_defense_contribution' },
    petDefenseRaw: { path: ['targetCombatStats', 'defense', 'pet', 'rawTotal'], field: 'pet_defense_raw_total' }
  })
});

const CONFIG_DESCRIPTOR = Object.freeze({
  providerId: PROVIDER_ID,
  providerVersion: PROVIDER_VERSION,
  source: SOURCE,
  currentRosterScope: 'same_response_public_roster_fields_only',
  exchangeScope: 'exact_actor_or_target_formula_snapshot_this_exchange_only',
  persistentProfilePromotion: 'forbidden_without_same_actor_current_profile_or_explicit_state_rule',
  worldLikelihoods: 'uncalibrated_not_assigned',
  engineProfileFields: ENGINE_PROFILE_FIELDS,
  auxiliaryProfileFields: AUXILIARY_PROFILE_FIELDS,
  privateUnobservedDimensions: PRIVATE_UNOBSERVED_DIMENSIONS,
  currentProfileSourceFields: CURRENT_PROFILE_SOURCE_FIELDS,
  eventCursorBindingSource: 'r541_validated_event_cursor_binding',
  decisionTimeCutoff: 'strictly_before_exclusive_turn_action_event_cursor',
  currentActorSkillInventorySource: 'r244_normalized_me_skills_same_response_actor_bound',
  opponentSkillInventory: 'private_not_observed'
});

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, stableValue(value[key])]));
  }
  return value;
}

function stableJson(value) {
  return JSON.stringify(stableValue(value));
}

function sha256(value) {
  return sha256Hex(typeof value === 'string' ? value : stableJson(value));
}

function ownField(record, key) {
  if (!isRecord(record)) return { present: false, status: 'malformed_parent' };
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(record, key);
  } catch (_error) {
    return { present: true, status: 'reflection_error' };
  }
  if (!descriptor) return { present: false, status: 'absent' };
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    return { present: true, status: 'accessor' };
  }
  return { present: true, value: descriptor.value, status: 'present' };
}

function readPath(root, path) {
  let current = root;
  for (const segment of path) {
    const next = ownField(current, segment);
    if (!next.present) return { present: false, status: next.status };
    if (next.status !== 'present') return { present: true, status: next.status };
    current = next.value;
  }
  return { present: true, value: current, status: 'present' };
}

function classifyValue(value) {
  if (value === undefined) return 'explicit_undefined';
  if (value === null) return 'explicit_null';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 'malformed_non_finite_number';
    if (value === 0) return 'observed_numeric_zero';
    if (value > 0) return 'observed_numeric_positive';
    return 'observed_numeric_negative';
  }
  if (typeof value === 'boolean') return value ? 'observed_boolean_true' : 'observed_boolean_false';
  if (typeof value === 'string') return value.trim() ? 'malformed_numeric_string_or_text' : 'malformed_empty_string';
  return 'malformed_non_scalar';
}

function strictProfileNumber(read) {
  if (!read.present) return { knownness: read.status, value: null };
  if (read.status !== 'present') return { knownness: 'malformed_' + read.status, value: null };
  const knownness = classifyValue(read.value);
  if (knownness === 'observed_numeric_zero' || knownness === 'observed_numeric_positive') {
    return { knownness, value: read.value };
  }
  return { knownness, value: null };
}

function safePublicValue(fieldName, value) {
  if (fieldName !== 'effects') {
    if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return value;
    return undefined;
  }
  if (!Array.isArray(value)) return undefined;
  const rows = [];
  for (const row of value) {
    if (!isRecord(row)) continue;
    const projected = {};
    for (const key of ['key', 'kind', 'label', 'turns', 'value']) {
      const member = ownField(row, key);
      if (!member.present || member.status !== 'present') continue;
      const scalar = member.value;
      if (scalar === null || ['string', 'number', 'boolean'].includes(typeof scalar)) {
        projected[key] = scalar;
      }
    }
    if (Object.keys(projected).length) rows.push(projected);
  }
  return rows;
}

function projectCurrentPublicState(unit) {
  const fields = ownField(unit, 'fields');
  const source = fields.present && fields.status === 'present' && isRecord(fields.value)
    ? fields.value : {};
  const projected = {};
  for (const spec of PUBLIC_FIELDS) {
    let sourceField = spec.wire;
    let read = ownField(source, sourceField);
    if (spec.name === 'class' && (!read.present || read.value == null || read.value === '')) {
      sourceField = 'role';
      read = ownField(source, sourceField);
    }
    const knownness = !read.present ? read.status
      : read.status !== 'present' ? 'malformed_' + read.status
        : classifyValue(read.value);
    const value = read.present && read.status === 'present'
      ? safePublicValue(spec.name, read.value) : undefined;
    projected[spec.name] = {
      value: value === undefined ? null : value,
      knownness: value === undefined && knownness.startsWith('observed_')
        ? 'malformed_public_value' : knownness,
      evidenceClass: 'observed_context',
      temporalScope: 'current_same_response_roster',
      sourcePath: 'teams.' + unit.side + '.players_by_num.' + unit.slot + '.' + sourceField
    };
  }
  return projected;
}

function requireDigest(value, label) {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/i.test(value)) {
    throw new TypeError(label + ' must be a 64-character SHA-256 hex digest');
  }
  return value.toLowerCase();
}

function normalizeDecisionCursor(cursor, expectedTurnNo) {
  if (!isRecord(cursor)) throw new TypeError('decisionCursor is required');
  const turnNo = ownField(cursor, 'turnNo');
  const actionIndex = ownField(cursor, 'actionIndex');
  const eventOrder = ownField(cursor, 'eventOrder');
  if (!turnNo.present || turnNo.status !== 'present'
      || !Number.isSafeInteger(turnNo.value) || turnNo.value < 0
      || !actionIndex.present || actionIndex.status !== 'present'
      || !(actionIndex.value === null || (Number.isSafeInteger(actionIndex.value) && actionIndex.value >= 0))
      || !eventOrder.present || eventOrder.status !== 'present'
      || !(eventOrder.value === null || (Number.isSafeInteger(eventOrder.value) && eventOrder.value >= 0))) {
    throw new TypeError('decisionCursor must explicitly provide safe turnNo and nullable actionIndex/eventOrder values');
  }
  if (turnNo.value !== expectedTurnNo) {
    throw new TypeError('decisionCursor.turnNo must match the same-response roster/log turn');
  }
  return { turnNo: turnNo.value, actionIndex: actionIndex.value, eventOrder: eventOrder.value };
}

function validateObservationBatch(batch, matchId) {
  if (!isRecord(batch) || batch.schemaVersion !== '1.2.0'
      || batch.source !== SOURCE
      || String(batch.matchId) !== String(matchId)
      || !Number.isSafeInteger(batch.turnNo) || batch.turnNo < 0
      || !Number.isSafeInteger(batch.lastLogId) || batch.lastLogId < 0
      || !Array.isArray(batch.rosterState) || !Array.isArray(batch.attackObservations)
      || !isRecord(batch.cursor)) {
    throw new TypeError('observationBatch must be an exact R246 state-response observation');
  }
  const sinceLogId = batch.cursor.sinceLogId;
  const lastLogId = batch.cursor.lastLogId;
  if (lastLogId !== batch.lastLogId
      || !(sinceLogId === null || (Number.isSafeInteger(sinceLogId) && sinceLogId >= 0))
      || typeof batch.cursor.status !== 'string') {
    throw new TypeError('observationBatch cursor must retain its exact response watermark and since_log_id');
  }
  return {
    sinceLogId,
    lastLogId,
    status: batch.cursor.status,
    contiguous: batch.cursor.status === 'contiguous_response_batch_only'
  };
}

function profileChannelsForObservation(observation, role) {
  const specs = CHANNEL_SPECS[role];
  const channels = {};
  const profileValues = {};
  for (const field of [...ENGINE_PROFILE_FIELDS, ...AUXILIARY_PROFILE_FIELDS]) {
    const spec = specs[field];
    if (!spec) {
      channels[field] = { value: null, knownness: 'not_projected_for_exchange_role' };
      continue;
    }
    const read = readPath(observation, spec.path);
    const normalized = strictProfileNumber(read);
    channels[field] = {
      value: normalized.value,
      knownness: normalized.knownness,
      evidenceClass: 'observed_context',
      temporalScope: 'this_exchange_only',
      sourcePath: 'new_logs[id=' + observation.logId + '].details.formula.' + spec.field
    };
    if (normalized.value !== null) profileValues[field] = normalized.value;
  }
  return { channels, profileValues };
}

function projectTypedExchangeFields(source) {
  const projected = {};
  if (!isRecord(source)) return projected;
  for (const [field, value] of Object.entries(source)) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      projected[field] = {
        value,
        knownness: value === 0 ? 'observed_numeric_zero' : 'observed_numeric',
        temporalScope: 'this_exchange_only'
      };
    } else if (typeof value === 'boolean') {
      projected[field] = {
        value,
        knownness: value ? 'observed_boolean_true' : 'observed_boolean_false',
        temporalScope: 'this_exchange_only'
      };
    }
  }
  return projected;
}

function makeExchangeObservation(observation, role, unitRef, decisionBinding = null) {
  const profile = profileChannelsForObservation(observation, role);
  const skill = ownField(observation, 'skill');
  const skillRecord = skill.present && skill.status === 'present' && isRecord(skill.value)
    ? skill.value : {};
  const skillName = ownField(skillRecord, 'name');
  const logId = observation.logId;
  const evidenceRef = 'live-response:' + observation.matchId + ':log:' + logId;
  const safeEvidence = {
    matchId: observation.matchId,
    logId,
    unitRef,
    role,
    source: SOURCE,
    sourcePath: 'new_logs[id=' + logId + '].details.formula',
    channels: profile.channels,
    resolution: projectTypedExchangeFields(observation.resolution),
    exchange: projectTypedExchangeFields(observation.exchange),
    skillName: skillName.present && skillName.status === 'present'
      && typeof skillName.value === 'string' ? skillName.value : null
  };
  return {
    matchId: observation.matchId,
    logId,
    unitRef,
    role,
    observationKind: 'attack_exchange_formula_snapshot',
    temporalScope: 'this_exchange_only',
    currentStatsPromotion: 'forbidden_without_newer_observation_or_explicit_state_rule',
    evidenceClass: 'observed_context',
    evidenceRef,
    evidenceSha256: sha256(safeEvidence),
    skillName: safeEvidence.skillName,
    channels: profile.channels,
    profileValues: profile.profileValues,
    exchangeResolution: safeEvidence.resolution,
    exchangeContext: safeEvidence.exchange,
    decisionEligibility: {
      eligibleAtDecision: Boolean(decisionBinding && decisionBinding.strictlyBeforeDecision),
      reason: decisionBinding ? decisionBinding.eligibilityReason : 'no_validated_event_cursor_binding',
      eventCursor: decisionBinding ? decisionBinding.eventCursor : null,
      evidenceRef: decisionBinding ? decisionBinding.evidenceRef : null,
      evidenceSha256: decisionBinding ? decisionBinding.evidenceSha256 : null
    }
  };
}

function unitStructuralIdentity(unit, observationBatch, matchId) {
  const sideRead = ownField(unit, 'side');
  const slotRead = ownField(unit, 'slot');
  const keyRead = ownField(unit, 'unitKey');
  const matchRead = ownField(unit, 'matchId');
  const turnRead = ownField(unit, 'turnNo');
  const logRead = ownField(unit, 'observedAtLogId');
  const sourceRead = ownField(unit, 'source');
  const kindRead = ownField(unit, 'observationKind');
  if (!sideRead.present || sideRead.status !== 'present'
      || !['ally', 'enemy'].includes(sideRead.value)
      || !slotRead.present || slotRead.status !== 'present'
      || typeof slotRead.value !== 'string' || !slotRead.value.trim()
      || !keyRead.present || keyRead.status !== 'present'
      || typeof keyRead.value !== 'string' || !keyRead.value.trim()
      || !matchRead.present || matchRead.status !== 'present'
      || String(matchRead.value) !== String(matchId)
      || !turnRead.present || turnRead.status !== 'present'
      || turnRead.value !== observationBatch.turnNo
      || !logRead.present || logRead.status !== 'present'
      || logRead.value !== observationBatch.lastLogId
      || !sourceRead.present || sourceRead.value !== SOURCE
      || !kindRead.present || kindRead.value !== 'current_roster_display_snapshot') {
    throw new TypeError('R246 roster rows require exact same-response match, cursor, turn, source, side, slot and unitKey bindings');
  }
  return {
    side: sideRead.value,
    slot: slotRead.value,
    unitKey: keyRead.value,
    ref: sideRead.value + ':' + slotRead.value
  };
}

function currentStatFieldPresence(unit) {
  const read = ownField(unit, 'combatStatFieldsPresent');
  if (!read.present || read.status !== 'present' || !Array.isArray(read.value)) return [];
  return read.value.filter(value => typeof value === 'string');
}

function makeCurrentPrivateProfile(unit, unitRef, matchId, observationBatch) {
  const sourceValues = ownField(unit, 'combatStatValues');
  const sourceStates = ownField(unit, 'combatStatFieldStates');
  const values = sourceValues.present && sourceValues.status === 'present' && isRecord(sourceValues.value)
    ? sourceValues.value : {};
  const states = sourceStates.present && sourceStates.status === 'present' && isRecord(sourceStates.value)
    ? sourceStates.value : {};
  const channels = {};
  const profileValues = {};
  for (const field of ENGINE_PROFILE_FIELDS) {
    const candidates = CURRENT_PROFILE_SOURCE_FIELDS[field] || [];
    const present = candidates.filter(candidate => Object.prototype.hasOwnProperty.call(values, candidate));
    if (present.length === 0) {
      channels[field] = {
        value: null,
        knownness: 'not_observed_as_current_profile',
        evidenceClass: 'unknown',
        temporalScope: 'current_decision_state'
      };
      continue;
    }
    if (present.length !== 1) {
      channels[field] = {
        value: null,
        knownness: 'ambiguous_multiple_current_source_fields',
        evidenceClass: 'unknown',
        temporalScope: 'current_same_response_roster'
      };
      continue;
    }
    const sourceField = present[0];
    const normalized = strictProfileNumber({ present: true, status: 'present', value: values[sourceField] });
    const sourceState = Object.prototype.hasOwnProperty.call(states, sourceField)
      ? states[sourceField] : classifyValue(values[sourceField]);
    const known = normalized.value !== null;
    channels[field] = {
      value: normalized.value,
      knownness: normalized.knownness,
      sourceFieldState: sourceState,
      evidenceClass: known ? 'observed_context' : 'unknown',
      temporalScope: 'current_same_response_roster',
      sourcePath: 'teams.' + unit.side + '.players_by_num.' + unit.slot + '.' + sourceField,
      matchId: String(matchId),
      observedAtLogId: observationBatch.lastLogId,
      turnNo: observationBatch.turnNo
    };
    if (known) profileValues[field] = normalized.value;
  }
  const missingEngineFields = ENGINE_PROFILE_FIELDS.filter(field =>
    !Object.prototype.hasOwnProperty.call(profileValues, field));
  const hasCurrentValues = Object.keys(profileValues).length > 0;
  const revision = hasCurrentValues ? sha256({
    matchId: String(matchId),
    unitRef,
    turnNo: observationBatch.turnNo,
    observedAtLogId: observationBatch.lastLogId,
    channels
  }) : null;
  return {
    status: !hasCurrentValues ? 'not_established_by_current_roster'
      : missingEngineFields.length ? 'partial_same_response_profile' : 'complete_same_response_profile',
    channels,
    profileValues,
    missingEngineFields,
    loadoutRevision: {
      value: null,
      knownness: 'not_exposed_in_current_source_contract'
    },
    profileEvidenceRevision: revision,
    profileEvidenceRevisionMeaning: revision
      ? 'hash_of_same_response_profile_values_not_a_loadout_revision'
      : 'no_current_profile_revision_exchange_evidence_is_separate'
  };
}

function makeUnknownAlternative(unitRef, currentProfile) {
  return {
    id: 'current-source-profile',
    unitRef,
    kind: currentProfile.missingEngineFields && currentProfile.missingEngineFields.length === 0
      ? 'observed_current_profile'
      : currentProfile.profileValues && Object.keys(currentProfile.profileValues).length
        ? 'current_profile_with_unknown_channels' : 'unknown_current_profile',
    evidenceClass: currentProfile.profileValues && Object.keys(currentProfile.profileValues).length
      ? 'observed_context' : 'unknown',
    assumption: null,
    profileValues: { ...(currentProfile.profileValues || {}) },
    missingEngineFields: currentProfile.missingEngineFields
      ? currentProfile.missingEngineFields.slice() : ENGINE_PROFILE_FIELDS.slice(),
    simulatable: Boolean(currentProfile.missingEngineFields && currentProfile.missingEngineFields.length === 0),
    probability: null,
    probabilityStatus: 'uncalibrated_not_assigned',
    evidenceRefs: currentProfile.profileEvidenceRevision ? ['current-roster:' + unitRef] : []
  };
}

function makeCarryForwardAlternative(unitRef, currentProfile, latest, cursorContiguous) {
  const values = { ...(currentProfile.profileValues || {}) };
  for (const [field, value] of Object.entries(latest.profileValues)) {
    if (!Object.prototype.hasOwnProperty.call(values, field)) values[field] = value;
  }
  const missing = ENGINE_PROFILE_FIELDS.filter(field => !Object.prototype.hasOwnProperty.call(values, field));
  return {
    id: 'conditional-carry-forward-log-' + latest.logId,
    unitRef,
    kind: 'conditional_latest_exchange_profile',
    evidenceClass: 'simulator_assumption',
    assumption: 'The latest event proven to precede this exclusive decision cursor supplies only fields not already present in the same-response current profile. The event values remain exchange-scoped; carry-forward is a conditional simulation world, not an observed persistent profile or loadout revision.',
    temporalScope: 'conditional_from_prior_exchange_to_decision_cursor',
    sourceTemporalScope: 'this_exchange_only',
    responseBatchContiguous: cursorContiguous,
    decisionCursor: latest.decisionEligibility.eventCursor,
    profileValues: values,
    missingEngineFields: missing,
    simulatable: missing.length === 0 && cursorContiguous,
    probability: null,
    probabilityStatus: 'uncalibrated_not_assigned',
    evidenceRefs: [latest.evidenceRef],
    profileEvidenceRevision: sha256({
      unitRef,
      logId: latest.logId,
      profileValues: values,
      channels: latest.channels,
      decisionCursor: latest.decisionEligibility.eventCursor
    })
  };
}

function compareDecisionCursors(left, right) {
  if (left.turnNo !== right.turnNo) return left.turnNo < right.turnNo ? -1 : 1;
  if (left.actionIndex === null || right.actionIndex === null) return null;
  if (left.actionIndex !== right.actionIndex) return left.actionIndex < right.actionIndex ? -1 : 1;
  if (left.eventOrder === null || right.eventOrder === null) return null;
  if (left.eventOrder !== right.eventOrder) return left.eventOrder < right.eventOrder ? -1 : 1;
  return 0;
}

function normalizeEventCursorBindings(bindings, observationBatch, matchId, decisionCursor) {
  if (!Array.isArray(bindings)) throw new TypeError('eventCursorBindings must be an array');
  const observationsById = new Map(observationBatch.attackObservations.map(row => [row.logId, row]));
  const byLogId = new Map();
  for (const binding of bindings) {
    if (!isRecord(binding)
        || binding.source !== 'r541_validated_event_cursor_binding'
        || String(binding.matchId) !== String(matchId)
        || !Number.isSafeInteger(binding.logId) || binding.logId < 1
        || !Number.isSafeInteger(binding.turnNo) || binding.turnNo < 0
        || !(binding.actionIndex === null || (Number.isSafeInteger(binding.actionIndex) && binding.actionIndex >= 0))
        || !(binding.eventOrder === null || (Number.isSafeInteger(binding.eventOrder) && binding.eventOrder >= 0))
        || typeof binding.actorUnitKey !== 'string' || !binding.actorUnitKey.trim()
        || !['ally', 'enemy'].includes(binding.actorSide)
        || typeof binding.targetUnitKey !== 'string' || !binding.targetUnitKey.trim()
        || !['ally', 'enemy'].includes(binding.targetSide)
        || typeof binding.evidenceRef !== 'string' || !binding.evidenceRef.trim()
        || typeof binding.evidenceSha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(binding.evidenceSha256)) {
      throw new TypeError('event cursor binding requires a versioned R541 source, same-match event identity, cursor and evidence digest');
    }
    if (binding.turnNo > observationBatch.turnNo) {
      throw new TypeError('event cursor binding cannot point beyond the same-response state turn');
    }
    const observation = observationsById.get(binding.logId);
    if (!observation || observation.actor.unitKey !== binding.actorUnitKey
        || observation.actor.side !== binding.actorSide
        || observation.target.unitKey !== binding.targetUnitKey
        || observation.target.side !== binding.targetSide) {
      throw new TypeError('event cursor binding must match the exact R246 actor/target identity for its log');
    }
    if (byLogId.has(binding.logId)) {
      throw new TypeError('event cursor bindings must have unique log IDs');
    }
    const eventCursor = {
      turnNo: binding.turnNo,
      actionIndex: binding.actionIndex,
      eventOrder: binding.eventOrder
    };
    const evidenceCore = {
      source: binding.source,
      matchId: String(matchId),
      logId: binding.logId,
      actorUnitKey: binding.actorUnitKey,
      actorSide: binding.actorSide,
      targetUnitKey: binding.targetUnitKey,
      targetSide: binding.targetSide,
      eventCursor
    };
    if (sha256(evidenceCore) !== binding.evidenceSha256.toLowerCase()
        || binding.evidenceRef !== 'live-response:' + String(matchId) + ':log:' + binding.logId) {
      throw new TypeError('event cursor binding evidence reference/digest does not match its event identity and cursor');
    }
    const order = compareDecisionCursors(eventCursor, decisionCursor);
    byLogId.set(binding.logId, {
      source: binding.source,
      evidenceRef: binding.evidenceRef,
      evidenceSha256: binding.evidenceSha256.toLowerCase(),
      eventCursor,
      strictlyBeforeDecision: order !== null && order < 0,
      eligibilityReason: order === null ? 'event_order_unknown_or_ambiguous'
        : order < 0 ? 'validated_prior_to_exclusive_decision_cursor'
          : order === 0 ? 'same_as_exclusive_decision_cursor' : 'after_exclusive_decision_cursor'
    });
  }
  return byLogId;
}

function normalizeCurrentActorSkillInventory(observation, {
  matchId,
  turnNo,
  lastLogId,
  actorUnitKey,
  actorSide
}) {
  if (observation == null) {
    return {
      status: 'not_supplied_to_belief_provider',
      knownness: 'unknown',
      evidenceClass: 'unknown',
      source: null,
      sourcePath: null,
      inventoryRevision: null,
      skills: []
    };
  }
  if (!isRecord(observation)
      || observation.source !== 'r244_normalized_me_skills'
      || String(observation.matchId) !== String(matchId)
      || observation.turnNo !== turnNo
      || observation.lastLogId !== lastLogId
      || observation.actorUnitKey !== actorUnitKey
      || observation.actorSide !== actorSide
      || !Array.isArray(observation.skills)) {
    throw new TypeError('controlled actor skill inventory must bind the same R244 response, match, turn, log watermark, actor and side');
  }
  const skills = observation.skills.map((skill, index) => {
    if (!isRecord(skill)) {
      throw new TypeError('normalized controlled actor skill[' + index + '] must be an object');
    }
    const readText = field => {
      const read = ownField(skill, field);
      if (!read.present || read.status !== 'present'
          || typeof read.value !== 'string' || !read.value.trim()) {
        throw new TypeError('normalized controlled actor skill[' + index + '].' + field + ' must be nonempty text');
      }
      return read.value;
    };
    const readBoolean = field => {
      const read = ownField(skill, field);
      if (!read.present || read.status !== 'present' || typeof read.value !== 'boolean') {
        throw new TypeError('normalized controlled actor skill[' + index + '].' + field + ' must be boolean');
      }
      return read.value;
    };
    const readNumber = (field, fallbackField, presentField) => {
      const sourcePresent = ownField(skill.sourceFieldsPresent, presentField);
      const fallback = readBoolean(fallbackField);
      const value = ownField(skill, field);
      if (!sourcePresent.present || sourcePresent.status !== 'present'
          || typeof sourcePresent.value !== 'boolean') {
        throw new TypeError('normalized controlled actor skill[' + index + '].sourceFieldsPresent.' + presentField + ' must be boolean');
      }
      if (!sourcePresent.value || fallback) {
        return {
          value: null,
          knownness: fallback ? 'normalized_fallback_not_source_value' : 'source_field_absent'
        };
      }
      if (!value.present || value.status !== 'present'
          || typeof value.value !== 'number' || !Number.isFinite(value.value) || value.value < 0) {
        return { value: null, knownness: 'malformed_normalized_number' };
      }
      return { value: value.value, knownness: value.value === 0 ? 'observed_numeric_zero' : 'observed_numeric' };
    };
    const id = readText('id');
    const name = readText('name');
    const targetType = readText('targetType');
    const panel = readText('panel');
    const sourceFields = ownField(skill, 'sourceFieldsPresent');
    if (!sourceFields.present || sourceFields.status !== 'present' || !isRecord(sourceFields.value)) {
      throw new TypeError('normalized controlled actor skill[' + index + '].sourceFieldsPresent is required');
    }
    const requiresFullResourcePresent = ownField(sourceFields.value, 'requires_full_resource');
    const requiresFullResource = ownField(skill, 'requiresFullResource');
    const advancedSkillPresent = ownField(sourceFields.value, 'advanced_skill_id');
    const advancedSkillId = ownField(skill, 'advancedSkillId');
    const isAdvanced = ownField(skill, 'isAdvanced');
    if (!requiresFullResourcePresent.present || requiresFullResourcePresent.status !== 'present'
        || typeof requiresFullResourcePresent.value !== 'boolean'
        || !advancedSkillPresent.present || advancedSkillPresent.status !== 'present'
        || typeof advancedSkillPresent.value !== 'boolean'
        || !isAdvanced.present || isAdvanced.status !== 'present' || typeof isAdvanced.value !== 'boolean') {
      throw new TypeError('normalized controlled actor skill optional-field knownness flags are malformed');
    }
    const advancedSkillValue = advancedSkillPresent.value && advancedSkillId.present
        && advancedSkillId.status === 'present' && typeof advancedSkillId.value === 'number'
        && Number.isFinite(advancedSkillId.value)
      ? advancedSkillId.value : null;
    const sourceFieldsPresent = {};
    for (const field of ['id', 'name', 'target', 'cost', 'resource_cost',
      'requires_full_resource', 'advanced_skill_id']) {
      const read = ownField(sourceFields.value, field);
      sourceFieldsPresent[field] = read.present && read.status === 'present'
        && typeof read.value === 'boolean' ? read.value : false;
    }
    return {
      index,
      id,
      name,
      targetType,
      panel,
      tokenCost: readNumber('tokenCost', 'tokenCostFallbackApplied', 'cost'),
      resourceCost: readNumber('resourceCost', 'resourceCostFallbackApplied', 'resource_cost'),
      requiresFullResource: requiresFullResourcePresent.value
        ? (requiresFullResource.present && requiresFullResource.status === 'present'
            && typeof requiresFullResource.value === 'boolean'
          ? { value: requiresFullResource.value, knownness: 'observed_boolean' }
          : { value: null, knownness: 'malformed_normalized_boolean' })
        : { value: null, knownness: 'source_field_absent' },
      advancedSkillId: {
        value: advancedSkillValue,
        knownness: advancedSkillValue === null
          ? advancedSkillPresent.value ? 'malformed_or_missing_normalized_value' : 'source_field_absent'
          : 'observed_numeric'
      },
      isAdvanced: { value: isAdvanced.value, knownness: 'derived_from_current_skill_identity' },
      sourceFieldsPresent
    };
  });
  const safeEnvelope = {
    source: observation.source,
    matchId: String(matchId),
    turnNo,
    lastLogId,
    actorUnitKey,
    actorSide,
    skills
  };
  return {
    status: skills.length === 0 ? 'observed_empty' : 'observed_nonempty',
    knownness: skills.length === 0 ? 'observed_empty' : 'observed_inventory',
    evidenceClass: 'observed_context',
    source: 'pvp_battle_state.php',
    sourcePath: 'me.skills',
    temporalScope: 'current_same_response_actor_inventory',
    matchId: String(matchId),
    turnNo,
    observedAtLogId: lastLogId,
    actorRef: actorSide + ':' + actorUnitKey,
    inventoryRevision: sha256(safeEnvelope),
    skills
  };
}

function buildActorRuntimeState({
  unit,
  identity,
  actorRole,
  matchId,
  observationBatch,
  batchCursor,
  rosterByKey,
  decisionBindings
}) {
  const publicState = projectCurrentPublicState(unit);
  const currentPrivateProfile = makeCurrentPrivateProfile(unit, identity.ref, matchId, observationBatch);
  const directCombatStatFieldsPresent = currentStatFieldPresence(unit);
  const observations = [];
  const unmatchedObservationRefs = [];
  for (const observation of observationBatch.attackObservations) {
    if (!isRecord(observation)
        || String(observation.matchId) !== String(matchId)
        || !Number.isSafeInteger(observation.logId) || observation.logId < 1
        || observation.logId > batchCursor.lastLogId
        || observation.logId <= (batchCursor.sinceLogId ?? -1)
        || observation.temporalScope !== 'this_exchange_only'
        || observation.currentStatsPromotion !== 'forbidden_without_newer_observation_or_explicit_state_rule') {
      continue;
    }
    const actor = observation.actor;
    const target = observation.target;
    const actorIdentity = isRecord(actor)
      ? rosterByKey.get(String(actor.side) + '|' + String(actor.unitKey)) : null;
    const targetIdentity = isRecord(target)
      ? rosterByKey.get(String(target.side) + '|' + String(target.unitKey)) : null;
    if (String(actor?.side) === identity.side && String(actor?.unitKey) === identity.unitKey) {
      if (!actorIdentity || actorIdentity.identity.ref !== identity.ref) {
        unmatchedObservationRefs.push('live-response:' + matchId + ':log:' + observation.logId);
      } else {
        observations.push(makeExchangeObservation(observation, 'actor', identity.ref,
          decisionBindings.get(observation.logId) || null));
      }
    }
    if (String(target?.side) === identity.side && String(target?.unitKey) === identity.unitKey) {
      if (!targetIdentity || targetIdentity.identity.ref !== identity.ref) {
        unmatchedObservationRefs.push('live-response:' + matchId + ':log:' + observation.logId);
      } else {
        observations.push(makeExchangeObservation(observation, 'target', identity.ref,
          decisionBindings.get(observation.logId) || null));
      }
    }
  }
  observations.sort((a, b) => a.logId - b.logId || a.role.localeCompare(b.role));
  const eligible = observations.filter(row => row.decisionEligibility.eligibleAtDecision);
  const latestEligible = eligible.length ? eligible[eligible.length - 1] : null;
  const latentAlternatives = [makeUnknownAlternative(identity.ref, currentPrivateProfile)];
  if (latestEligible && currentPrivateProfile.missingEngineFields.length > 0) {
    latentAlternatives.push(makeCarryForwardAlternative(
      identity.ref, currentPrivateProfile, latestEligible, batchCursor.contiguous));
  }
  const evidenceRefs = observations.map(row => row.evidenceRef);
  if (currentPrivateProfile.profileEvidenceRevision) evidenceRefs.push('current-roster:' + identity.ref);
  const profileEvidenceRevision = sha256({
    matchId,
    unitRef: identity.ref,
    currentPrivateProfile: currentPrivateProfile.channels,
    exchangeObservations: observations.map(row => ({
      logId: row.logId,
      role: row.role,
      decisionEligibility: row.decisionEligibility,
      evidenceSha256: row.evidenceSha256
    }))
  });
  return {
    ref: identity.ref,
    actorRole,
    side: identity.side,
    slot: identity.slot,
    actorSkillInventory: actorRole === 'opponent'
      ? {
        status: 'not_observed_private_opponent_inventory',
        knownness: 'unknown',
        evidenceClass: 'unknown',
        sourcePath: null,
        inventoryRevision: null,
        skills: []
      }
      : {
        status: 'not_supplied_to_belief_provider',
        knownness: 'unknown',
        evidenceClass: 'unknown',
        sourcePath: null,
        inventoryRevision: null,
        skills: []
      },
    publicState,
    currentPrivateProfile: {
      ...currentPrivateProfile,
      profileEvidenceRevision: currentPrivateProfile.profileEvidenceRevision || profileEvidenceRevision,
      profileEvidenceRevisionMeaning: currentPrivateProfile.profileEvidenceRevision
        ? currentPrivateProfile.profileEvidenceRevisionMeaning
        : 'hash_of_exchange_evidence_not_a_loadout_revision'
    },
    directCombatStatFieldsPresent,
    unobservedPrivateDimensions: PRIVATE_UNOBSERVED_DIMENSIONS.map(path => ({
      path,
      value: null,
      knownness: 'not_exposed_in_current_source_contract',
      evidenceClass: 'unknown'
    })),
    exchangeObservations: observations,
    decisionTimeExchangeObservations: eligible,
    latentAlternatives,
    evidenceRefs: [...new Set(evidenceRefs)].sort(),
    unmatchedObservationRefs: [...new Set(unmatchedObservationRefs)].sort()
  };
}

function productAlternatives(opponents, maxWorlds, worldContext) {
  let theoreticalCount = 1;
  for (const opponent of opponents) {
    theoreticalCount *= opponent.latentAlternatives.length;
    if (!Number.isSafeInteger(theoreticalCount)) {
      theoreticalCount = Number.MAX_SAFE_INTEGER;
      break;
    }
  }
  if (theoreticalCount > maxWorlds) {
    return {
      theoreticalCount,
      worlds: [],
      complete: false,
      status: 'incomplete_product_not_enumerated',
      omittedCount: theoreticalCount
    };
  }
  const worlds = [];
  const selected = [];
  function visit(index) {
    if (index === opponents.length) {
      const alternatives = selected.map((alternative, i) => ({
        unitRef: opponents[i].ref,
        alternativeId: alternative.id,
        kind: alternative.kind,
        evidenceClass: alternative.evidenceClass
      }));
      const controlledActorProfile = {
        unitRef: worldContext.controlledActorProfile.unitRef,
        status: worldContext.controlledActorProfile.status,
        profileValues: { ...worldContext.controlledActorProfile.profileValues },
        channels: Object.fromEntries(Object.entries(worldContext.controlledActorProfile.channels)
          .map(([field, channel]) => [field, { ...channel }])),
        missingEngineFields: worldContext.controlledActorProfile.missingEngineFields.slice(),
        loadoutRevision: { ...worldContext.controlledActorProfile.loadoutRevision },
        profileEvidenceRevision: worldContext.controlledActorProfile.profileEvidenceRevision,
        profileEvidenceRevisionMeaning: worldContext.controlledActorProfile.profileEvidenceRevisionMeaning
      };
      const controlledActorSkillInventory = {
        ...worldContext.controlledActorSkillInventory,
        skills: worldContext.controlledActorSkillInventory.skills.map(skill => ({
          ...skill,
          tokenCost: { ...skill.tokenCost },
          resourceCost: { ...skill.resourceCost },
          requiresFullResource: { ...skill.requiresFullResource },
          advancedSkillId: { ...skill.advancedSkillId },
          isAdvanced: { ...skill.isAdvanced },
          sourceFieldsPresent: { ...skill.sourceFieldsPresent }
        }))
      };
      const actorProfiles = {
        [controlledActorProfile.unitRef]: { ...controlledActorProfile.profileValues }
      };
      const assumptions = [];
      const evidenceRefs = [];
      let simulatable = controlledActorProfile.missingEngineFields.length === 0;
      for (let i = 0; i < selected.length; i += 1) {
        const alternative = selected[i];
        actorProfiles[opponents[i].ref] = { ...alternative.profileValues };
        if (alternative.assumption) assumptions.push({
          unitRef: opponents[i].ref,
          alternativeId: alternative.id,
          text: alternative.assumption
        });
        evidenceRefs.push(...alternative.evidenceRefs);
        if (!alternative.simulatable) simulatable = false;
      }
      const identity = {
        provider: worldContext.provider,
        matchId: worldContext.matchId,
        decisionCursor: worldContext.decisionCursor,
        decisionCursorSha256: worldContext.decisionCursorSha256,
        controlledActorRef: worldContext.controlledActorRef,
        controlledActorProfileEvidenceRevision: worldContext.controlledActorProfileEvidenceRevision,
        controlledActorProfile,
        controlledActorSkillInventory,
        sourceEvidenceSha256: worldContext.sourceEvidenceSha256,
        alternatives,
        actorProfiles
      };
      worlds.push({
        id: 'opponent-world:' + sha256(identity).slice(0, 20),
        provider: { ...worldContext.provider },
        matchId: worldContext.matchId,
        decisionCursor: { ...worldContext.decisionCursor },
        decisionCursorSha256: worldContext.decisionCursorSha256,
        controlledActorRef: worldContext.controlledActorRef,
        controlledActorProfileEvidenceRevision: worldContext.controlledActorProfileEvidenceRevision,
        controlledActorProfile,
        controlledActorSkillInventory,
        sourceEvidenceSha256: worldContext.sourceEvidenceSha256,
        alternatives,
        actorProfiles,
        assumptions,
        evidenceRefs: [...new Set(evidenceRefs)].sort(),
        simulatable,
        probability: null,
        probabilityStatus: 'uncalibrated_not_assigned'
      });
      return;
    }
    for (const alternative of opponents[index].latentAlternatives) {
      selected.push(alternative);
      visit(index + 1);
      selected.pop();
    }
  }
  visit(0);
  return {
    theoreticalCount,
    worlds,
    complete: worlds.length === theoreticalCount,
    status: 'complete_enumeration',
    omittedCount: 0
  };
}

function buildOpponentRuntimeStateBelief({
  matchId,
  decisionCursor,
  currentViewerBinding,
  observationBatch,
  eventCursorBindings = [],
  providerSourceSha256,
  maxWorlds = 256
} = {}) {
  if (!(typeof matchId === 'string' || (typeof matchId === 'number' && Number.isSafeInteger(matchId)))
      || String(matchId).trim() === '' || Number(matchId) < 1) {
    throw new TypeError('matchId must be a positive same-match identity');
  }
  requireDigest(providerSourceSha256, 'providerSourceSha256');
  if (!Number.isSafeInteger(maxWorlds) || maxWorlds < 1 || maxWorlds > 256) {
    throw new RangeError('maxWorlds must be an integer in [1,256]');
  }
  const batchCursor = validateObservationBatch(observationBatch, matchId);
  const cursor = normalizeDecisionCursor(decisionCursor, observationBatch.turnNo);
  const decisionBindings = normalizeEventCursorBindings(
    eventCursorBindings, observationBatch, matchId, cursor);

  if (!isRecord(currentViewerBinding)
      || currentViewerBinding.currentViewerTurnVerified !== true
      || currentViewerBinding.source !== 'r244_same_response_turn_binding') {
    throw new TypeError('currentViewerBinding must carry the R244 same-response turn-owner binding');
  }
  const viewerKey = currentViewerBinding.unitKey;
  const viewerSide = currentViewerBinding.side;
  if (typeof viewerKey !== 'string' || !viewerKey.trim()
      || !['ally', 'enemy'].includes(viewerSide)) {
    throw new TypeError('currentViewerBinding requires its same-response unitKey and side');
  }

  const rosterByKey = new Map();
  const refs = new Set();
  const rosterUnits = observationBatch.rosterState.map((unit, index) => {
    const identity = unitStructuralIdentity(unit, observationBatch, matchId);
    if (rosterByKey.has(identity.side + '|' + identity.unitKey) || refs.has(identity.ref)) {
      throw new TypeError('R246 roster must have unique side/unitKey and structural slot identities');
    }
    rosterByKey.set(identity.side + '|' + identity.unitKey, { unit, identity });
    refs.add(identity.ref);
    return { unit, identity };
  });
  const viewer = rosterByKey.get(viewerSide + '|' + viewerKey);
  if (!viewer || viewer.identity.side !== viewerSide) {
    throw new TypeError('currentViewerBinding must resolve to an actor in the same-response roster');
  }
  const perspectiveRef = viewer.identity.ref;
  const actorSkillInventoryObservation = currentViewerBinding.skillInventoryObservation;
  const actorSkillInventory = normalizeCurrentActorSkillInventory(
    actorSkillInventoryObservation,
    {
      matchId,
      turnNo: observationBatch.turnNo,
      lastLogId: observationBatch.lastLogId,
      actorUnitKey: viewerKey,
      actorSide: viewerSide
    });
  const controlledActor = buildActorRuntimeState({
    unit: viewer.unit,
    identity: viewer.identity,
    actorRole: 'controlled_actor',
    matchId,
    observationBatch,
    batchCursor,
    rosterByKey,
    decisionBindings
  });
  controlledActor.actorSkillInventory = actorSkillInventory;
  const opponents = rosterUnits
    .filter(row => row.identity.side !== viewerSide)
    .sort((a, b) => a.identity.slot.localeCompare(b.identity.slot))
    .map(({ unit, identity }) => buildActorRuntimeState({
      unit,
      identity,
      actorRole: 'opponent',
      matchId,
      observationBatch,
      batchCursor,
      rosterByKey,
      decisionBindings
    }));

  const providerIdentity = {
    id: PROVIDER_ID,
    version: PROVIDER_VERSION,
    configSha256: sha256(CONFIG_DESCRIPTOR),
    sourceSha256: requireDigest(providerSourceSha256, 'providerSourceSha256')
  };
  const evidenceProjection = {
    source: SOURCE,
    matchId: String(matchId),
    turnNo: observationBatch.turnNo,
    decisionCursor: cursor,
    responseCursor: batchCursor,
    controlledActor: {
      ref: controlledActor.ref,
      profileEvidenceRevision: controlledActor.currentPrivateProfile.profileEvidenceRevision,
      actorSkillInventoryRevision: actorSkillInventory.inventoryRevision,
      actorSkillInventoryStatus: actorSkillInventory.status,
      exchangeObservations: controlledActor.exchangeObservations.map(row => ({
        logId: row.logId,
        role: row.role,
        decisionEligibility: row.decisionEligibility,
        evidenceSha256: row.evidenceSha256
      }))
    },
    rosterState: rosterUnits.map(({ unit, identity }) => ({
      ref: identity.ref,
      side: identity.side,
      slot: identity.slot,
      fields: PUBLIC_FIELDS.map(spec => {
        const read = ownField(unit.fields, spec.wire);
        return {
          name: spec.name,
          knownness: !read.present ? read.status
            : read.status === 'present' ? classifyValue(read.value) : read.status
        };
      })
    })),
    opponents: opponents.map(unit => ({
      ref: unit.ref,
      profileEvidenceRevision: unit.currentPrivateProfile.profileEvidenceRevision,
      exchangeObservations: unit.exchangeObservations.map(row => ({
        logId: row.logId,
        role: row.role,
        decisionEligibility: row.decisionEligibility,
        evidenceSha256: row.evidenceSha256
      }))
    })),
    eventCursorBindings: [...decisionBindings.entries()].map(([logId, binding]) => ({
      logId,
      eventCursor: binding.eventCursor,
      strictlyBeforeDecision: binding.strictlyBeforeDecision,
      evidenceSha256: binding.evidenceSha256
    }))
  };
  const evidenceSha256 = sha256(evidenceProjection);
  const decisionCursorSha256 = sha256(cursor);
  const worldCoverage = productAlternatives(opponents, maxWorlds, {
    provider: providerIdentity,
    matchId: String(matchId),
    decisionCursor: cursor,
    decisionCursorSha256,
    controlledActorRef: controlledActor.ref,
    controlledActorProfileEvidenceRevision: controlledActor.currentPrivateProfile.profileEvidenceRevision,
    controlledActorProfile: {
      unitRef: controlledActor.ref,
      status: controlledActor.currentPrivateProfile.status,
      profileValues: controlledActor.currentPrivateProfile.profileValues,
      channels: controlledActor.currentPrivateProfile.channels,
      missingEngineFields: controlledActor.currentPrivateProfile.missingEngineFields,
      loadoutRevision: controlledActor.currentPrivateProfile.loadoutRevision,
      profileEvidenceRevision: controlledActor.currentPrivateProfile.profileEvidenceRevision,
      profileEvidenceRevisionMeaning: controlledActor.currentPrivateProfile.profileEvidenceRevisionMeaning
    },
    controlledActorSkillInventory: actorSkillInventory,
    sourceEvidenceSha256: evidenceSha256
  });
  const evidenceRefs = [...new Set([controlledActor, ...opponents]
    .flatMap(unit => unit.evidenceRefs))].sort();

  return {
    schema: BELIEF_SCHEMA,
    provider: { ...providerIdentity },
    matchId: String(matchId),
    perspective: {
      actorRef: perspectiveRef,
      side: viewerSide,
      binding: 'r244_same_response_turn_owner'
    },
    controlledActor,
    decisionCursor: cursor,
    decisionCursorSha256,
    sourceEvidence: {
      source: SOURCE,
      responseRef: 'live-response:' + String(matchId) + ':logs:'
        + (batchCursor.sinceLogId == null ? 'unassessed' : batchCursor.sinceLogId)
        + '-' + batchCursor.lastLogId,
      responseCursor: batchCursor,
      evidenceClass: 'observed_context',
      sha256: evidenceSha256,
      evidenceRefs
    },
    coverage: {
      opponentCount: opponents.length,
      responseBatchContiguous: batchCursor.contiguous,
      responseBatchStatus: batchCursor.status,
      observedExchangeCount: [controlledActor, ...opponents]
        .reduce((sum, unit) => sum + unit.exchangeObservations.length, 0),
      decisionEligibleExchangeCount: [controlledActor, ...opponents]
        .reduce((sum, unit) => sum + unit.decisionTimeExchangeObservations.length, 0),
      opponentsWithExchangeStats: opponents.filter(unit => unit.exchangeObservations.length > 0).length,
      opponentsWithDecisionTimeExchangeStats: opponents
        .filter(unit => unit.decisionTimeExchangeObservations.length > 0).length,
      currentPrivateProfilesEstablished: [controlledActor, ...opponents]
        .filter(unit => Object.values(unit.currentPrivateProfile.channels)
          .some(channel => channel.value !== null)).length,
      privateProfileRevisionKnown: false,
      unobservedPrivateDimensionsPerOpponent: PRIVATE_UNOBSERVED_DIMENSIONS.length,
      worldCount: worldCoverage.worlds.length,
      theoreticalWorldCount: worldCoverage.theoreticalCount,
      worldsComplete: worldCoverage.complete,
      worldEnumerationStatus: worldCoverage.status,
      worldsOmitted: worldCoverage.omittedCount
    },
    opponents,
    worlds: worldCoverage.worlds,
    worldCoverage: {
      status: worldCoverage.status,
      completeEnumeration: worldCoverage.complete,
      generatedCount: worldCoverage.worlds.length,
      theoreticalCount: worldCoverage.theoreticalCount,
      omittedCount: worldCoverage.omittedCount,
      likelihoodsAssigned: false
    },
    authority: {
      opponentPrivateInventoryFetched: false,
      teammatePrivateInventoryFetched: false,
      publicWprSchemaModified: false,
      liveActionPermissionChanged: false
    }
  };
}

function projectOpponentRuntimeStateFeatures(belief) {
  if (!isRecord(belief) || belief.schema !== BELIEF_SCHEMA
      || !isRecord(belief.provider) || !isRecord(belief.decisionCursor)
      || !isRecord(belief.controlledActor) || !Array.isArray(belief.opponents)) {
    throw new TypeError('a versioned opponent runtime-state belief is required');
  }
  const features = [];
  const actorRows = [
    { actor: belief.controlledActor, actorRole: 'controlled_actor' },
    ...belief.opponents.map(actor => ({ actor, actorRole: 'opponent' }))
  ];
  for (const { actor, actorRole } of actorRows) {
    for (const [field, item] of Object.entries(actor.publicState || {})) {
      features.push({
        actorRef: actor.ref,
        actorRole,
        field: 'public.' + field,
        value: item.value,
        knownness: item.knownness,
        evidenceClass: item.evidenceClass,
        temporalScope: item.temporalScope,
        sourcePath: item.sourcePath
      });
    }
    if (actorRole === 'controlled_actor') {
      const inventory = actor.actorSkillInventory || {
        status: 'not_supplied_to_belief_provider',
        knownness: 'unknown',
        skills: []
      };
      features.push({
        actorRef: actor.ref,
        actorRole,
        field: 'skill_inventory.status',
        value: inventory.status,
        knownness: inventory.knownness,
        evidenceClass: inventory.evidenceClass || 'unknown',
        temporalScope: inventory.temporalScope || 'current_same_response_actor_inventory',
        sourcePath: inventory.sourcePath || null,
        inventoryRevision: inventory.inventoryRevision || null
      });
      for (const skill of inventory.skills || []) {
        for (const [field, item] of Object.entries({
          id: { value: skill.id, knownness: 'observed_text' },
          name: { value: skill.name, knownness: 'observed_text' },
          targetType: { value: skill.targetType, knownness: 'observed_text' },
          panel: { value: skill.panel, knownness: 'observed_text' },
          tokenCost: skill.tokenCost,
          resourceCost: skill.resourceCost,
          requiresFullResource: skill.requiresFullResource,
          advancedSkillId: skill.advancedSkillId,
          isAdvanced: skill.isAdvanced
        })) {
          features.push({
            actorRef: actor.ref,
            actorRole,
            field: 'actor_skill.' + skill.index + '.' + field,
            value: item.value,
            knownness: item.knownness,
            evidenceClass: inventory.evidenceClass || 'observed_context',
            temporalScope: 'current_same_response_actor_inventory',
            sourcePath: inventory.sourcePath || 'me.skills',
            inventoryRevision: inventory.inventoryRevision || null
          });
        }
      }
    } else {
      features.push({
        actorRef: actor.ref,
        actorRole,
        field: 'private_skill_inventory.status',
        value: null,
        knownness: 'not_observed_private_opponent_inventory',
        evidenceClass: 'unknown',
        temporalScope: 'current_decision_state'
      });
    }
    for (const [field, item] of Object.entries(actor.currentPrivateProfile?.channels || {})) {
      features.push({
        actorRef: actor.ref,
        actorRole,
        field: 'private.' + field,
        value: item.value,
        knownness: item.knownness,
        evidenceClass: item.evidenceClass || (item.value === null ? 'unknown' : 'observed_context'),
        temporalScope: item.temporalScope || 'current_decision_state',
        sourcePath: item.sourcePath || null
      });
    }
    // Formula snapshots remain in the evidence ledger, but only a validated
    // event-to-decision cursor binding can admit them to this decision's features.
    for (const exchange of actor.decisionTimeExchangeObservations || []) {
      for (const [field, item] of Object.entries(exchange.channels || {})) {
        features.push({
          actorRef: actor.ref,
          actorRole,
          field: 'exchange.' + field,
          value: item.value,
          knownness: item.knownness,
          evidenceClass: 'observed_context',
          temporalScope: 'this_exchange_only',
          eventCursor: exchange.decisionEligibility.eventCursor,
          evidenceRef: exchange.evidenceRef,
          evidenceSha256: exchange.evidenceSha256
        });
      }
    }
    for (const exchange of actor.decisionTimeExchangeObservations || []) {
      for (const [field, item] of Object.entries(exchange.exchangeResolution || {})) {
        features.push({
          actorRef: actor.ref,
          actorRole,
          field: 'exchange_resolution.' + field,
          value: item.value,
          knownness: item.knownness,
          evidenceClass: 'observed_context',
          temporalScope: 'this_exchange_only',
          eventCursor: exchange.decisionEligibility.eventCursor,
          evidenceRef: exchange.evidenceRef,
          evidenceSha256: exchange.evidenceSha256
        });
      }
      for (const [field, item] of Object.entries(exchange.exchangeContext || {})) {
        features.push({
          actorRef: actor.ref,
          actorRole,
          field: 'exchange_context.' + field,
          value: item.value,
          knownness: item.knownness,
          evidenceClass: 'observed_context',
          temporalScope: 'this_exchange_only',
          eventCursor: exchange.decisionEligibility.eventCursor,
          evidenceRef: exchange.evidenceRef,
          evidenceSha256: exchange.evidenceSha256
        });
      }
    }
    for (const alternative of actor.latentAlternatives || []) {
      features.push({
        actorRef: actor.ref,
        actorRole,
        field: 'latent_profile.' + alternative.id,
        value: null,
        knownness: alternative.kind === 'conditional_latest_exchange_profile'
          ? 'conditional_hypothesis'
          : alternative.missingEngineFields?.length ? 'partial_current_profile_with_unknowns' : 'unknown',
        evidenceClass: alternative.evidenceClass,
        temporalScope: alternative.temporalScope || 'current_profile_unresolved',
        evidenceRefs: alternative.evidenceRefs,
        profileValues: alternative.profileValues,
        missingEngineFields: alternative.missingEngineFields,
        probability: null,
        probabilityStatus: 'uncalibrated_not_assigned'
      });
    }
  }
  return {
    schema: FEATURE_SCHEMA,
    provider: { ...belief.provider },
    matchId: belief.matchId,
    decisionCursor: { ...belief.decisionCursor },
    decisionCursorSha256: belief.decisionCursorSha256,
    sourceEvidence: { ...belief.sourceEvidence },
    coverage: { ...belief.coverage },
    features,
    likelihoodsAssigned: false
  };
}

module.exports = {
  PROVIDER_ID,
  PROVIDER_VERSION,
  BELIEF_SCHEMA,
  FEATURE_SCHEMA,
  ENGINE_PROFILE_FIELDS,
  PRIVATE_UNOBSERVED_DIMENSIONS,
  buildOpponentRuntimeStateBelief,
  projectOpponentRuntimeStateFeatures,
  hashOpponentRuntimeStateValue: sha256
};
