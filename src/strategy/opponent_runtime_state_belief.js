'use strict';

const { sha256Hex } = __require('src/core/sha256.js');

const PROVIDER_ID = 'veyra.opponent_runtime_state_belief';
const PROVIDER_VERSION = '1.8.0';
const BELIEF_SCHEMA = 'veyra.opponent_runtime_state_belief.v1.8.0';
const FEATURE_SCHEMA = 'veyra.opponent_runtime_state_features.v1.4.0';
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
const DIRECT_COMBAT_STAT_FIELDS = Object.freeze([
  'attack_core', 'attack_core_base', 'attack_core_effective',
  'equipment_attack', 'equipment_attack_base',
  'defense_core', 'defense_core_base', 'defense_core_effective',
  'equipment_defense', 'equipment_defense_base',
  'pet_attack', 'pet_attack_raw_total', 'pet_attack_contribution',
  'pet_defense', 'pet_defense_raw_total', 'pet_defense_contribution'
]);
const CURRENT_STATUS_FIELDS = Object.freeze(['poisonTurns', 'poisoned', 'bleedStacks', 'bleedTurns']);
const R173_ENGINE_STATE_SCHEMA = 'veyra.opponent_runtime_state.r173_engine_roster_projection.v2';
const R173_SIMULATION_VERSION = 'r421_rampage_howl_captured_modifier_variants_v1';
const R173_REQUIRED_ENGINE_STATE_FIELDS = Object.freeze([
  'id', 'side', 'class', 'maxHP', 'hp', 'alive', 'shield', 'resource', 'resourceMax',
  'chaosMarks', 'attackCore', 'attackEquipment', 'petAttackContribution',
  'defenseCore', 'defenseEquipment', 'petDefenseContribution', 'petDefenseRaw',
  'bleedStacks', 'bleedTurns', 'burnTurns', 'stunTurns',
  'burnDamagePenaltyActive', 'burnActionPending', 'witchHuntEnabled', 'partyArmorPenSkipNextOwnerEnd',
  'chaosRecoveryTurns', 'witchMarks', 'miracleThreadHealCut', 'oathShieldCooldown',
  'manaShieldTurns', 'reviveShieldAmount', 'reviveShieldTurns',
  'partyArmorPenTurns', 'partyArmorPenBuff', 'armorPenBuff',
  'critChance', 'critMultiplier', 'retaliationCritChance', 'retaliationCritMultiplier', 'evadeChance',
  'tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource',
  'meteorQueue', 'blackSkyRainQueue', 'chaosRecoveryChains', 'frostfireEffects',
  'targetMarks', 'aegisProtections',
  'oathShieldLayer', 'manaShieldLayer', 'divineBarrierLayer', 'runicMomentumLayer',
  'runeboundSlashLayer', 'coGrantShieldBundle', 'radiantGuardShieldLayer',
  'sacredOathShieldLayer', 'radiantGuardSacredOathBundle',
  'tokens', 'tokensMax'
]);
const R173_CONDITIONAL_ENGINE_STATE_FIELDS = Object.freeze([
  'chaosRecoveryRate', 'miracleThreadUsed', 'partyArmorPenApplierId'
]);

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
  directCombatStatFields: DIRECT_COMBAT_STAT_FIELDS,
  currentStatusFields: CURRENT_STATUS_FIELDS,
  statusObservationScope: 'own_data_same_response_roster_only_no_getters',
  engineStateProjectionSchema: R173_ENGINE_STATE_SCHEMA,
  engineSimulationVersion: R173_SIMULATION_VERSION,
  r173RequiredEngineStateFields: R173_REQUIRED_ENGINE_STATE_FIELDS,
  r173ConditionalEngineStateFields: R173_CONDITIONAL_ENGINE_STATE_FIELDS,
  privateUnobservedDimensions: PRIVATE_UNOBSERVED_DIMENSIONS,
  currentProfileSourceFields: CURRENT_PROFILE_SOURCE_FIELDS,
  eventDecisionChronology: 'unavailable_without_source_authenticated_per_event_cursor_producer',
  decisionTimeCutoff: 'same_response_roster_and_authorized_viewer_skills_only_until_event_cursor_producer_exists',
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

const R558_DECISION_POINT_SCHEMA = 'veyra.strategic_move.decision_point_identity.r558.v1';

function validateDecisionPointIdentity(identity, currentViewerBinding, decisionCursor) {
  if (identity == null) return null;
  if (!isRecord(identity)
      || Object.keys(identity).sort().join('|') !== [
        'schema', 'actorId', 'side', 'decisionCursor', 'rootStateSha256',
        'candidateSetSha256', 'candidateCount'
      ].sort().join('|')
      || identity.schema !== R558_DECISION_POINT_SCHEMA
      || typeof identity.actorId !== 'string' || !identity.actorId.trim()
      || identity.actorId !== currentViewerBinding.actorId
      || identity.side !== currentViewerBinding.side
      || !isRecord(identity.decisionCursor)
      || Object.keys(identity.decisionCursor).sort().join('|') !== 'actionIndex|eventOrder|turnNo'
      || !Number.isSafeInteger(identity.decisionCursor.turnNo) || identity.decisionCursor.turnNo < 0
      || !Number.isSafeInteger(identity.decisionCursor.actionIndex) || identity.decisionCursor.actionIndex < 0
      || !Number.isSafeInteger(identity.decisionCursor.eventOrder) || identity.decisionCursor.eventOrder < 0
      || identity.decisionCursor.turnNo !== decisionCursor.turnNo
      || identity.decisionCursor.actionIndex !== decisionCursor.actionIndex
      || identity.decisionCursor.eventOrder !== decisionCursor.eventOrder
      || typeof identity.rootStateSha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(identity.rootStateSha256)
      || typeof identity.candidateSetSha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(identity.candidateSetSha256)
      || !Number.isSafeInteger(identity.candidateCount) || identity.candidateCount < 1 || identity.candidateCount > 512) {
    throw new TypeError('decisionPointIdentity must be the exact R558 actor/side/root/candidate/cursor identity for this belief');
  }
  return {
    schema: identity.schema,
    actorId: identity.actorId,
    side: identity.side,
    decisionCursor: {
      turnNo: identity.decisionCursor.turnNo,
      actionIndex: identity.decisionCursor.actionIndex,
      eventOrder: identity.decisionCursor.eventOrder
    },
    rootStateSha256: identity.rootStateSha256.toLowerCase(),
    candidateSetSha256: identity.candidateSetSha256.toLowerCase(),
    candidateCount: identity.candidateCount
  };
}

function validateObservationBatch(batch, matchId) {
  if (!isRecord(batch) || batch.schemaVersion !== '1.3.0'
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

function makeExchangeObservation(observation, role, unitRef) {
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
      eligibleAtDecision: false,
      reason: 'source_authenticated_per_event_cursor_producer_unavailable',
      eventCursor: null,
      evidenceRef: null,
      evidenceSha256: null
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

function makeDirectCombatStatObservations(unit, identity, matchId, observationBatch) {
  const valuesRead = ownField(unit, 'combatStatValues');
  const statesRead = ownField(unit, 'combatStatFieldStates');
  const values = valuesRead.present && valuesRead.status === 'present' && isRecord(valuesRead.value)
    ? valuesRead.value : {};
  const states = statesRead.present && statesRead.status === 'present' && isRecord(statesRead.value)
    ? statesRead.value : {};
  const fieldsPresent = new Set(currentStatFieldPresence(unit));
  return DIRECT_COMBAT_STAT_FIELDS.map(field => {
    const listedPresent = fieldsPresent.has(field);
    const valuePresent = Object.prototype.hasOwnProperty.call(values, field);
    let normalized = { value: null, knownness: 'source_field_absent' };
    let presenceKnownness = 'source_field_absent';
    if (listedPresent && valuePresent) {
      normalized = strictProfileNumber({ present: true, status: 'present', value: values[field] });
      presenceKnownness = 'source_field_present';
    } else if (listedPresent) {
      normalized = { value: null, knownness: 'adapter_presence_without_value' };
      presenceKnownness = 'adapter_presence_without_value';
    } else if (valuePresent) {
      normalized = { value: null, knownness: 'adapter_value_without_presence' };
      presenceKnownness = 'adapter_value_without_presence';
    }
    const sourceFieldState = Object.prototype.hasOwnProperty.call(states, field)
      && typeof states[field] === 'string'
      ? states[field] : valuePresent ? classifyValue(values[field]) : 'absent';
    const known = normalized.value !== null;
    return {
      field,
      value: normalized.value,
      knownness: normalized.knownness,
      presenceKnownness,
      sourceFieldState,
      evidenceClass: known ? 'observed_context' : 'unknown',
      temporalScope: 'current_same_response_roster',
      sourcePath: 'teams.' + identity.side + '.players_by_num.' + identity.slot + '.' + field,
      matchId: String(matchId),
      turnNo: observationBatch.turnNo,
      observedAtLogId: observationBatch.lastLogId
    };
  });
}

function makeCurrentStatusObservations(unit, identity, matchId, observationBatch) {
  const valuesRead = ownField(unit, 'statusFieldValues');
  const statesRead = ownField(unit, 'statusFieldStates');
  const presentRead = ownField(unit, 'statusFieldsPresent');
  const values = valuesRead.present && valuesRead.status === 'present' && isRecord(valuesRead.value)
    ? valuesRead.value : {};
  const states = statesRead.present && statesRead.status === 'present' && isRecord(statesRead.value)
    ? statesRead.value : {};
  const present = presentRead.present && presentRead.status === 'present' && Array.isArray(presentRead.value)
    ? new Set(presentRead.value.filter(field => typeof field === 'string')) : new Set();

  return CURRENT_STATUS_FIELDS.map(field => {
    const stateRead = ownField(states, field);
    const valueRead = ownField(values, field);
    const adapterState = stateRead.present && stateRead.status === 'present'
      && typeof stateRead.value === 'string' ? stateRead.value : 'adapter_status_state_missing';
    let value = null;
    let knownness = adapterState;
    if (adapterState === 'absent' || adapterState === 'inherited'
        || adapterState === 'accessor' || adapterState === 'reflection_error') {
      knownness = adapterState === 'absent' ? 'source_field_absent'
        : adapterState === 'inherited' ? 'inherited_source_field'
          : adapterState === 'accessor' ? 'accessor_source_field' : 'source_field_reflection_error';
    } else if (!valueRead.present) {
      knownness = present.has(field) ? 'adapter_presence_without_own_value' : 'adapter_status_value_missing';
    } else if (valueRead.status !== 'present') {
      knownness = 'malformed_' + valueRead.status;
    } else {
      value = valueRead.value;
      if (field === 'poisoned') {
        knownness = typeof value === 'boolean'
          ? (value ? 'observed_boolean_true' : 'observed_boolean_false')
          : value === null ? 'explicit_null'
            : value === undefined ? 'explicit_undefined' : 'malformed_expected_boolean';
      } else if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
        knownness = value === 0 ? 'observed_numeric_zero' : 'observed_numeric_positive';
      } else {
        knownness = value === null ? 'explicit_null'
          : value === undefined ? 'explicit_undefined'
            : typeof value === 'number' && Number.isFinite(value)
              ? 'malformed_numeric_not_nonnegative_safe_integer'
              : 'malformed_expected_nonnegative_safe_integer';
      }
    }
    const valid = field === 'poisoned'
      ? knownness === 'observed_boolean_true' || knownness === 'observed_boolean_false'
      : knownness === 'observed_numeric_zero' || knownness === 'observed_numeric_positive';
    const evidenceRef = 'live-response:' + String(matchId) + ':roster:' + identity.side + ':' + identity.slot + ':status:' + field;
    const evidence = {
      field,
      value: valid ? value : null,
      knownness,
      adapterState,
      evidenceClass: valid ? 'observed_context' : 'unknown',
      temporalScope: 'current_same_response_roster',
      sourcePath: 'teams.' + identity.side + '.players_by_num.' + identity.slot + '.' + field,
      matchId: String(matchId),
      turnNo: observationBatch.turnNo,
      observedAtLogId: observationBatch.lastLogId,
      evidenceRef
    };
    return { ...evidence, evidenceSha256: sha256(evidence) };
  });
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
  const profileComplete = Boolean(currentProfile.missingEngineFields
    && currentProfile.missingEngineFields.length === 0);
  return {
    id: 'current-source-profile',
    unitRef,
    kind: profileComplete ? 'observed_current_profile'
      : currentProfile.profileValues && Object.keys(currentProfile.profileValues).length
        ? 'current_profile_with_unknown_channels' : 'unknown_current_profile',
    evidenceClass: currentProfile.profileValues && Object.keys(currentProfile.profileValues).length
      ? 'observed_context' : 'unknown',
    assumption: null,
    profileValues: { ...(currentProfile.profileValues || {}) },
    missingEngineFields: currentProfile.missingEngineFields
      ? currentProfile.missingEngineFields.slice() : ENGINE_PROFILE_FIELDS.slice(),
    profileComplete,
    // Profile operands alone are not a complete R173 combatant, roster or decision root.
    simulatable: false,
    simulatableReason: 'complete_r173_engine_roster_and_source_authenticated_decision_point_required',
    probability: null,
    probabilityStatus: 'uncalibrated_not_assigned',
    evidenceRefs: currentProfile.profileEvidenceRevision ? ['current-roster:' + unitRef] : []
  };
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
    evidenceRef: 'live-response:' + String(matchId) + ':me.skills@last_log_id:' + lastLogId,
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
  rosterByKey
}) {
  const publicState = projectCurrentPublicState(unit);
  const currentPrivateProfile = makeCurrentPrivateProfile(unit, identity.ref, matchId, observationBatch);
  const directCombatStatFieldsPresent = currentStatFieldPresence(unit);
  const directCombatStatObservations = makeDirectCombatStatObservations(
    unit, identity, matchId, observationBatch);
  const currentStatusObservations = makeCurrentStatusObservations(
    unit, identity, matchId, observationBatch);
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
        observations.push(makeExchangeObservation(observation, 'actor', identity.ref));
      }
    }
    if (String(target?.side) === identity.side && String(target?.unitKey) === identity.unitKey) {
      if (!targetIdentity || targetIdentity.identity.ref !== identity.ref) {
        unmatchedObservationRefs.push('live-response:' + matchId + ':log:' + observation.logId);
      } else {
        observations.push(makeExchangeObservation(observation, 'target', identity.ref));
      }
    }
  }
  observations.sort((a, b) => a.logId - b.logId || a.role.localeCompare(b.role));
  // R246 log IDs and response watermarks do not authenticate the exclusive
  // action/event cursor. Keep formula snapshots historical-only.
  const eligible = [];
  const latentAlternatives = [makeUnknownAlternative(identity.ref, currentPrivateProfile)];
  const evidenceRefs = observations.map(row => row.evidenceRef);
  for (const statusObservation of currentStatusObservations) {
    evidenceRefs.push(statusObservation.evidenceRef);
  }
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
    directCombatStatObservations,
    currentStatusObservations,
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

const R173_PUBLIC_FIELD_BINDINGS = Object.freeze({
  class: 'class',
  maxHP: 'maxHP',
  hp: 'hp',
  alive: 'alive',
  shield: 'shield',
  resource: 'resource',
  resourceMax: 'resourceMax',
  tokens: 'tokens',
  tokensMax: 'tokensMax'
});
const R173_PROFILE_FIELD_BINDINGS = Object.freeze({
  attackCore: 'attackCore',
  attackEquipment: 'attackEquipment',
  petAttackContribution: 'petAttackContribution',
  defenseCore: 'defenseCore',
  defenseEquipment: 'defenseEquipment',
  petDefenseContribution: 'petDefenseContribution',
  petDefenseRaw: 'petDefenseRaw'
});
const R173_STATUS_FIELD_BINDINGS = Object.freeze({
  poisonTurns: 'poisonTurns',
  poisoned: 'poisoned',
  bleedStacks: 'bleedStacks',
  bleedTurns: 'bleedTurns'
});

function buildR173EngineRosterProjection(worldContext, opponents, selectedAlternatives) {
  function projectActor(actor, profileValues, role) {
    const partialState = {};
    const fieldProvenance = {};
    const knownness = {};
    const missingFields = [];
    const conditionalMissingFields = [];
    const markKnown = (field, value, details) => {
      partialState[field] = value;
      fieldProvenance[field] = details;
      knownness[field] = details.knownness;
    };
    const markMissing = (field, state) => {
      missingFields.push(field);
      knownness[field] = state || 'not_observed_in_current_source_contract';
    };

    const id = 'game-client:' + actor.side + ':' + encodeURIComponent(actor.slot);
    markKnown('id', id, {
      knownness: 'derived_same_response_native_slot_identity',
      evidenceClass: 'observed_context',
      temporalScope: 'current_same_response_roster',
      sourcePath: 'R246 roster side + slot'
    });
    markKnown('side', actor.side, {
      knownness: 'observed_same_response_roster_side',
      evidenceClass: 'observed_context',
      temporalScope: 'current_same_response_roster',
      sourcePath: 'R246 roster.side'
    });
    const slotNumber = /^\d+$/.test(String(actor.slot)) ? Number(actor.slot) : null;
    if (Number.isSafeInteger(slotNumber) && slotNumber >= 1 && slotNumber <= 5) {
      markKnown('position', slotNumber, {
        knownness: 'derived_same_response_roster_slot',
        evidenceClass: 'observed_context',
        temporalScope: 'current_same_response_roster',
        sourcePath: 'R246 roster.slot'
      });
    } else {
      markMissing('position', 'unsupported_roster_slot');
    }

    for (const [engineField, publicField] of Object.entries(R173_PUBLIC_FIELD_BINDINGS)) {
      const item = actor.publicState?.[publicField];
      const value = item?.value;
      const valid = engineField === 'class'
        ? typeof value === 'string' && value.trim().length > 0
        : engineField === 'alive'
          ? typeof value === 'boolean'
          : typeof value === 'number' && Number.isFinite(value);
      if (valid) {
        markKnown(engineField, value, {
          knownness: item.knownness,
          evidenceClass: item.evidenceClass,
          temporalScope: item.temporalScope,
          sourcePath: item.sourcePath
        });
      } else {
        markMissing(engineField, item?.knownness || 'not_observed_in_current_source_contract');
      }
    }

    for (const [engineField, profileField] of Object.entries(R173_PROFILE_FIELD_BINDINGS)) {
      const value = profileValues?.[profileField];
      const channel = actor.currentPrivateProfile?.channels?.[profileField];
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
        markKnown(engineField, value, {
          knownness: channel?.knownness || 'observed_numeric',
          evidenceClass: channel?.evidenceClass || 'observed_context',
          temporalScope: channel?.temporalScope || 'current_same_response_roster',
          sourcePath: channel?.sourcePath || null
        });
      } else {
        markMissing(engineField, channel?.knownness || 'not_observed_as_current_profile');
      }
    }

    const statusByField = new Map((actor.currentStatusObservations || [])
      .map(item => [item.field, item]));
    for (const [engineField, statusField] of Object.entries(R173_STATUS_FIELD_BINDINGS)) {
      const item = statusByField.get(statusField);
      const valid = engineField === 'poisoned'
        ? item && (item.knownness === 'observed_boolean_true'
          || item.knownness === 'observed_boolean_false') && typeof item.value === 'boolean'
        : item && (item.knownness === 'observed_numeric_zero'
          || item.knownness === 'observed_numeric_positive')
          && Number.isSafeInteger(item.value) && item.value >= 0;
      if (valid) {
        markKnown(engineField, item.value, {
          knownness: item.knownness,
          evidenceClass: item.evidenceClass,
          temporalScope: item.temporalScope,
          sourcePath: item.sourcePath,
          matchId: item.matchId,
          turnNo: item.turnNo,
          observedAtLogId: item.observedAtLogId
        });
      } else if (engineField === 'poisonTurns' || engineField === 'poisoned') {
        // The maintained Engine accepts either its owner-turn counter or the
        // legacy boolean, but validates their agreement when both are present.
        knownness[engineField] = item?.knownness || 'status_not_observed_in_current_source_contract';
      } else {
        markMissing(engineField, item?.knownness || 'status_not_observed_in_current_source_contract');
      }
    }
    const poisonTurns = statusByField.get('poisonTurns');
    const poisoned = statusByField.get('poisoned');
    const poisonCounterKnown = Object.prototype.hasOwnProperty.call(partialState, 'poisonTurns');
    const poisonFlagKnown = Object.prototype.hasOwnProperty.call(partialState, 'poisoned');
    const poisonCounterInvalid = Boolean(poisonTurns && poisonTurns.knownness !== 'absent'
      && !poisonCounterKnown);
    const poisonFlagInvalid = Boolean(poisoned && poisoned.knownness !== 'absent'
      && !poisonFlagKnown);
    if (poisonCounterInvalid || poisonFlagInvalid) {
      markMissing('poisonStatus', 'malformed_or_unusable_source_poison_field');
    } else if (poisonCounterKnown && poisonFlagKnown
        && (partialState.poisonTurns > 0) !== partialState.poisoned) {
      markMissing('poisonStatus', 'contradictory_source_poison_fields');
    } else if (poisonCounterKnown && poisonFlagKnown) {
      knownness.poisonStatus = 'observed_counter_and_legacy_boolean_consistent';
    } else if (poisonCounterKnown) {
      knownness.poisonStatus = 'observed_numeric_counter';
    } else if (poisonFlagKnown) {
      knownness.poisonStatus = 'observed_legacy_boolean';
    } else {
      markMissing('poisonStatus', poisonTurns?.knownness === 'absent' && poisoned?.knownness === 'absent'
        ? 'poison_status_not_observed_in_current_source_contract'
        : 'poison_status_not_validated_from_current_source_contract');
    }

    for (const field of R173_REQUIRED_ENGINE_STATE_FIELDS) {
      if (!Object.prototype.hasOwnProperty.call(partialState, field)) {
        if (!Object.prototype.hasOwnProperty.call(knownness, field)) {
          markMissing(field);
        } else if (!missingFields.includes(field)) {
          missingFields.push(field);
        }
      }
    }
    const invalidate = (field, reason) => {
      delete partialState[field];
      delete fieldProvenance[field];
      markMissing(field, reason);
    };
    if (Object.prototype.hasOwnProperty.call(partialState, 'maxHP')
        && (!Number.isFinite(partialState.maxHP) || partialState.maxHP <= 0)) {
      invalidate('maxHP', 'malformed_engine_max_hp_out_of_range');
    }
    if (Object.prototype.hasOwnProperty.call(partialState, 'hp')
        && (!Number.isFinite(partialState.hp) || partialState.hp < 0
          || (typeof partialState.maxHP === 'number' && partialState.hp > partialState.maxHP))) {
      invalidate('hp', 'malformed_engine_hp_out_of_range');
    }
    if (Object.prototype.hasOwnProperty.call(partialState, 'shield')
        && (!Number.isFinite(partialState.shield) || partialState.shield < 0)) {
      invalidate('shield', 'malformed_engine_shield_out_of_range');
    }
    if (Object.prototype.hasOwnProperty.call(partialState, 'resource')
        && (!Number.isFinite(partialState.resource) || partialState.resource < 0
          || (typeof partialState.resourceMax === 'number' && partialState.resource > partialState.resourceMax))) {
      invalidate('resource', 'malformed_engine_resource_out_of_range');
    }
    if (Object.prototype.hasOwnProperty.call(partialState, 'resourceMax')
        && (!Number.isFinite(partialState.resourceMax) || partialState.resourceMax <= 0)) {
      invalidate('resourceMax', 'malformed_engine_resource_max_out_of_range');
    }
    if (Object.prototype.hasOwnProperty.call(partialState, 'alive')
        && typeof partialState.hp === 'number'
        && partialState.alive !== (partialState.hp > 0)) {
      invalidate('alive', 'conflicting_engine_alive_hp_state');
    }
    if (Object.prototype.hasOwnProperty.call(partialState, 'tokens')
        || Object.prototype.hasOwnProperty.call(partialState, 'tokensMax')) {
      const tokensValid = Number.isSafeInteger(partialState.tokens)
        && Number.isSafeInteger(partialState.tokensMax)
        && partialState.tokensMax > 0
        && partialState.tokens >= 0 && partialState.tokens <= partialState.tokensMax;
      if (!tokensValid) {
        invalidate('tokens', 'incomplete_or_invalid_engine_token_pair');
        invalidate('tokensMax', 'incomplete_or_invalid_engine_token_pair');
      }
    }
    if (Object.prototype.hasOwnProperty.call(partialState, 'poisonTurns')
        && (!Number.isSafeInteger(partialState.poisonTurns) || partialState.poisonTurns < 0)) {
      invalidate('poisonTurns', 'malformed_engine_poison_clock');
    }
    if (Object.prototype.hasOwnProperty.call(partialState, 'bleedStacks')
        && (!Number.isInteger(partialState.bleedStacks)
          || partialState.bleedStacks < 0 || partialState.bleedStacks > 3)) {
      invalidate('bleedStacks', 'malformed_engine_bleed_stack_count');
    }
    if (Object.prototype.hasOwnProperty.call(partialState, 'bleedTurns')
        && (!Number.isSafeInteger(partialState.bleedTurns) || partialState.bleedTurns < 0)) {
      invalidate('bleedTurns', 'malformed_engine_bleed_clock');
    }
    const bleedStacksKnown = Object.prototype.hasOwnProperty.call(partialState, 'bleedStacks');
    const bleedTurnsKnown = Object.prototype.hasOwnProperty.call(partialState, 'bleedTurns');
    if (bleedStacksKnown && bleedTurnsKnown
        && (partialState.bleedStacks === 0) !== (partialState.bleedTurns === 0)) {
      markMissing('bleedStatus', 'contradictory_source_bleed_counters');
    } else if (bleedStacksKnown && bleedTurnsKnown) {
      knownness.bleedStatus = 'observed_consistent_stack_clock_pair';
    } else {
      markMissing('bleedStatus', 'incomplete_or_unusable_source_bleed_pair');
    }
    const className = partialState.class;
    if (className === 'Saint' && !Object.prototype.hasOwnProperty.call(partialState, 'miracleThreadUsed')) {
      conditionalMissingFields.push('miracleThreadUsed');
    } else if (className == null) {
      conditionalMissingFields.push('miracleThreadUsed:class_unknown');
    }
    if (Number.isSafeInteger(partialState.chaosMarks) && partialState.chaosMarks >= 9
        && !Object.prototype.hasOwnProperty.call(partialState, 'chaosRecoveryRate')) {
      conditionalMissingFields.push('chaosRecoveryRate');
    } else if (!Object.prototype.hasOwnProperty.call(partialState, 'chaosMarks')) {
      conditionalMissingFields.push('chaosRecoveryRate:chaos_marks_unknown');
    }
    if (Number.isSafeInteger(partialState.partyArmorPenTurns) && partialState.partyArmorPenTurns > 0
        && !Object.prototype.hasOwnProperty.call(partialState, 'partyArmorPenApplierId')) {
      conditionalMissingFields.push('partyArmorPenApplierId');
    } else if (!Object.prototype.hasOwnProperty.call(partialState, 'partyArmorPenTurns')) {
      conditionalMissingFields.push('partyArmorPenApplierId:party_armor_pen_clock_unknown');
    }
    const uniqueMissing = [...new Set(missingFields)].sort();
    const uniqueConditionalMissing = [...new Set(conditionalMissingFields)].sort();
    for (const item of uniqueConditionalMissing) {
      const field = item.split(':')[0];
      if (!Object.prototype.hasOwnProperty.call(knownness, field)) {
        knownness[field] = 'conditional_state_required_but_unobserved';
      }
    }
    const profileComplete = ENGINE_PROFILE_FIELDS.every(field =>
      typeof profileValues?.[field] === 'number' && Number.isFinite(profileValues[field]) && profileValues[field] >= 0);
    const engineRosterReady = uniqueMissing.length === 0 && uniqueConditionalMissing.length === 0;
    return {
      unitRef: actor.ref,
      role,
      side: actor.side,
      slot: actor.slot,
      profileComplete,
      engineRosterReady,
      partialState,
      fieldProvenance,
      knownness,
      missingFields: uniqueMissing,
      conditionalMissingFields: uniqueConditionalMissing,
      observedStatus: (actor.currentStatusObservations || []).map(item => ({ ...item })),
      poisonStatusCompatible: !missingFields.includes('poisonStatus'),
      bleedStatusCompatible: !missingFields.includes('bleedStatus')
    };
  }

  const actorRows = [{
    actor: worldContext.controlledActorRuntimeState,
    profileValues: worldContext.controlledActorProfile.profileValues,
    role: 'controlled_actor'
  }];
  for (const actor of worldContext.controlledActorTeammates || []) {
    actorRows.push({ actor, profileValues: actor.currentPrivateProfile.profileValues, role: 'teammate' });
  }
  for (let index = 0; index < opponents.length; index += 1) {
    actorRows.push({
      actor: opponents[index],
      profileValues: selectedAlternatives[index].profileValues,
      role: 'opponent'
    });
  }
  const actors = actorRows.map(row => projectActor(row.actor, row.profileValues, row.role));
  const allyCount = actors.filter(row => row.side === worldContext.controlledActorSide).length;
  const enemyCount = actors.filter(row => row.side !== worldContext.controlledActorSide).length;
  const rosterShapeReady = (actors.length === 2 && allyCount === 1 && enemyCount === 1)
    || (actors.length === 10 && allyCount === 5 && enemyCount === 5);
  const engineRosterReady = rosterShapeReady && actors.every(actor => actor.engineRosterReady);
  const scenarioReady = engineRosterReady && worldContext.decisionPointIdentity != null;
  return {
    schema: R173_ENGINE_STATE_SCHEMA,
    simulationVersion: R173_SIMULATION_VERSION,
    evidenceScope: 'partial_same_response_actor_state_no_synthesized_engine_defaults',
    rosterShape: { actorCount: actors.length, allyCount, enemyCount, ready: rosterShapeReady },
    actors,
    engineRosterReady,
    scenarioReady,
    readinessReason: !rosterShapeReady ? 'unsupported_or_incomplete_roster_shape'
      : !engineRosterReady ? 'required_r173_engine_actor_state_fields_unobserved'
        : !scenarioReady ? 'source_authenticated_decision_point_unavailable' : 'ready'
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
      const engineStateProjection = buildR173EngineRosterProjection(worldContext, opponents, selected);
      const profileComplete = worldContext.controlledActorProfile.missingEngineFields.length === 0
        && (worldContext.controlledActorTeammates || []).every(teammate =>
          teammate.currentPrivateProfile.missingEngineFields.length === 0)
        && selected.every(alternative => alternative.profileComplete === true);
      const simulatable = engineStateProjection.scenarioReady;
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
      for (let i = 0; i < selected.length; i += 1) {
        const alternative = selected[i];
        actorProfiles[opponents[i].ref] = { ...alternative.profileValues };
        if (alternative.assumption) assumptions.push({
          unitRef: opponents[i].ref,
          alternativeId: alternative.id,
          text: alternative.assumption
        });
        evidenceRefs.push(...alternative.evidenceRefs);
      }
      for (const teammate of worldContext.controlledActorTeammates || []) {
        actorProfiles[teammate.ref] = { ...teammate.currentPrivateProfile.profileValues };
        evidenceRefs.push(...teammate.evidenceRefs);
      }
      for (const actor of [worldContext.controlledActorRuntimeState, ...(worldContext.controlledActorTeammates || []), ...opponents]) {
        for (const statusObservation of actor.currentStatusObservations || []) {
          evidenceRefs.push(statusObservation.evidenceRef);
        }
      }
      if (controlledActorSkillInventory.evidenceRef) {
        evidenceRefs.push(controlledActorSkillInventory.evidenceRef);
      }
      const knownnessOf = state => Object.fromEntries(Object.entries(state || {})
        .map(([field, item]) => [field, item.knownness]));
      const privateDimensionKnownness = dimensions => (dimensions || []).map(row => ({
        path: row.path,
        knownness: row.knownness,
        evidenceClass: row.evidenceClass,
        valueKnownness: row.value === null ? 'explicit_unknown_null' : 'unexpected_value'
      }));
      const knownnessMap = {
        decisionCursor: { ...worldContext.decisionCursorKnownness },
        controlledActorPublic: knownnessOf(worldContext.controlledActorPublicState),
        controlledActorProfile: Object.fromEntries(Object.entries(controlledActorProfile.channels)
          .map(([field, channel]) => [field, channel.knownness])),
        controlledActorLoadoutRevision: controlledActorProfile.loadoutRevision.knownness,
        controlledActorPrivateDimensions: privateDimensionKnownness(
          worldContext.controlledActorUnobservedPrivateDimensions),
        controlledActorDirectCombatStatFieldsPresent: [
          ...(worldContext.controlledActorDirectCombatStatFieldsPresent || [])
        ].sort(),
        controlledActorDirectCombatStats: (worldContext.controlledActorDirectCombatStatObservations || [])
          .map(item => ({
            field: item.field,
            knownness: item.knownness,
            presenceKnownness: item.presenceKnownness,
            sourceFieldState: item.sourceFieldState
          })),
        controlledActorCurrentStatus: (worldContext.controlledActorRuntimeState.currentStatusObservations || [])
          .map(item => ({ field: item.field, knownness: item.knownness, adapterState: item.adapterState })),
        controlledActorSkills: {
          status: controlledActorSkillInventory.knownness,
          skills: controlledActorSkillInventory.skills.map(skill => ({
            id: 'observed_text',
            name: 'observed_text',
            targetType: 'observed_text',
            panel: 'observed_text',
            tokenCost: skill.tokenCost.knownness,
            resourceCost: skill.resourceCost.knownness,
            requiresFullResource: skill.requiresFullResource.knownness,
            advancedSkillId: skill.advancedSkillId.knownness,
            isAdvanced: skill.isAdvanced.knownness
          }))
        },
        teammates: (worldContext.controlledActorTeammates || []).map(teammate => ({
          unitRef: teammate.ref,
          public: knownnessOf(teammate.publicState),
          currentProfile: Object.fromEntries(Object.entries(teammate.currentPrivateProfile.channels)
            .map(([field, channel]) => [field, channel.knownness])),
          directCombatStats: teammate.directCombatStatObservations.map(item => ({
            field: item.field,
            knownness: item.knownness,
            presenceKnownness: item.presenceKnownness,
            sourceFieldState: item.sourceFieldState
          })),
          currentStatus: teammate.currentStatusObservations.map(item => ({
            field: item.field, knownness: item.knownness, adapterState: item.adapterState
          }))
        })),
        opponents: opponents.map((opponent, opponentIndex) => {
          const selectedAlternative = selected[opponentIndex];
          return {
            unitRef: opponent.ref,
            public: knownnessOf(opponent.publicState),
            currentProfile: Object.fromEntries(Object.entries(opponent.currentPrivateProfile.channels)
              .map(([field, channel]) => [field, channel.knownness])),
            currentProfileLoadoutRevision: opponent.currentPrivateProfile.loadoutRevision.knownness,
            unobservedPrivateDimensions: privateDimensionKnownness(opponent.unobservedPrivateDimensions),
            directCombatStatFieldsPresent: [...opponent.directCombatStatFieldsPresent].sort(),
            directCombatStats: opponent.directCombatStatObservations.map(item => ({
              field: item.field,
              knownness: item.knownness,
              presenceKnownness: item.presenceKnownness,
              sourceFieldState: item.sourceFieldState
            })),
            currentStatus: opponent.currentStatusObservations.map(item => ({
              field: item.field, knownness: item.knownness, adapterState: item.adapterState
            })),
            selectedAlternative: {
              id: selectedAlternative.id,
              evidenceClass: selectedAlternative.evidenceClass,
              profileComplete: selectedAlternative.profileComplete,
              knownness: Object.fromEntries(ENGINE_PROFILE_FIELDS.map(field => [
                field,
                Object.prototype.hasOwnProperty.call(selectedAlternative.profileValues, field)
                  ? 'known_value' : 'unknown'
              ]))
            },
            skillInventory: 'not_observed_private_opponent_inventory'
          };
        }),
        r173EngineState: {
          schema: engineStateProjection.schema,
          simulationVersion: engineStateProjection.simulationVersion,
          rosterShape: engineStateProjection.rosterShape,
          actors: engineStateProjection.actors.map(actor => ({
            unitRef: actor.unitRef,
            role: actor.role,
            profileComplete: actor.profileComplete,
            engineRosterReady: actor.engineRosterReady,
            knownness: { ...actor.knownness },
            missingFields: actor.missingFields,
            conditionalMissingFields: actor.conditionalMissingFields
          })),
          engineRosterReady: engineStateProjection.engineRosterReady,
          scenarioReady: engineStateProjection.scenarioReady
        }
      };
      const controlledActorObservation = {
        unitRef: worldContext.controlledActorRef,
        side: worldContext.controlledActorSide,
        slot: worldContext.controlledActorSlot,
        publicState: stableValue(worldContext.controlledActorPublicState),
        directCombatStatFieldsPresent: [
          ...(worldContext.controlledActorDirectCombatStatFieldsPresent || [])
        ].sort(),
        directCombatStatObservations: stableValue(
          worldContext.controlledActorDirectCombatStatObservations),
        currentStatusObservations: stableValue(
          worldContext.controlledActorRuntimeState.currentStatusObservations),
        unobservedPrivateDimensions: stableValue(
          worldContext.controlledActorUnobservedPrivateDimensions)
      };
      const teammateObservations = (worldContext.controlledActorTeammates || []).map(teammate => ({
        unitRef: teammate.ref,
        side: teammate.side,
        slot: teammate.slot,
        publicState: stableValue(teammate.publicState),
        currentPrivateProfile: stableValue(teammate.currentPrivateProfile),
        directCombatStatFieldsPresent: [...teammate.directCombatStatFieldsPresent].sort(),
        directCombatStatObservations: stableValue(teammate.directCombatStatObservations),
        currentStatusObservations: stableValue(teammate.currentStatusObservations),
        unobservedPrivateDimensions: stableValue(teammate.unobservedPrivateDimensions)
      }));
      const opponentObservations = opponents.map((opponent, opponentIndex) => {
        const alternative = selected[opponentIndex];
        return {
          unitRef: opponent.ref,
          side: opponent.side,
          slot: opponent.slot,
          publicState: stableValue(opponent.publicState),
          currentPrivateProfile: stableValue(opponent.currentPrivateProfile),
          directCombatStatFieldsPresent: [...opponent.directCombatStatFieldsPresent].sort(),
          directCombatStatObservations: stableValue(opponent.directCombatStatObservations),
          currentStatusObservations: stableValue(opponent.currentStatusObservations),
          unobservedPrivateDimensions: stableValue(opponent.unobservedPrivateDimensions),
          actorSkillInventory: stableValue(opponent.actorSkillInventory),
          selectedAlternative: stableValue({
            id: alternative.id,
            kind: alternative.kind,
            evidenceClass: alternative.evidenceClass,
            assumption: alternative.assumption,
            profileValues: alternative.profileValues,
            missingEngineFields: alternative.missingEngineFields,
            profileComplete: alternative.profileComplete,
            simulatable: alternative.simulatable,
            simulatableReason: alternative.simulatableReason,
            evidenceRefs: alternative.evidenceRefs
          })
        };
      });
      const worldState = {
        matchId: worldContext.matchId,
        decisionCursor: worldContext.decisionCursor,
        decisionCursorKnownness: worldContext.decisionCursorKnownness,
        controlledActorId: worldContext.controlledActorId,
        controlledActorObservation,
        controlledActorProfile,
        controlledActorSkillInventory,
        teammates: teammateObservations,
        opponents: opponentObservations,
        r173EngineStateProjection: engineStateProjection,
        alternatives,
        actorProfiles,
        assumptions
      };
      const worldStateSha256 = sha256(worldState);
      const knownnessSha256 = sha256(knownnessMap);
      // evidenceClass describes the observed response context. Unknown private
      // values remain explicitly unknown in the knownness map and latent alternatives.
      const evidenceClass = assumptions.length > 0
        || selected.some(alternative => alternative.evidenceClass === 'simulator_assumption'
          || alternative.evidenceClass === 'unknown'
          || alternative.kind === 'unknown_current_profile'
          || (Array.isArray(alternative.missingEngineFields) && alternative.missingEngineFields.length > 0))
        ? 'simulator_assumption' : 'observed_context';
      const worldId = 'opponent-world:' + sha256({
        worldStateSha256,
        knownnessSha256,
        evidenceRef: worldContext.evidenceRef,
        evidenceSha256: worldContext.sourceEvidenceSha256,
        beliefProviderIdentity: worldContext.provider,
        decisionPointIdentity: worldContext.decisionPointIdentity
      }).slice(0, 20);
      const worldIdentity = {
        worldId,
        worldStateSha256,
        evidenceClass,
        evidenceRef: worldContext.evidenceRef,
        evidenceSha256: worldContext.sourceEvidenceSha256,
        beliefProviderIdentity: { ...worldContext.provider },
        knownnessSha256
      };
      worlds.push({
        id: worldId,
        worldIdentity,
        worldState,
        worldStateSha256,
        knownnessMap,
        knownnessSha256,
        decisionPointIdentity: null,
        provider: { ...worldContext.provider },
        matchId: worldContext.matchId,
        decisionCursor: { ...worldContext.decisionCursor },
        decisionCursorKnownness: { ...worldContext.decisionCursorKnownness },
        decisionCursorSha256: worldContext.decisionCursorSha256,
        controlledActorRef: worldContext.controlledActorRef,
        controlledActorId: worldContext.controlledActorId,
        controlledActorProfileEvidenceRevision: worldContext.controlledActorProfileEvidenceRevision,
        controlledActorProfile,
        controlledActorSkillInventory,
        engineStateProjection,
        engineRosterReady: engineStateProjection.engineRosterReady,
        scenarioReady: engineStateProjection.scenarioReady,
        profileComplete,
        sourceEvidenceSha256: worldContext.sourceEvidenceSha256,
        evidenceRef: worldContext.evidenceRef,
        alternatives,
        actorProfiles,
        assumptions,
        evidenceRefs: [...new Set(evidenceRefs)].sort(),
        simulatable,
        simulatableReason: engineStateProjection.readinessReason,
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
  decisionPointIdentity = null,
  eventCursorBindings = null,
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
  const callerAssertedDecisionCursor = normalizeDecisionCursor(decisionCursor, observationBatch.turnNo);
  const observedDecisionCursor = {
    turnNo: observationBatch.turnNo,
    actionIndex: null,
    eventOrder: null
  };
  const decisionCursorKnownness = {
    turnNo: 'observed_same_response_turn',
    actionIndex: 'not_exposed_by_current_source_contract',
    eventOrder: 'not_exposed_by_current_source_contract'
  };
  const decisionCursorSha256 = sha256({
    decisionCursor: observedDecisionCursor,
    decisionCursorKnownness
  });
  if (eventCursorBindings !== null) {
    throw new TypeError('caller-supplied per-event cursor bindings are not trusted; no source-authenticated event cursor producer exists');
  }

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
  const normalizedCallerDecisionPointIdentity = validateDecisionPointIdentity(
    decisionPointIdentity, currentViewerBinding, callerAssertedDecisionCursor);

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
  const expectedNativeActorId = 'game-client:' + viewerSide + ':'
    + encodeURIComponent(viewer.identity.slot);
  if (currentViewerBinding.actorId != null
      && currentViewerBinding.actorId !== expectedNativeActorId) {
    throw new TypeError('currentViewerBinding.actorId must equal the R244 native Engine ID derived from the same-response turn key and roster slot');
  }
  if (decisionPointIdentity != null && currentViewerBinding.actorId !== expectedNativeActorId) {
    throw new TypeError('R558 decision-point actorId must bind the R244 native Engine actor ID');
  }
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
    rosterByKey
  });
  controlledActor.actorSkillInventory = actorSkillInventory;
  const teammates = rosterUnits
    .filter(row => row.identity.side === viewerSide && row.identity.ref !== viewer.identity.ref)
    .sort((a, b) => a.identity.slot.localeCompare(b.identity.slot))
    .map(({ unit, identity }) => buildActorRuntimeState({
      unit,
      identity,
      actorRole: 'teammate',
      matchId,
      observationBatch,
      batchCursor,
      rosterByKey
    }));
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
      rosterByKey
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
    decisionCursor: observedDecisionCursor,
    decisionCursorKnownness,
    responseCursor: batchCursor,
    controlledActor: {
      ref: controlledActor.ref,
      actorId: expectedNativeActorId,
      profileEvidenceRevision: controlledActor.currentPrivateProfile.profileEvidenceRevision,
      directCombatStatObservations: controlledActor.directCombatStatObservations,
      currentStatusObservations: controlledActor.currentStatusObservations,
      actorSkillInventoryRevision: actorSkillInventory.inventoryRevision,
      actorSkillInventoryStatus: actorSkillInventory.status,
      actorSkillInventoryEvidenceRef: actorSkillInventory.evidenceRef || null,
      exchangeObservations: controlledActor.exchangeObservations.map(row => ({
        logId: row.logId,
        role: row.role,
        decisionEligibility: row.decisionEligibility,
        evidenceSha256: row.evidenceSha256
      }))
    },
    rosterState: rosterUnits.map(({ unit, identity }) => {
      const publicState = projectCurrentPublicState(unit);
      return {
        ref: identity.ref,
        side: identity.side,
        slot: identity.slot,
        fields: PUBLIC_FIELDS.map(spec => ({
          name: spec.name,
          value: publicState[spec.name].value,
          knownness: publicState[spec.name].knownness,
          evidenceClass: publicState[spec.name].evidenceClass,
          temporalScope: publicState[spec.name].temporalScope,
          sourcePath: publicState[spec.name].sourcePath
        })),
        status: makeCurrentStatusObservations(unit, identity, matchId, observationBatch)
      };
    }),
    teammates: teammates.map(unit => ({
      ref: unit.ref,
      profileEvidenceRevision: unit.currentPrivateProfile.profileEvidenceRevision,
      directCombatStatObservations: unit.directCombatStatObservations,
      currentStatusObservations: unit.currentStatusObservations,
      exchangeObservations: unit.exchangeObservations.map(row => ({
        logId: row.logId,
        role: row.role,
        decisionEligibility: row.decisionEligibility,
        evidenceSha256: row.evidenceSha256
      }))
    })),
    opponents: opponents.map(unit => ({
      ref: unit.ref,
      profileEvidenceRevision: unit.currentPrivateProfile.profileEvidenceRevision,
      directCombatStatObservations: unit.directCombatStatObservations,
      currentStatusObservations: unit.currentStatusObservations,
      exchangeObservations: unit.exchangeObservations.map(row => ({
        logId: row.logId,
        role: row.role,
        decisionEligibility: row.decisionEligibility,
        evidenceSha256: row.evidenceSha256
      }))
    })),
    decisionTimeExchangeEligibility: 'disabled_without_source_authenticated_event_cursor_producer'
  };
  const evidenceSha256 = sha256(evidenceProjection);
  const worldCoverage = productAlternatives(opponents, maxWorlds, {
    provider: providerIdentity,
    matchId: String(matchId),
    decisionCursor: observedDecisionCursor,
    decisionCursorKnownness,
    decisionCursorSha256,
    decisionPointIdentity: null,
    evidenceRef: 'live-response:' + String(matchId) + ':logs:'
      + (batchCursor.sinceLogId == null ? 'unassessed' : batchCursor.sinceLogId)
      + '-' + batchCursor.lastLogId,
    controlledActorRef: controlledActor.ref,
    controlledActorId: expectedNativeActorId,
    controlledActorRuntimeState: controlledActor,
    controlledActorTeammates: teammates,
    controlledActorSide: controlledActor.side,
    controlledActorSlot: controlledActor.slot,
    controlledActorPublicState: controlledActor.publicState,
    controlledActorDirectCombatStatFieldsPresent: controlledActor.directCombatStatFieldsPresent,
    controlledActorDirectCombatStatObservations: controlledActor.directCombatStatObservations,
    controlledActorUnobservedPrivateDimensions: controlledActor.unobservedPrivateDimensions,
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
  const evidenceRefs = [...new Set([
    ...[controlledActor, ...teammates, ...opponents].flatMap(unit => unit.evidenceRefs),
    ...(actorSkillInventory.evidenceRef ? [actorSkillInventory.evidenceRef] : [])
  ])].sort();

  return {
    schema: BELIEF_SCHEMA,
    provider: { ...providerIdentity },
    matchId: String(matchId),
    perspective: {
      actorRef: perspectiveRef,
      actorId: expectedNativeActorId,
      side: viewerSide,
      binding: 'r244_same_response_turn_owner_and_r244_native_engine_slot_mapping'
    },
    controlledActor,
    decisionCursor: observedDecisionCursor,
    decisionCursorKnownness,
    decisionCursorSha256,
    decisionPointIdentity: null,
    decisionPointReady: false,
    decisionPointReadinessReason: 'source_authenticated_exclusive_decision_cursor_producer_unavailable',
    callerAssertedDecisionContext: normalizedCallerDecisionPointIdentity === null
      ? {
        status: 'not_supplied',
        knownness: 'unknown',
        decisionCursor: callerAssertedDecisionCursor,
        decisionPointIdentity: null
      }
      : {
        status: 'unverified_caller_asserted',
        knownness: 'caller_asserted_not_source_authenticated',
        decisionCursor: callerAssertedDecisionCursor,
        decisionPointIdentity: normalizedCallerDecisionPointIdentity
      },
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
      teammateCount: teammates.length,
      opponentCount: opponents.length,
      currentStatusObservations: [controlledActor, ...teammates, ...opponents]
        .reduce((sum, unit) => sum + unit.currentStatusObservations.length, 0),
      responseBatchContiguous: batchCursor.contiguous,
      responseBatchStatus: batchCursor.status,
      observedExchangeCount: [controlledActor, ...opponents]
        .reduce((sum, unit) => sum + unit.exchangeObservations.length, 0),
      decisionEligibleExchangeCount: [controlledActor, ...opponents]
        .reduce((sum, unit) => sum + unit.decisionTimeExchangeObservations.length, 0),
      opponentsWithExchangeStats: opponents.filter(unit => unit.exchangeObservations.length > 0).length,
      opponentsWithDecisionTimeExchangeStats: opponents
        .filter(unit => unit.decisionTimeExchangeObservations.length > 0).length,
      currentPrivateProfilesEstablished: [controlledActor, ...teammates, ...opponents]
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
    teammates,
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
    decisionPointIdentity: null,
    decisionPointReady: false,
    wprReady: false,
    wprReadinessReason: 'source_authenticated_exclusive_decision_cursor_producer_unavailable',
    callerAssertedDecisionContext: belief.callerAssertedDecisionContext,
    worldObservations: [],
    matchId: belief.matchId,
    decisionCursor: { ...belief.decisionCursor },
    decisionCursorKnownness: { ...belief.decisionCursorKnownness },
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
  R173_ENGINE_STATE_SCHEMA,
  R173_REQUIRED_ENGINE_STATE_FIELDS,
  R173_CONDITIONAL_ENGINE_STATE_FIELDS,
  PRIVATE_UNOBSERVED_DIMENSIONS,
  buildOpponentRuntimeStateBelief,
  projectOpponentRuntimeStateFeatures,
  hashOpponentRuntimeStateValue: sha256
};
